package com.example.expensetracker.infrastructure.security.ratelimit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.infrastructure.security.ratelimit.RateLimiterService.RateLimitDecision;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * Unit tests for {@link SlidingWindowRingBucket} covering exact boundary eviction,
 * buffer wraparound/growth, dynamic shrinking limits, and thread safety.
 */
class SlidingWindowRingBucketTest {

    private static final class MutableClock extends Clock {
        private Instant current;

        MutableClock(Instant initial) {
            this.current = initial;
        }

        void advance(Duration duration) {
            current = current.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return current;
        }
    }

    @Test
    void rejectsInvalidCapacityAndWindow() {
        assertThrows(IllegalArgumentException.class, () -> new SlidingWindowRingBucket(0, Duration.ofSeconds(1)));
        assertThrows(IllegalArgumentException.class, () -> new SlidingWindowRingBucket(-2, Duration.ofSeconds(1)));
        assertThrows(IllegalArgumentException.class, () -> new SlidingWindowRingBucket(2, null));
        assertThrows(IllegalArgumentException.class, () -> new SlidingWindowRingBucket(2, Duration.ZERO));
        assertThrows(IllegalArgumentException.class, () -> new SlidingWindowRingBucket(2, Duration.ofSeconds(-1)));
    }

    @Test
    void enforcesExactLimitAndEvictsAtWindowBoundary() {
        MutableClock clock = new MutableClock(Instant.parse("2026-01-01T00:00:00Z"));
        SlidingWindowRingBucket bucket = new SlidingWindowRingBucket(2, Duration.ofSeconds(10), clock);

        assertEquals(0L, bucket.getSecondsUntilReset());
        assertTrue(bucket.isExpired());
        assertTrue(bucket.tryAcquire());
        assertEquals(1, bucket.getRemainingAttempts());
        clock.advance(Duration.ofSeconds(4));
        assertTrue(bucket.tryAcquire());
        assertEquals(0, bucket.getRemainingAttempts());

        RateLimitDecision blocked = bucket.acquire(2, Duration.ofSeconds(10));
        assertFalse(blocked.allowed());
        assertEquals(0, blocked.remaining());
        assertEquals(6L, blocked.retryAfterSeconds());
        assertEquals(6L, bucket.getSecondsUntilReset());

        clock.advance(Duration.ofMillis(5999));
        assertFalse(bucket.tryAcquire());
        clock.advance(Duration.ofMillis(1));
        assertTrue(bucket.tryAcquire());
        assertEquals(0, bucket.getRemainingAttempts());
    }

    @Test
    void handlesWraparoundBufferGrowthAndShrinkingMaxRequests() {
        MutableClock clock = new MutableClock(Instant.parse("2026-01-01T00:00:00Z"));
        SlidingWindowRingBucket bucket = new SlidingWindowRingBucket(12, Duration.ofSeconds(60), clock);

        for (int i = 0; i < 6; i++) {
            assertTrue(bucket.acquire(12, Duration.ofSeconds(60)).allowed());
        }
        clock.advance(Duration.ofSeconds(61));
        assertTrue(bucket.isExpiredNonBlocking());

        // Advance head before forcing grow() across ring boundary.
        for (int i = 0; i < 5; i++) {
            assertTrue(bucket.acquire(12, Duration.ofSeconds(60)).allowed());
        }
        clock.advance(Duration.ofSeconds(30));
        for (int i = 0; i < 10; i++) {
            assertTrue(bucket.acquire(20, Duration.ofSeconds(60)).allowed());
        }
        assertEquals(5, bucket.getRemainingAttempts(20, Duration.ofSeconds(60)));

        // Shrinking maxRequests below current size (15 > 4) must compute valid retry-after.
        RateLimitDecision shrunk = bucket.acquire(4, Duration.ofSeconds(60));
        assertFalse(shrunk.allowed());
        assertTrue(shrunk.retryAfterSeconds() >= 1L);
    }

    @Test
    void concurrentAcquiresNeverExceedCapacity() throws InterruptedException {
        MutableClock clock = new MutableClock(Instant.parse("2026-01-01T00:00:00Z"));
        SlidingWindowRingBucket bucket = new SlidingWindowRingBucket(10, Duration.ofMinutes(1), clock);
        int threads = 24;
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger allowed = new AtomicInteger();

        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            for (int i = 0; i < threads; i++) {
                pool.submit(() -> {
                    ready.countDown();
                    try {
                        go.await();
                        if (bucket.tryAcquire()) {
                            allowed.incrementAndGet();
                        }
                    } catch (InterruptedException _) {
                        Thread.currentThread().interrupt();
                    } finally {
                        done.countDown();
                    }
                });
            }
            ready.await();
            go.countDown();
            done.await();
        }
        assertEquals(10, allowed.get());
        assertEquals(0, bucket.getRemainingAttempts());
    }
}
