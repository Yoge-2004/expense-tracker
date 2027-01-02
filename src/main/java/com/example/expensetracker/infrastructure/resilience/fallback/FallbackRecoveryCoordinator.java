package com.example.expensetracker.infrastructure.resilience.fallback;

import com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackSyncEngine;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Connects {@link FallbackSyncEngine} to the running application:
 * mirrors primary state into the local fallback, merges unmerged writes upon primary recovery,
 * and protects snapshots from overwriting unmerged fallback changes.
 */
@Component
@Slf4j
public class FallbackRecoveryCoordinator implements ResilientRoutingDataSource.RecoveryHandler {

    private final ResilientRoutingDataSource routing;
    private final DatabaseSnapshotService snapshotService;
    private final FallbackSyncEngine engine = new FallbackSyncEngine();
    private final ReentrantLock lock = new ReentrantLock();
    private final Clock clock;
    private final PrimarySchemaRepairer schemaRepairer;

    private volatile SyncResult lastResult;
    private volatile Instant lastSyncAt;
    private volatile Instant lastRefreshAt;
    private volatile String lastError;

    @Autowired
    public FallbackRecoveryCoordinator(DataSource dataSource, DatabaseSnapshotService snapshotService,
            ObjectProvider<Clock> clockProvider, ObjectProvider<PrimarySchemaRepairer> schemaRepairerProvider) {
        this(dataSource, snapshotService,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC(),
                schemaRepairerProvider != null ? schemaRepairerProvider.getIfAvailable() : null);
    }

    public FallbackRecoveryCoordinator(DataSource dataSource, DatabaseSnapshotService snapshotService) {
        this(dataSource, snapshotService, Clock.systemUTC(), null);
    }

    FallbackRecoveryCoordinator(DataSource dataSource, DatabaseSnapshotService snapshotService, Clock clock) {
        this(dataSource, snapshotService, clock, null);
    }

    FallbackRecoveryCoordinator(DataSource dataSource, DatabaseSnapshotService snapshotService, Clock clock, PrimarySchemaRepairer schemaRepairer) {
        this.routing = dataSource instanceof ResilientRoutingDataSource r ? r : null;
        this.snapshotService = snapshotService;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.schemaRepairer = schemaRepairer;
        if (routing != null) routing.setRecoveryHandler(this);
    }

    /** Checks whether active. */
    public boolean isActive() { return routing != null; }
    /** Executes {@code mode} (mode). */
    public ResilientRoutingDataSource.Mode mode() { return routing == null ? ResilientRoutingDataSource.Mode.PRIMARY : routing.mode(); }
    /** Triggers a non-blocking primary recovery probe if currently serving from fallback. */
    public void triggerPrimaryProbeIfFallback() { if (routing != null) routing.triggerPrimaryProbeIfFallback(); }

    /**
     * Runs before the Hugging Face snapshot is restored into the fallback.
     *
     * @return true when the snapshot restore must be skipped because the local fallback holds newer unmerged writes
     */
    public boolean prepareFallback() {
        if (routing == null) return false;
        lock.lock();
        try (Connection fallback = routing.fallbackDataSource().getConnection()) {
            engine.ensureSupportTables(fallback);
            boolean primaryUp = routing.mode() == ResilientRoutingDataSource.Mode.PRIMARY
                    && routing.primaryDataSource() != null;
            if (primaryUp) {
                try (Connection primary = routing.primaryDataSource().getConnection()) {
                    FallbackRecoverySupport.repairPostgresSchema(primary, schemaRepairer);
                    engine.ensureSchema(primary, fallback);
                } catch (SQLException e) {
                    primaryUp = false;
                    lastError = FallbackRecoverySupport.sanitizeMessage(e);
                    log.warn("Primary database unreachable during startup fallback preparation ({}); continuing with local fallback check.", lastError);
                }
            }
            if (engine.hasBaseline(fallback)) {
                int pending = engine.pendingChanges(fallback);
                if (pending > 0) {
                    if (!primaryUp) {
                        log.warn("Fallback holds {} unmerged write(s) from an earlier outage and the primary is still down; keeping them instead of restoring the older snapshot.", pending);
                        return true;
                    }
                    try (Connection primary = routing.primaryDataSource().getConnection()) {
                        record(engine.syncBack(fallback, primary));
                    } catch (SQLException e) {
                        lastError = FallbackRecoverySupport.sanitizeMessage(e);
                        log.warn("Could not merge {} unmerged fallback write(s) at startup ({}); keeping them for now.", pending, lastError);
                        return true;
                    }
                }
                engine.clearBaseline(fallback);
            }
            return false;
        } catch (Exception e) {
            lastError = FallbackRecoverySupport.sanitizeMessage(e);
            log.warn("Could not determine whether the emergency fallback has unmerged writes ({}); skipping snapshot restore to protect its contents.", lastError);
            return true;
        } finally {
            lock.unlock();
        }
    }

