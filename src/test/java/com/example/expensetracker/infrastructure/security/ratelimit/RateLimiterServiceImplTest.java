package com.example.expensetracker.infrastructure.security.ratelimit;


import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.jupiter.api.Assertions.*;

class RateLimiterServiceImplTest {

    private static final class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-10-23T10:00:00Z");

        void advance(Duration d) {
            now = now.plus(d);
        }

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    private MutableClock clock;
    private RateLimiterServiceImpl rateLimiterService;

    @BeforeEach
    void setUp() {
        clock = new MutableClock();
        rateLimiterService = new RateLimiterServiceImpl(clock);
        rateLimiterService.setEnabled(true);
        rateLimiterService.clearAll();
    }

    @Test
    @DisplayName("tryAcquire permits requests up to maxRequests and blocks subsequent attempts")
    void tryAcquire_enforcesLimit() {
        String key = "test:client-1";
        Duration window = Duration.ofSeconds(60);
        int limit = 3;

        assertTrue(rateLimiterService.tryAcquire(key, limit, window));
        assertEquals(2, rateLimiterService.getRemainingAttempts(key, limit, window));

        assertTrue(rateLimiterService.tryAcquire(key, limit, window));
        assertEquals(1, rateLimiterService.getRemainingAttempts(key, limit, window));

        assertTrue(rateLimiterService.tryAcquire(key, limit, window));
        assertEquals(0, rateLimiterService.getRemainingAttempts(key, limit, window));

        // 4th request must be rejected
        assertFalse(rateLimiterService.tryAcquire(key, limit, window));
        assertEquals(60L, rateLimiterService.getSecondsUntilReset(key, window));
    }

    @Test
    @DisplayName("atomic acquire returns consistent allowed, remaining, and retryAfter in one pass")
    void acquire_returnsAtomicDecision() {
        String key = "test:atomic";
        Duration window = Duration.ofSeconds(30);

        RateLimiterService.RateLimitDecision first = rateLimiterService.acquire(key, 2, window);
        assertTrue(first.allowed());
        assertEquals(1, first.remaining());
        assertEquals(0L, first.retryAfterSeconds());

        clock.advance(Duration.ofSeconds(5));
        RateLimiterService.RateLimitDecision second = rateLimiterService.acquire(key, 2, window);
        assertTrue(second.allowed());
        assertEquals(0, second.remaining());
        assertEquals(0L, second.retryAfterSeconds());

        RateLimiterService.RateLimitDecision rejected = rateLimiterService.acquire(key, 2, window);
        assertFalse(rejected.allowed());
        assertEquals(0, rejected.remaining());
        assertEquals(25L, rejected.retryAfterSeconds());
    }

    @Test
    @DisplayName("dynamic capacity and window updates on an existing key are honored immediately")
    void acquire_honorsDynamicCapacityAndWindowUpdates() {
        String key = "test:dynamic";

        // Start with limit 2 / 60s
        assertTrue(rateLimiterService.acquire(key, 2, Duration.ofSeconds(60)).allowed());
        assertTrue(rateLimiterService.acquire(key, 2, Duration.ofSeconds(60)).allowed());
        assertFalse(rateLimiterService.acquire(key, 2, Duration.ofSeconds(60)).allowed());

        // Raising limit to 4 on the same key must permit 2 more requests immediately
        RateLimiterService.RateLimitDecision expanded = rateLimiterService.acquire(key, 4, Duration.ofSeconds(60));
        assertTrue(expanded.allowed());
        assertEquals(1, expanded.remaining());

        // Advancing 11s and checking with a shorter 10s window evicts old entries dynamically
        clock.advance(Duration.ofSeconds(11));
        assertEquals(4, rateLimiterService.getRemainingAttempts(key, 4, Duration.ofSeconds(10)));
    }

    @Test
    @DisplayName("null and blank keys are handled safely without NullPointerException")
    void nullAndBlankKeys_doNotThrow() {
        Duration window = Duration.ofSeconds(30);

        assertTrue(rateLimiterService.tryAcquire(null, 5, window));
        assertTrue(rateLimiterService.tryAcquire("   ", 5, window));
        assertEquals(5, rateLimiterService.getRemainingAttempts(null, 5, window));
        assertEquals(0L, rateLimiterService.getSecondsUntilReset(null, window));
        assertDoesNotThrow(() -> rateLimiterService.reset(null));
    }

    @Test
    @DisplayName("tryAcquire always allows requests when rate limiter is disabled")
    void tryAcquire_whenDisabled_alwaysAllows() {
        rateLimiterService.setEnabled(false);
        String key = "test:client-disabled";
        Duration window = Duration.ofSeconds(60);

        for (int i = 0; i < 20; i++) {
            assertTrue(rateLimiterService.tryAcquire(key, 2, window));
        }
    }

    @Test
    @DisplayName("reset clears rate limit for the specified key")
    void reset_clearsKey() {
        String key = "test:client-reset";
        Duration window = Duration.ofSeconds(60);

        rateLimiterService.tryAcquire(key, 1, window);
        assertFalse(rateLimiterService.tryAcquire(key, 1, window));

        rateLimiterService.reset(key);

        assertTrue(rateLimiterService.tryAcquire(key, 1, window));
    }

    @Test
    @DisplayName("cleanupExpiredBuckets deterministically purges expired buckets without Thread.sleep")
    void cleanupExpiredBuckets_purgesExpired() {
        String key = "test:expiring";
        Duration window = Duration.ofSeconds(10);

        assertTrue(rateLimiterService.tryAcquire(key, 1, window));
        assertEquals(1, rateLimiterService.trackedKeys());

        clock.advance(Duration.ofSeconds(11));
        rateLimiterService.cleanupExpiredBuckets();

        assertEquals(0, rateLimiterService.trackedKeys());
        assertTrue(rateLimiterService.tryAcquire(key, 1, window));
    }

    @Test
    @DisplayName("concurrent burst strictly permits exactly maxRequests without races")
    void concurrentBurst_enforcesExactLimit() throws Exception {
        String key = "test:concurrent";
        int limit = 10;
        int threads = 32;
        ExecutorService executor = Executors.newFixedThreadPool(threads);
        CountDownLatch startGate = new CountDownLatch(1);
        CountDownLatch doneGate = new CountDownLatch(threads);
        AtomicInteger allowedCount = new AtomicInteger();

        for (int i = 0; i < threads; i++) {
            executor.submit(() -> {
                try {
                    startGate.await();
                    if (rateLimiterService.acquire(key, limit, Duration.ofSeconds(60)).allowed()) {
                        allowedCount.incrementAndGet();
                    }
                } catch (InterruptedException _) {
                    Thread.currentThread().interrupt();
                } finally {
                    doneGate.countDown();
                }
            });
        }

        startGate.countDown();
        assertTrue(doneGate.await(5, TimeUnit.SECONDS));
        executor.shutdown();

        assertEquals(limit, allowedCount.get());
    }

    @Test
    @DisplayName("RateLimiterProperties rejects non-positive limits and durations")
    void propertiesRecord_rejectsInvalidValues() {
        assertThrows(IllegalArgumentException.class,
                () -> new RateLimiterProperties(true, 0, Duration.ofHours(1)));
        assertThrows(IllegalArgumentException.class,
                () -> new RateLimiterProperties(true, 100, Duration.ZERO));
        assertThrows(IllegalArgumentException.class,
                () -> new RateLimiterProperties(true, 100, Duration.ofSeconds(-5)));
    }
}
