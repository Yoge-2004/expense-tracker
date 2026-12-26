package com.example.expensetracker.infrastructure.resilience.fallback;

import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import javax.sql.DataSource;
import java.io.PrintWriter;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.SQLFeatureNotSupportedException;
import java.sql.SQLTransientConnectionException;
import java.time.Clock;
import java.time.Instant;
import java.util.Objects;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

/**
 * Serves the primary database (Neon) and, while it is unreachable, a local emergency database.
 *
 * <p>When the primary comes back, requests keep being served from the fallback until everything written to the
 * fallback during the outage has been merged into the primary: a first merge runs while the app keeps working,
 * then new connections are held for a moment so a final merge sees every last write, and only then does traffic
 * move back to the primary. If the merge fails the app stays on the fallback and tries again later, so
 * nothing written during an outage is abandoned.</p>
 */
@Slf4j
public class ResilientRoutingDataSource implements DataSource, AutoCloseable {

    private static final long PRIMARY_VALIDATION_INTERVAL_NANOS = TimeUnit.SECONDS.toNanos(5);
    private static final int MAX_ERROR_LENGTH = 256;
    private static final Pattern URL_CREDENTIAL_PATTERN =
            Pattern.compile("(?i)(://[^/\\s:@]+:)([^@\\s]+)(@)");
    private static final Pattern KV_SECRET_PATTERN =
            Pattern.compile("(?i)(password|passwd|pwd|secret|token|api_key|apikey|access_token|auth)\\s*=\\s*([^\\s;,&'\"]+)");
    private static final Pattern BEARER_TOKEN_PATTERN =
            Pattern.compile("(?i)Bearer\\s+[A-Za-z0-9._~+/=-]+");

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
    private final long retryIntervalMs;
    private final long failedRecoveryBackoffMs;
    private final long graceMs;
    private final long gateWaitMs;
    private final Clock clock;

