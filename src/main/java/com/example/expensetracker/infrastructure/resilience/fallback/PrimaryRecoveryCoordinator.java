package com.example.expensetracker.infrastructure.resilience.fallback;

import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;
import lombok.extern.slf4j.Slf4j;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Coordinates primary connection validation, fallback transition, background primary probing,
 * and two-phase merge recovery back to the primary database.
 */
@Slf4j
final class PrimaryRecoveryCoordinator {

    private static final long PRIMARY_VALIDATION_INTERVAL_NANOS = TimeUnit.SECONDS.toNanos(5);

    private final DataSource primaryDs;
    private final DataSource fallbackDs;
    private final FallbackLeaseManager leaseManager;
    private final AtomicReference<ResilientRoutingDataSource.Mode> mode;
    private final AtomicBoolean closed;
    private final long retryIntervalMs;
    private final long failedRecoveryBackoffMs;
    private final long graceMs;
    private final Clock clock;

    private final AtomicBoolean hasValidatedPrimary = new AtomicBoolean(false);
    private final AtomicLong lastPrimaryValidNanos = new AtomicLong(0L);
    private final AtomicLong nextProbeNanos = new AtomicLong();

    private volatile ResilientRoutingDataSource.RecoveryHandler recoveryHandler;
    private volatile Instant lastModeChange;
    private volatile String lastRecoveryError;

    PrimaryRecoveryCoordinator(
            DataSource primaryDs,
            DataSource fallbackDs,
            FallbackLeaseManager leaseManager,
            AtomicReference<ResilientRoutingDataSource.Mode> mode,
            AtomicBoolean closed,
            long retryIntervalMs,
            long failedRecoveryBackoffMs,
            long graceMs,
            Clock clock) {
        this.primaryDs = primaryDs;
        this.fallbackDs = fallbackDs;
        this.leaseManager = leaseManager;
        this.mode = mode;
        this.closed = closed;
        this.retryIntervalMs = retryIntervalMs;
        this.failedRecoveryBackoffMs = failedRecoveryBackoffMs;
        this.graceMs = graceMs;
        this.clock = clock;
        this.lastModeChange = Instant.now(clock);
    }

    void setRecoveryHandler(ResilientRoutingDataSource.RecoveryHandler handler) {
        this.recoveryHandler = handler;
    }

    Instant lastModeChange() {
        return lastModeChange;
    }

    String lastRecoveryError() {
        return lastRecoveryError;
    }

    Connection tryPrimary(String username, String password, boolean explicit) {
        if (primaryDs == null || closed.get()) {
            return null;
        }
        Connection connection = null;
        try {
            connection = explicit ? primaryDs.getConnection(username, password) : primaryDs.getConnection();
            if (connection == null || connection.isClosed()) {
                ResilientRoutingSupport.closeQuietly(connection);
                throw new SQLException("Primary database returned an invalid connection");
            }
            long now = System.nanoTime();
            if (!hasValidatedPrimary.get() || (now - lastPrimaryValidNanos.get()) >= PRIMARY_VALIDATION_INTERVAL_NANOS) {
                if (!connection.isValid(5)) {
                    ResilientRoutingSupport.closeQuietly(connection);
                    throw new SQLException("Primary database returned an invalid connection");
                }
                lastPrimaryValidNanos.set(now);
                hasValidatedPrimary.set(true);
            }
            return connection;
        } catch (Exception e) {
            ResilientRoutingSupport.closeQuietly(connection);
            if (!closed.get()) {
                String reason = e.getMessage() != null && !e.getMessage().isBlank()
                        ? e.getMessage()
                        : e.getClass().getSimpleName();
                enterFallback(reason);
            }
            return null;
        }
    }

    void probePrimaryIfDue() {
        if (closed.get() || primaryDs == null) {
            return;
        }
        long now = System.nanoTime();
        long nextProbe = nextProbeNanos.get();
        if ((now - nextProbe) >= 0
                && nextProbeNanos.compareAndSet(nextProbe, now + TimeUnit.MILLISECONDS.toNanos(failedRecoveryBackoffMs))) {
            Thread.ofVirtual().name("neon-primary-probe").start(this::probePrimary);
        }
    }

