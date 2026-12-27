package com.example.expensetracker.infrastructure.resilience.fallback;

import lombok.extern.slf4j.Slf4j;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Tracks active fallback database leases and coordinates draining and gating during primary
 * recovery without blocking nested {@code REQUIRES_NEW} transactions on the same thread.
 */
@Slf4j
final class FallbackLeaseManager {

    private final DataSource fallbackDs;
    private final AtomicReference<ResilientRoutingDataSource.Mode> mode;
    private final AtomicBoolean closed;
    private final long gateWaitMs;

    private final ReentrantLock leaseMutex = new ReentrantLock();
    private final Condition leasesDrained = leaseMutex.newCondition();
    private final AtomicInteger activeFallbackLeases = new AtomicInteger(0);
    private volatile boolean drainingFallbackLeases = false;
    private volatile CountDownLatch gate;

    FallbackLeaseManager(
            DataSource fallbackDs,
            AtomicReference<ResilientRoutingDataSource.Mode> mode,
            AtomicBoolean closed,
            long gateWaitMs) {
        this.fallbackDs = fallbackDs;
        this.mode = mode;
        this.closed = closed;
        this.gateWaitMs = gateWaitMs;
    }

    CountDownLatch currentGate() {
        return gate;
    }

    Connection acquireFallbackLease(String username, String password, boolean explicit) throws SQLException {
        leaseMutex.lock();
        try {
            if (closed.get()) {
                throw new SQLException("ResilientRoutingDataSource is closed", "08003");
            }
            ResilientRoutingDataSource.Mode current = mode.get();
            if (drainingFallbackLeases
                    || current == ResilientRoutingDataSource.Mode.PRIMARY
                    || (current == ResilientRoutingDataSource.Mode.RECOVERING && gate != null)) {
                return null;
            }
            activeFallbackLeases.incrementAndGet();
        } finally {
            leaseMutex.unlock();
        }
        try {
            log.debug("Serving the emergency local datastore. This is only a recovery store and may be stale.");
            Connection connection = explicit
                    ? fallbackDs.getConnection(username, password)
                    : fallbackDs.getConnection();
            if (connection == null) {
                throw new SQLException("Fallback database returned a null connection");
            }
            return ResilientRoutingSupport.trackFallbackLease(connection, this::releaseFallbackLease);
        } catch (Throwable t) {
            releaseFallbackLease();
            throw t;
        }
    }

    private void releaseFallbackLease() {
        if (activeFallbackLeases.decrementAndGet() <= 0) {
            leaseMutex.lock();
            try {
                if (activeFallbackLeases.get() <= 0) {
                    leasesDrained.signalAll();
                }
            } finally {
                leaseMutex.unlock();
            }
        }
    }

    boolean beginDrainAndAwait(CountDownLatch recoveryGate, long timeoutMs) throws InterruptedException, SQLException {
        long remainingNanos = TimeUnit.MILLISECONDS.toNanos(Math.max(timeoutMs, 0));
        leaseMutex.lock();
        try {
            if (closed.get()) {
                throw new SQLException("ResilientRoutingDataSource is closed", "08003");
            }
            gate = recoveryGate;
            drainingFallbackLeases = true;
            while (activeFallbackLeases.get() > 0) {
                if (closed.get()) {
                    throw new SQLException("ResilientRoutingDataSource is closed", "08003");
                }
                if (remainingNanos <= 0L) {
                    return false;
                }
                remainingNanos = leasesDrained.awaitNanos(remainingNanos);
            }
            return true;
        } finally {
            leaseMutex.unlock();
        }
    }

    void releaseGateAndStopDraining() {
        CountDownLatch g;
        leaseMutex.lock();
        try {
            drainingFallbackLeases = false;
            g = gate;
            gate = null;
        } finally {
            leaseMutex.unlock();
        }
        if (g != null) {
            g.countDown();
        }
    }

    boolean awaitGate(CountDownLatch g) {
        try {
            if (!g.await(gateWaitMs, TimeUnit.MILLISECONDS)) {
                log.warn("Fallback merge did not finish before the connection wait limit; refusing a fallback "
                        + "connection so writes cannot arrive after the final merge.");
                return false;
            }
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            log.warn("Interrupted while waiting for the fallback merge; refusing a database connection.");
            return false;
        }
        return true;
    }

    void closeAndReleaseAll() {
        CountDownLatch activeGate;
        leaseMutex.lock();
        try {
            drainingFallbackLeases = false;
            activeGate = gate;
            gate = null;
            leasesDrained.signalAll();
        } finally {
            leaseMutex.unlock();
        }
        if (activeGate != null) {
            activeGate.countDown();
        }
    }
}