    private final AtomicReference<Mode> mode = new AtomicReference<>(Mode.PRIMARY);
    private final AtomicBoolean closed = new AtomicBoolean(false);
    private final AtomicBoolean hasValidatedPrimary = new AtomicBoolean(false);
    private final AtomicLong lastPrimaryValidNanos = new AtomicLong(0L);
    /** Tracks active fallback connections without blocking nested REQUIRES_NEW transactions on the same thread. */
    private final ReentrantLock leaseMutex = new ReentrantLock();
    private final Condition leasesDrained = leaseMutex.newCondition();
    private final AtomicInteger activeFallbackLeases = new AtomicInteger(0);
    private volatile boolean drainingFallbackLeases = false;
    private volatile RecoveryHandler recoveryHandler;
    private volatile CountDownLatch gate;
    private final AtomicLong nextProbeNanos = new AtomicLong();
    private volatile Instant lastModeChange;
    private volatile String lastRecoveryError;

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
        this.retryIntervalMs = retryIntervalMs;
        this.failedRecoveryBackoffMs = failedRecoveryBackoffMs;
        this.graceMs = graceMs;
        this.gateWaitMs = gateWaitMs;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.lastModeChange = Instant.now(this.clock);
        if (primaryDs == null) {
            mode.set(Mode.FALLBACK);
        }
    }

    /** Updates the recovery handler. */
    public void setRecoveryHandler(RecoveryHandler handler) {
        this.recoveryHandler = handler;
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
        return lastModeChange;
    }

    /** Why the last attempt to move back to the primary failed, or null. */
    public String lastRecoveryError() {
        return lastRecoveryError;
    }

    /** Actively probes the primary database on a background schedule when operating in fallback mode. */
    public void triggerPrimaryProbeIfFallback() {
        if (mode.get() == Mode.FALLBACK) {
            probePrimaryIfDue();
        }
    }

    // ------------------------------------------------------------------ routing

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
                Connection connection = tryPrimary(username, password, explicit);
                if (connection != null) {
                    return connection;
                }
                continue;
            }

            if (current == Mode.FALLBACK) {
                probePrimaryIfDue();
                Connection connection = leasedFallbackConnection(username, password, explicit);
                if (connection != null) {
                    return connection;
                }
                continue;
            }

            CountDownLatch recoveryGate = gate;
            if (recoveryGate == null) {
                // Recovery is doing its first merge while requests continue to use the fallback.
                Connection connection = leasedFallbackConnection(username, password, explicit);
                if (connection != null) {
                    return connection;
                }
                continue;
            }
            if (!awaitGate(recoveryGate)) {
                throw new SQLTransientConnectionException(
                        "Fallback recovery is still merging writes; retry the database operation.", "08001");
            }
            // The state may now be PRIMARY, FALLBACK, or closed. Choose again so a request that
            // waited for a successful recovery cannot accidentally return to the old store.
        }
    }

    private void probePrimaryIfDue() {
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

    private Connection leasedFallbackConnection(String username, String password, boolean explicit) throws SQLException {
        leaseMutex.lock();
        try {
            if (closed.get()) {
                throw new SQLException("ResilientRoutingDataSource is closed", "08003");
            }
            Mode current = mode.get();
            if (drainingFallbackLeases || current == Mode.PRIMARY || (current == Mode.RECOVERING && gate != null)) {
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
            return trackFallbackLease(connection);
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

    private boolean beginDrainAndAwait(CountDownLatch recoveryGate, long timeoutMs) throws InterruptedException, SQLException {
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

    private Connection trackFallbackLease(Connection connection) {
        AtomicBoolean leaseClosed = new AtomicBoolean();
        return (Connection) Proxy.newProxyInstance(
                Connection.class.getClassLoader(),
                new Class<?>[]{Connection.class},
                (proxy, method, args) -> {
                    String name = method.getName();
                    if (method.getDeclaringClass() == Object.class) {
                        return switch (name) {
                            case "equals" -> proxy == args[0];
                            case "hashCode" -> System.identityHashCode(proxy);
                            case "toString" -> "FallbackLeaseProxy[" + connection + "]";
                            default -> method.invoke(connection, args);
                        };
                    }
                    if ("close".equals(name) && method.getParameterCount() == 0) {
                        if (leaseClosed.compareAndSet(false, true)) {
                            try {
                                return method.invoke(connection, args);
                            } catch (InvocationTargetException e) {
                                throw e.getCause();
                            } finally {
                                releaseFallbackLease();
                            }
                        }
                        return null;
                    }
                    try {
                        return method.invoke(connection, args);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });
    }

    private Connection tryPrimary(String username, String password, boolean explicit) {
        if (primaryDs == null || closed.get()) {
            return null;
        }
        Connection connection = null;
        try {
            connection = explicit ? primaryDs.getConnection(username, password) : primaryDs.getConnection();
            if (connection == null || connection.isClosed()) {
                closeQuietly(connection);
                throw new SQLException("Primary database returned an invalid connection");
            }
            long now = System.nanoTime();
            if (!hasValidatedPrimary.get() || (now - lastPrimaryValidNanos.get()) >= PRIMARY_VALIDATION_INTERVAL_NANOS) {
                if (!connection.isValid(5)) {
                    closeQuietly(connection);
                    throw new SQLException("Primary database returned an invalid connection");
                }
                lastPrimaryValidNanos.set(now);
                hasValidatedPrimary.set(true);
            }
            return connection;
        } catch (Exception e) {
            closeQuietly(connection);
            if (!closed.get()) {
                String reason = e.getMessage() != null && !e.getMessage().isBlank()
                        ? e.getMessage()
                        : e.getClass().getSimpleName();
                enterFallback(reason);
            }
            return null;
        }
    }

    private void enterFallback(String reason) {
        if (closed.get()) {
            return;
        }
        if (mode.compareAndSet(Mode.PRIMARY, Mode.FALLBACK)) {
            hasValidatedPrimary.set(false);
            nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(retryIntervalMs));
            lastModeChange = Instant.now(clock);
            log.warn("Primary database unavailable; entering emergency fallback mode: {}", sanitizeError(reason));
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
            log.debug("Primary database recovery probe failed: {}", sanitizeError(e.getMessage()));
            nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(failedRecoveryBackoffMs));
            return;
        }
        beginRecovery();
    }

    private void beginRecovery() {
        if (closed.get()) {
            return;
        }
        if (!mode.compareAndSet(Mode.FALLBACK, Mode.RECOVERING)) {
            return;
        }
        lastModeChange = Instant.now(clock);
        RecoveryHandler handler = recoveryHandler;
        if (handler == null) {
            log.info("Primary database restored; switching back from the emergency fallback.");
            hasValidatedPrimary.set(false);
            mode.set(Mode.PRIMARY);
            return;
        }
        Thread.ofVirtual().name("fallback-recovery").start(() -> runRecovery(handler));
    }

    private void runRecovery(RecoveryHandler handler) {
        SyncResult last = SyncResult.none();
        boolean success = false;
        try (Connection primary = primaryDs.getConnection(); Connection fallback = fallbackDs.getConnection()) {
            if (closed.get()) {
                return;
            }
            log.info("Primary database restored; merging changes made in the emergency fallback before switching back.");
            SyncResult first = handler.sync(fallback, primary);

            CountDownLatch recoveryGate = new CountDownLatch(1);
            if (!beginDrainAndAwait(recoveryGate, graceMs)) {
                throw new SQLException("Fallback connections remained open when the final merge started.");
            }
            last = handler.sync(fallback, primary);

            lastRecoveryError = null;
            hasValidatedPrimary.set(false);
            mode.set(Mode.PRIMARY);
            lastModeChange = Instant.now(clock);
            success = true;
            log.info("Switched back to the primary database. Merged during recovery: {} then {}.", first, last);
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
            lastRecoveryError = "interrupted";
            fail("interrupted");
        } catch (Throwable e) {
            if (!closed.get()) {
                String sanitized = sanitizeError(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                lastRecoveryError = sanitized;
                fail(sanitized);
            }
            if (e instanceof Error err) {
                throw err;
            }
        } finally {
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
        if (success && !closed.get()) {
            try {
                handler.afterRecovery(last);
            } catch (RuntimeException e) {
                log.warn("Post-recovery step failed: {}", sanitizeError(e.getMessage()));
            }
        }
    }

    private void fail(String sanitizedReason) {
        log.error("Could not merge the fallback into the primary database ({}); staying on the fallback and retrying later.",
                sanitizedReason);
        mode.set(Mode.FALLBACK);
        lastModeChange = Instant.now(clock);
        nextProbeNanos.set(System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(failedRecoveryBackoffMs));
    }

    private boolean awaitGate(CountDownLatch g) {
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

    static String sanitizeError(String raw) {
        if (raw == null || raw.isBlank()) {
            return "unknown error";
        }
        String clean = LoggingUtils.sanitize(raw);
        clean = URL_CREDENTIAL_PATTERN.matcher(clean).replaceAll("$1[REDACTED]$3");
        clean = KV_SECRET_PATTERN.matcher(clean).replaceAll("$1=[REDACTED]");
        clean = BEARER_TOKEN_PATTERN.matcher(clean).replaceAll("Bearer [REDACTED]");
        return clean.length() > MAX_ERROR_LENGTH
                ? clean.substring(0, MAX_ERROR_LENGTH) + "..."
                : clean;
    }

    private static void closeQuietly(Connection connection) {
        if (connection != null) {
            try {
                connection.close();
            } catch (SQLException _) {
                // nothing useful to do with a connection that will not close
            }
        }
    }

    /** Closes both pools when the application shuts down (Spring calls this as the inferred destroy method). */
    @Override
    public void close() {
        if (!closed.compareAndSet(false, true)) {
            return;
        }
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
        closePool(primaryDs);
        closePool(fallbackDs);
    }

    private static void closePool(DataSource ds) {
        if (ds instanceof AutoCloseable closeable) {
            try {
                closeable.close();
            } catch (Exception e) {
                log.debug("Could not close a database pool cleanly: {}", sanitizeError(e.getMessage()));
            }
        }
    }

    // ------------------------------------------------------------------ DataSource plumbing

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
