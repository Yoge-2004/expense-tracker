package com.example.expensetracker.infrastructure.resilience.fallback;

import com.example.expensetracker.infrastructure.resilience.sync.SyncResult;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import javax.sql.DataSource;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("ResilientRoutingDataSource")
class ResilientRoutingDataSourceTest {

    private static final long RETRY_MS = 30;
    private static final long BACKOFF_MS = 60;
    private static final long GRACE_MS = 30;

    private final AtomicBoolean primaryDown = new AtomicBoolean(false);
    private final DataSource primary = switchable(h2("primary_" + System.nanoTime()), primaryDown);
    private final DataSource fallback = h2("fallback_" + System.nanoTime());

    private ResilientRoutingDataSource routing() {
        return new ResilientRoutingDataSource(primary, fallback, RETRY_MS, BACKOFF_MS, GRACE_MS, 5_000);
    }

    @Test
    @DisplayName("serves the primary while it is healthy")
    void servesPrimary() throws Exception {
        ResilientRoutingDataSource ds = routing();
        try (Connection c = ds.getConnection()) {
            assertTrue(url(c).contains("primary_"));
        }
        assertEquals(ResilientRoutingDataSource.Mode.PRIMARY, ds.mode());
    }

    @Test
    @DisplayName("falls back to the local store when the primary fails")
    void fallsBack() throws Exception {
        ResilientRoutingDataSource ds = routing();
        primaryDown.set(true);
        try (Connection c = ds.getConnection()) {
            assertTrue(url(c).contains("fallback_"));
        }
        assertEquals(ResilientRoutingDataSource.Mode.FALLBACK, ds.mode());
    }

    @Test
    @DisplayName("switches straight back when no recovery handler is registered")
    void switchesBackWithoutHandler() throws Exception {
        ResilientRoutingDataSource ds = routing();
        primaryDown.set(true);
        ds.getConnection().close();
        primaryDown.set(false);

        assertTrue(waitFor(() -> {
            try (Connection c = ds.getConnection()) {
                return ds.mode() == ResilientRoutingDataSource.Mode.PRIMARY && url(c).contains("primary_");
            } catch (SQLException e) {
                return false;
            }
        }), "condition not met within 5 seconds");
    }

    @Test
    @DisplayName("merges fallback writes twice, serves the fallback meanwhile, then switches back")
    void mergesBeforeSwitchingBack() throws Exception {
        ResilientRoutingDataSource ds = routing();
        RecordingHandler handler = new RecordingHandler();
        ds.setRecoveryHandler(handler);
        primaryDown.set(true);
        ds.getConnection().close();
        primaryDown.set(false);

        assertTrue(waitFor(() -> {
            try (Connection c = ds.getConnection()) {
                return ds.mode() == ResilientRoutingDataSource.Mode.PRIMARY;
            } catch (SQLException e) {
                return false;
            }
        }), "condition not met within 5 seconds");

        assertEquals(2, handler.syncs.get(), "a live pass and a final pass");
        assertTrue(waitFor(() -> handler.afterRecovery.get() == 1), "condition not met within 5 seconds");
        assertNull(ds.lastRecoveryError());
    }

    @Test
    @DisplayName("holds new connections during the final merge so no write is missed")
    void gatesNewConnectionsDuringFinalPass() throws Exception {
        ResilientRoutingDataSource ds = routing();
        CountDownLatch finalPassStarted = new CountDownLatch(1);
        AtomicBoolean finalPassDone = new AtomicBoolean(false);
        AtomicInteger calls = new AtomicInteger();
        ds.setRecoveryHandler(new ResilientRoutingDataSource.RecoveryHandler() {
            @Override
            public SyncResult sync(Connection fallbackConnection, Connection primaryConnection) throws SQLException {
                if (calls.incrementAndGet() == 2) {
                    finalPassStarted.countDown();
                    sleep(300);
                    finalPassDone.set(true);
                }
                return SyncResult.none();
            }

            @Override
            public void afterRecovery(SyncResult lastResult) {
                // not needed here
            }
        });
        primaryDown.set(true);
        ds.getConnection().close();
        primaryDown.set(false);

        // Keep nudging the router until recovery starts.
        Thread nudge = new Thread(() -> {
            while (finalPassStarted.getCount() > 0) {
                try (Connection c = ds.getConnection()) {
                    sleep(5);
                } catch (SQLException _) {
                    // keep trying
                }
            }
        });
        nudge.start();
        assertTrue(finalPassStarted.await(5, TimeUnit.SECONDS), "final merge pass never started");
        nudge.join(2_000);

        try (Connection c = ds.getConnection()) {
            assertNotNull(c);
            assertTrue(finalPassDone.get(), "a connection was handed out while the final merge was still running");
        }
    }