    /** Runs after the snapshot restore (whether or not it found a snapshot). Safe to call repeatedly. */
    public void afterSnapshotRestored() {
        if (routing == null) return;
        lock.lock();
        try (Connection fallback = routing.fallbackDataSource().getConnection()) {
            engine.ensureSupportTables(fallback);
            boolean hadBaseline = engine.hasBaseline(fallback);
            if (!hadBaseline && routing.mode() == ResilientRoutingDataSource.Mode.PRIMARY) {
                record(FallbackRecoverySupport.reconcileRestoredFallback(engine, fallback, routing.primaryDataSource(), schemaRepairer));
            }
            if (!hadBaseline) {
                log.info("Recorded the fallback baseline ({} rows).", engine.recordBaseline(fallback));
            }
            engine.restartIdentities(fallback);
            if (routing.mode() == ResilientRoutingDataSource.Mode.PRIMARY && engine.pendingChanges(fallback) > 0) {
                try (Connection primary = routing.primaryDataSource().getConnection()) {
                    record(engine.syncBack(fallback, primary));
                }
            }
        } catch (Exception e) {
            lastError = FallbackRecoverySupport.sanitizeMessage(e);
            log.warn("Could not finish preparing the emergency fallback database: {}", lastError);
        } finally {
            lock.unlock();
        }
    }

    /**
     * Called before a backup exports the primary. Returns false when unmerged fallback writes
     * still exist so the existing snapshot is not overwritten.
     */
    public boolean safeToOverwriteSnapshot() {
        if (routing == null || routing.mode() != ResilientRoutingDataSource.Mode.PRIMARY) return true;
        lock.lock();
        try (Connection fallback = routing.fallbackDataSource().getConnection()) {
            int pending;
            try {
                pending = engine.pendingChanges(fallback);
            } catch (Exception e) {
                lastError = FallbackRecoverySupport.sanitizeMessage(e);
                log.error("Could not check the fallback for unmerged writes; keeping the existing snapshot: {}", lastError);
                return false;
            }
            if (pending == 0) return true;
            log.warn("{} unmerged fallback write(s) found while the primary is healthy; merging before the next backup.", pending);
            try (Connection primary = routing.primaryDataSource().getConnection()) {
                record(engine.syncBack(fallback, primary));
                return engine.pendingChanges(fallback) == 0;
            } catch (Exception e) {
                lastError = FallbackRecoverySupport.sanitizeMessage(e);
                log.warn("Merge failed ({}); the existing snapshot is kept so the unmerged writes are not lost.", lastError);
                return false;
            }
        } catch (Exception e) {
            lastError = FallbackRecoverySupport.sanitizeMessage(e);
            log.error("Could not open the fallback database; keeping the existing snapshot: {}", lastError);
            return false;
        } finally {
            lock.unlock();
        }
    }

    /** Mirrors a fresh export of the primary into the fallback: schema, rows, baseline and identity gap. */
    public boolean refreshFallback(Path sqliteSnapshot) {
        if (routing == null) return true;
        if (routing.mode() != ResilientRoutingDataSource.Mode.PRIMARY || sqliteSnapshot == null || snapshotService == null) {
            return false;
        }
        lock.lock();
        try (Connection primary = routing.primaryDataSource().getConnection();
             Connection fallback = routing.fallbackDataSource().getConnection()) {
            if (engine.pendingChanges(fallback) > 0) {
                record(engine.syncBack(fallback, primary));
                if (engine.pendingChanges(fallback) > 0) {
                    log.warn("Skipping the fallback refresh: unmerged writes remain.");
                    return false;
                }
            }
            engine.ensureSchema(primary, fallback);
            int rows = snapshotService.importIntoFallback(sqliteSnapshot);
            engine.recordBaseline(fallback);
            engine.restartIdentities(fallback);
            lastRefreshAt = Instant.now(clock);
            log.info("Emergency fallback refreshed from the primary: {} rows.", rows);
            return true;
        } catch (Exception e) {
            lastError = FallbackRecoverySupport.sanitizeMessage(e);
            log.warn("Could not refresh the emergency fallback database: {}", lastError);
            return false;
        } finally {
            lock.unlock();
        }
    }

    @Override
    public SyncResult sync(Connection fallback, Connection primary) throws SQLException {
        lock.lock();
        try {
            FallbackRecoverySupport.repairPostgresSchema(primary, schemaRepairer);
            SyncResult result = engine.syncBack(fallback, primary);
            record(result);
            return result;
        } finally {
            lock.unlock();
        }
    }

    @Override
    public void afterRecovery(SyncResult lastResult) {
        FallbackRecoverySupport.exportAndRefreshAfterRecovery(snapshotService, this::refreshFallback);
    }

    /** Operator-facing view for the sync status endpoint. */
    public Map<String, Object> diagnostics() {
        return FallbackRecoverySupport.buildDiagnostics(
                routing, engine, lock, lastRefreshAt, lastSyncAt, lastResult, lastError);
    }

    private void record(SyncResult result) {
        if (result == null) return;
        lastResult = result;
        lastSyncAt = Instant.now(clock);
        if (result.conflicts() > 0) {
            log.warn("{} fallback row(s) could not be merged into the primary and are held in fb_conflicts for review.",
                    result.conflicts());
        }
    }
}