    private void enterFallback(String reason) {
        if (closed.get()) {
            return;
        }
        if (mode.compareAndSet(ResilientRoutingDataSource.Mode.PRIMARY, ResilientRoutingDataSource.Mode.FALLBACK)) {
            hasValidatedPrimary.set(false);
            nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(retryIntervalMs));
            lastModeChange = Instant.now(clock);
            log.warn("Primary database unavailable; entering emergency fallback mode: {}",
                    ResilientRoutingSupport.sanitizeError(reason));
        }
    }

    private void probePrimary() {
        if (closed.get() || primaryDs == null) {
            return;
        }
        try (Connection probe = primaryDs.getConnection()) {
            if (probe == null || !probe.isValid(5)) {
                nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(failedRecoveryBackoffMs));
                return;
            }
        } catch (Exception e) {
            log.debug("Primary database recovery probe failed: {}", ResilientRoutingSupport.sanitizeError(e.getMessage()));
            nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(failedRecoveryBackoffMs));
            return;
        }
        beginRecovery();
    }

    private void beginRecovery() {
        if (closed.get()) {
            return;
        }
        if (!mode.compareAndSet(ResilientRoutingDataSource.Mode.FALLBACK, ResilientRoutingDataSource.Mode.RECOVERING)) {
            return;
        }
        lastModeChange = Instant.now(clock);
        ResilientRoutingDataSource.RecoveryHandler handler = recoveryHandler;
        if (handler == null) {
            log.info("Primary database restored; switching back from the emergency fallback.");
            hasValidatedPrimary.set(false);
            mode.set(ResilientRoutingDataSource.Mode.PRIMARY);
            return;
        }
        Thread.ofVirtual().name("fallback-recovery").start(() -> runRecovery(handler));
    }

    private void runRecovery(ResilientRoutingDataSource.RecoveryHandler handler) {
        SyncResult last = SyncResult.none();
        boolean success = false;
        try (Connection primary = primaryDs.getConnection(); Connection fallback = fallbackDs.getConnection()) {
            if (closed.get()) {
                return;
            }
            log.info("Primary database restored; merging changes made in the emergency fallback before switching back.");
            SyncResult first = handler.sync(fallback, primary);

            CountDownLatch recoveryGate = new CountDownLatch(1);
            if (!leaseManager.beginDrainAndAwait(recoveryGate, graceMs)) {
                throw new SQLException("Fallback connections remained open when the final merge started.");
            }
            last = handler.sync(fallback, primary);

            lastRecoveryError = null;
            hasValidatedPrimary.set(false);
            mode.set(ResilientRoutingDataSource.Mode.PRIMARY);
            lastModeChange = Instant.now(clock);
            success = true;
            log.info("Switched back to the primary database. Merged during recovery: {} then {}.", first, last);
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            lastRecoveryError = "interrupted";
            fail("interrupted");
        } catch (Throwable e) {
            if (!closed.get()) {
                String sanitized = ResilientRoutingSupport.sanitizeError(
                        e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                lastRecoveryError = sanitized;
                fail(sanitized);
            }
            if (e instanceof Error err) {
                throw err;
            }
        } finally {
            leaseManager.releaseGateAndStopDraining();
        }
        if (success && !closed.get()) {
            try {
                handler.afterRecovery(last);
            } catch (RuntimeException e) {
                log.warn("Post-recovery step failed: {}", ResilientRoutingSupport.sanitizeError(e.getMessage()));
            }
        }
    }

    private void fail(String sanitizedReason) {
        log.error("Could not merge the fallback into the primary database ({}); staying on the fallback and retrying later.",
                sanitizedReason);
        mode.set(ResilientRoutingDataSource.Mode.FALLBACK);
        lastModeChange = Instant.now(clock);
        nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(failedRecoveryBackoffMs));
    }
}