    @Test
    @DisplayName("stays on the fallback and retries when the merge fails")
    void staysOnFallbackWhenMergeFails() throws Exception {
        ResilientRoutingDataSource ds = routing();
        AtomicInteger attempts = new AtomicInteger();
        ds.setRecoveryHandler(new ResilientRoutingDataSource.RecoveryHandler() {
            @Override
            public SyncResult sync(Connection fallbackConnection, Connection primaryConnection) throws SQLException {
                if (attempts.incrementAndGet() <= 1) {
                    throw new SQLException("primary rejected the merge");
                }
                return SyncResult.none();
            }

            @Override
            public void afterRecovery(SyncResult lastResult) {
                // not needed here
            }
        });
        primaryDown.set(true);
        ds.getConnection().close();
        primaryDown.set(false);

        assertTrue(waitFor(() -> {
            try (Connection c = ds.getConnection()) {
                return attempts.get() >= 1;
            } catch (SQLException e) {
                return false;
            }
        }), "condition not met within 5 seconds");
        // The first attempt failed: the app is still being served by the fallback, not silently moved over.
        assertTrue(ds.lastRecoveryError() != null || ds.mode() != ResilientRoutingDataSource.Mode.PRIMARY);

        // It retries on its own and succeeds the second time.
        assertTrue(waitFor(() -> {
            try (Connection c = ds.getConnection()) {
                return ds.mode() == ResilientRoutingDataSource.Mode.PRIMARY;
            } catch (SQLException e) {
                return false;
            }
        }), "condition not met within 5 seconds");
        assertTrue(attempts.get() >= 2);
    }

