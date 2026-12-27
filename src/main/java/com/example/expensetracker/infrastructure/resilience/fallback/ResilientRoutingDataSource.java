package com.example.expensetracker.infrastructure.resilience.fallback;

import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;

import javax.sql.DataSource;
import java.io.PrintWriter;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.sql.SQLTransientConnectionException;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Serves the primary database (Neon) and, while it is unreachable, a local emergency database.
 *
 * <p>Delegates fallback lease tracking/draining to {@link FallbackLeaseManager} and primary health
 * probing/two-phase merge recovery to {@link PrimaryRecoveryCoordinator}.</p>
 */
public class ResilientRoutingDataSource implements DataSource, AutoCloseable {

    /** Where requests are currently served from. */
    public enum Mode {
        /** The primary database is healthy and serving requests. */
        PRIMARY,
        /** The primary is unreachable; the local emergency database is serving requests. */
        FALLBACK,
        /** The primary is back; fallback writes are being merged into it before traffic moves over. */
        RECOVERING
    }

    /** Carries the fallback's changes back to the primary. Implemented by the application. */
    public interface RecoveryHandler {
        /** Merges changes made in the fallback into the primary. May be called more than once per recovery. */
        SyncResult sync(Connection fallback, Connection primary) throws SQLException;

        /** Called after traffic has moved back to the primary, e.g. to re-mirror the fallback. */
        void afterRecovery(SyncResult lastResult);
    }

    private final DataSource primaryDs;
    private final DataSource fallbackDs;
    private final AtomicReference<Mode> mode = new AtomicReference<>(Mode.PRIMARY);
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final FallbackLeaseManager leaseManager;
    private final PrimaryRecoveryCoordinator recoveryCoordinator;

    public ResilientRoutingDataSource(DataSource primaryDs, DataSource fallbackDs) {
        this(primaryDs, fallbackDs, 15_000, 60_000, 5_000, 15_000, Clock.systemUTC());
    }

    public ResilientRoutingDataSource(DataSource primaryDs, DataSource fallbackDs, Clock clock) {
        this(primaryDs, fallbackDs, 15_000, 60_000, 5_000, 15_000, clock);
    }

    /** Intervals are injectable so the state machine can be tested quickly. */
    public ResilientRoutingDataSource(DataSource primaryDs, DataSource fallbackDs, long retryIntervalMs,
                                      long failedRecoveryBackoffMs, long graceMs, long gateWaitMs) {
        this(primaryDs, fallbackDs, retryIntervalMs, failedRecoveryBackoffMs, graceMs, gateWaitMs, Clock.systemUTC());
    }

    public ResilientRoutingDataSource(DataSource primaryDs, DataSource fallbackDs, long retryIntervalMs,
                                      long failedRecoveryBackoffMs, long graceMs, long gateWaitMs, Clock clock) {
        this.primaryDs = primaryDs;
        this.fallbackDs = Objects.requireNonNull(fallbackDs, "fallbackDs must not be null");
        if (retryIntervalMs < 0 || failedRecoveryBackoffMs < 0 || graceMs < 0 || gateWaitMs < 0) {
            throw new IllegalArgumentException("Routing intervals must be non-negative");
        }
        Clock resolvedClock = clock != null ? clock : Clock.systemUTC();
        if (primaryDs == null) {
            mode.set(Mode.FALLBACK);
        }
        this.leaseManager = new FallbackLeaseManager(this.fallbackDs, mode, closed, gateWaitMs);
        this.recoveryCoordinator = new PrimaryRecoveryCoordinator(
                this.primaryDs, this.fallbackDs, this.leaseManager, mode, closed,
                retryIntervalMs, failedRecoveryBackoffMs, graceMs, resolvedClock);
    }

    /** Updates the recovery handler. */
    public void setRecoveryHandler(RecoveryHandler handler) {
        recoveryCoordinator.setRecoveryHandler(handler);
    }

    /** Executes {@code mode} (mode). */
    public Mode mode() {
        return mode.get();
    }

    /** Executes {@code primaryDataSource} (primary data source). */
    public DataSource primaryDataSource() {
        return primaryDs;
    }

    /** Executes {@code fallbackDataSource} (fallback data source). */
    public DataSource fallbackDataSource() {
        return fallbackDs;
    }