    @Test
    @DisplayName("RRDS-001: close() fails fast on new connections and releases gated callers")
    void closeFailsFastAndReleasesGatedCallers() throws Exception {
        ResilientRoutingDataSource ds = new ResilientRoutingDataSource(primary, fallback, RETRY_MS, BACKOFF_MS, GRACE_MS, 10_000);
        CountDownLatch inFinalMerge = new CountDownLatch(1);
        CountDownLatch releaseMerge = new CountDownLatch(1);
        AtomicInteger syncCalls = new AtomicInteger();
        ds.setRecoveryHandler(new ResilientRoutingDataSource.RecoveryHandler() {
            @Override
            public SyncResult sync(Connection fallbackConnection, Connection primaryConnection) throws SQLException {
                if (syncCalls.incrementAndGet() == 2) {
                    inFinalMerge.countDown();
                    try {
                        releaseMerge.await(5, TimeUnit.SECONDS);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                }
                return SyncResult.none();
            }

            @Override
            public void afterRecovery(SyncResult lastResult) {}
        });

        primaryDown.set(true);
        ds.getConnection().close();
        primaryDown.set(false);

        Thread nudger = new Thread(() -> {
            while (inFinalMerge.getCount() > 0) {
                try (Connection ignored = ds.getConnection()) {
                    sleep(5);
                } catch (SQLException _) {
                    return;
                }
            }
        });
        nudger.start();
        assertTrue(inFinalMerge.await(5, TimeUnit.SECONDS));

        AtomicReference<Throwable> waiterError = new AtomicReference<>();
        Thread gatedCaller = new Thread(() -> {
            try {
                ds.getConnection();
            } catch (Throwable t) {
                waiterError.set(t);
            }
        });
        gatedCaller.start();
        sleep(50);

        // Closing while gated must unblock gatedCaller immediately with a closed SQLException
        ds.close();
        releaseMerge.countDown();
        gatedCaller.join(2_000);
        nudger.join(2_000);

        assertNotNull(waiterError.get());
        assertTrue(waiterError.get() instanceof SQLException);
        assertTrue(waiterError.get().getMessage().contains("closed"));
        assertThrows(SQLException.class, ds::getConnection);
    }

    @Test
    @DisplayName("RRDS-001 & RRDS-005: validates constructor arguments and starts in FALLBACK when primaryDs is null")
    void validatesConstructorAndSupportsFallbackOnlyMode() throws Exception {
        assertThrows(NullPointerException.class, () -> new ResilientRoutingDataSource(primary, null));
        assertThrows(IllegalArgumentException.class,
                () -> new ResilientRoutingDataSource(primary, fallback, -1, 60, 30, 100));
        assertThrows(IllegalArgumentException.class,
                () -> new ResilientRoutingDataSource(primary, fallback, 30, -1, 30, 100));

        ResilientRoutingDataSource fallbackOnly = new ResilientRoutingDataSource(null, fallback);
        assertEquals(ResilientRoutingDataSource.Mode.FALLBACK, fallbackOnly.mode());
        try (Connection c = fallbackOnly.getConnection()) {
            assertTrue(url(c).contains("fallback_"));
        }
    }

    @Test
    @DisplayName("RRDS-002: releases fallback lease cleanly when fallback DataSource returns null")
    void releasesFallbackLeaseWhenFallbackReturnsNull() throws Exception {
        AtomicBoolean returnNull = new AtomicBoolean(true);
        DataSource flakyFallback = (DataSource) Proxy.newProxyInstance(
                DataSource.class.getClassLoader(),
                new Class<?>[]{DataSource.class},
                (proxy, method, args) -> {
                    if ("getConnection".equals(method.getName()) && returnNull.get()) {
                        return null;
                    }
                    try {
                        return method.invoke(fallback, args);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });

        ResilientRoutingDataSource ds = new ResilientRoutingDataSource(primary, flakyFallback, RETRY_MS, BACKOFF_MS, GRACE_MS, 5_000);
        ds.setRecoveryHandler(new RecordingHandler());
        primaryDown.set(true);

        assertThrows(SQLException.class, ds::getConnection);
        assertEquals(ResilientRoutingDataSource.Mode.FALLBACK, ds.mode());

        // If the lease had leaked, recovery drain would time out; verify recovery completes cleanly.
        returnNull.set(false);
        primaryDown.set(false);
        assertTrue(waitFor(() -> {
            try (Connection c = ds.getConnection()) {
                return ds.mode() == ResilientRoutingDataSource.Mode.PRIMARY;
            } catch (SQLException e) {
                return false;
            }
        }), "condition not met within 5 seconds");
    }

    @Test
    @DisplayName("RRDS-003 & RRDS-005: throttles primary isValid checks and delegates JDBC Wrapper unwrap")
    void throttlesPrimaryIsValidAndDelegatesWrapper() throws Exception {
        AtomicInteger isValidCalls = new AtomicInteger();
        JdbcDataSource rawPrimary = h2("primary_throttle_" + System.nanoTime());
        DataSource countingPrimary = (DataSource) Proxy.newProxyInstance(
                DataSource.class.getClassLoader(),
                new Class<?>[]{DataSource.class},
                (proxy, method, args) -> {
                    if ("getConnection".equals(method.getName())) {
                        Connection real = rawPrimary.getConnection();
                        return Proxy.newProxyInstance(
                                Connection.class.getClassLoader(),
                                new Class<?>[]{Connection.class},
                                (cp, cm, ca) -> {
                                    if ("isValid".equals(cm.getName())) {
                                        isValidCalls.incrementAndGet();
                                    }
                                    try {
                                        return cm.invoke(real, ca);
                                    } catch (InvocationTargetException e) {
                                        throw e.getCause();
                                    }
                                });
                    }
                    try {
                        return method.invoke(rawPrimary, args);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });

        ResilientRoutingDataSource ds = new ResilientRoutingDataSource(countingPrimary, fallback, RETRY_MS, BACKOFF_MS, GRACE_MS, 5_000);
        for (int i = 0; i < 5; i++) {
            try (Connection c = ds.getConnection()) {
                assertNotNull(c);
            }
        }
        assertEquals(1, isValidCalls.get(), "isValid(5) should be throttled within the 5-second window");

        // Wrapper delegation to underlying JdbcDataSource
        ResilientRoutingDataSource direct = new ResilientRoutingDataSource(rawPrimary, fallback);
        assertTrue(direct.isWrapperFor(JdbcDataSource.class));
        assertSame(rawPrimary, direct.unwrap(JdbcDataSource.class));
    }

    @Test
    @DisplayName("RRDS-004: sanitizes CRLF and JDBC credentials in lastRecoveryError")
    void sanitizesRecoveryErrorMessages() {
        String raw = "Failed connecting to postgres://admin:superSecretPass@db.neon.tech:5432/app?password=leak123\r\nFORGED LINE";
        String sanitized = ResilientRoutingDataSource.sanitizeError(raw);
        assertFalse(sanitized.contains("superSecretPass"));
        assertFalse(sanitized.contains("leak123"));
        assertFalse(sanitized.contains("\n"));
        assertFalse(sanitized.contains("\r"));
        assertTrue(sanitized.contains("[REDACTED]"));
    }

    // ------------------------------------------------------------ helpers

    private static final class RecordingHandler implements ResilientRoutingDataSource.RecoveryHandler {
        final AtomicInteger syncs = new AtomicInteger();
        final AtomicInteger afterRecovery = new AtomicInteger();

        @Override
        public SyncResult sync(Connection fallbackConnection, Connection primaryConnection) {
            syncs.incrementAndGet();
            return SyncResult.none();
        }

        @Override
        public void afterRecovery(SyncResult lastResult) {
            afterRecovery.incrementAndGet();
        }
    }

    private static JdbcDataSource h2(String name) {
        JdbcDataSource ds = new JdbcDataSource();
        ds.setURL("jdbc:h2:mem:" + name + ";DB_CLOSE_DELAY=-1");
        ds.setUser("sa");
        ds.setPassword("");
        return ds;
    }

    /** Wraps a data source so getConnection fails on demand, like Neon with an exhausted quota. */
    private static DataSource switchable(DataSource delegate, AtomicBoolean down) {
        return (DataSource) Proxy.newProxyInstance(DataSource.class.getClassLoader(), new Class<?>[]{DataSource.class},
                (proxy, method, args) -> {
                    if (down.get() && method.getName().equals("getConnection")) {
                        throw new SQLException("compute quota exceeded");
                    }
                    try {
                        return method.invoke(delegate, args);
                    } catch (InvocationTargetException e) {
                        throw e.getCause();
                    }
                });
    }

    private static String url(Connection c) throws SQLException {
        return c.getMetaData().getURL();
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private static boolean waitFor(BooleanSupplier condition) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5_000;
        while (System.currentTimeMillis() < deadline) {
            if (condition.getAsBoolean()) {
                return true;
            }
            Thread.sleep(10);
        }
        return false;
    }
}