    /** Executes {@code lastModeChange} (last mode change). */
    public Instant lastModeChange() {
        return recoveryCoordinator.lastModeChange();
    }

    /** Why the last attempt to move back to the primary failed, or null. */
    public String lastRecoveryError() {
        return recoveryCoordinator.lastRecoveryError();
    }

    /** Actively probes the primary database on a background schedule when operating in fallback mode. */
    public void triggerPrimaryProbeIfFallback() {
        if (mode.get() == Mode.FALLBACK) {
            recoveryCoordinator.probePrimaryIfDue();
        }
    }

    @Override
    public Connection getConnection() throws SQLException {
        return route(null, null, false);
    }

    @Override
    public Connection getConnection(String username, String password) throws SQLException {
        return route(username, password, true);
    }

    private Connection route(String username, String password, boolean explicit) throws SQLException {
        while (true) {
            if (closed.get()) {
                throw new SQLException("ResilientRoutingDataSource is closed", "08003");
            }
            Mode current = mode.get();
            if (current == Mode.PRIMARY) {
                Connection connection = recoveryCoordinator.tryPrimary(username, password, explicit);
                if (connection != null) {
                    return connection;
                }
                continue;
            }
            if (current == Mode.FALLBACK) {
                recoveryCoordinator.probePrimaryIfDue();
                Connection connection = leaseManager.acquireFallbackLease(username, password, explicit);
                if (connection != null) {
                    return connection;
                }
                continue;
            }
            CountDownLatch recoveryGate = leaseManager.currentGate();
            if (recoveryGate == null) {
                Connection connection = leaseManager.acquireFallbackLease(username, password, explicit);
                if (connection != null) {
                    return connection;
                }
                continue;
            }
            if (!leaseManager.awaitGate(recoveryGate)) {
                throw new SQLTransientConnectionException(
                        "Fallback recovery is still merging writes; retry the database operation.", "08001");
            }
        }
    }

    static String sanitizeError(String raw) {
        return ResilientRoutingSupport.sanitizeError(raw);
    }

    /** Closes both pools when the application shuts down (Spring calls this as the inferred destroy method). */
    @Override
    public void close() {
        if (!closed.compareAndSet(false, true)) {
            return;
        }
        leaseManager.closeAndReleaseAll();
        ResilientRoutingSupport.closePool(primaryDs);
        ResilientRoutingSupport.closePool(fallbackDs);
    }

    @Override
    public PrintWriter getLogWriter() throws SQLException {
        DataSource active = activeTarget();
        return active != null ? active.getLogWriter() : null;
    }

    @Override
    public void setLogWriter(PrintWriter out) throws SQLException {
        DataSource active = activeTarget();
        if (active != null) {
            active.setLogWriter(out);
        }
    }

    @Override
    public void setLoginTimeout(int seconds) throws SQLException {
        DataSource active = activeTarget();
        if (active != null) {
            active.setLoginTimeout(seconds);
        }
    }

    @Override
    public int getLoginTimeout() throws SQLException {
        DataSource active = activeTarget();
        return active != null ? active.getLoginTimeout() : 0;
    }

    @Override
    public java.util.logging.Logger getParentLogger() throws SQLFeatureNotSupportedException {
        throw new SQLFeatureNotSupportedException();
    }

    @Override
    @SuppressWarnings("unchecked")
    public <T> T unwrap(Class<T> iface) throws SQLException {
        Objects.requireNonNull(iface, "iface must not be null");
        if (iface.isInstance(this)) {
            return (T) this;
        }
        DataSource active = activeTarget();
        if (active != null && active.isWrapperFor(iface)) {
            return active.unwrap(iface);
        }
        throw new SQLException("DataSource of type [" + getClass().getName() + "] cannot be unwrapped as [" + iface.getName() + "]");
    }

    @Override
    public boolean isWrapperFor(Class<?> iface) throws SQLException {
        Objects.requireNonNull(iface, "iface must not be null");
        if (iface.isInstance(this)) {
            return true;
        }
        DataSource active = activeTarget();
        return active != null && active.isWrapperFor(iface);
    }

    private DataSource activeTarget() {
        return (mode.get() == Mode.PRIMARY && primaryDs != null) ? primaryDs : fallbackDs;
    }
}
