package com.example.expensetracker.infrastructure.security.ratelimit;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.locks.ReentrantLock;

/**
 * High-performance, thread-safe in-memory sliding window rate limiter implementation
 * backed by a bounded, auto-expiring Caffeine cache and primitive {@code long[]} ring-buffer
 * buckets guarded by {@link ReentrantLock}.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class RateLimiterServiceImpl implements RateLimiterService {

    /**
     * Default upper bound on tracked keys so caller-controlled identifiers cannot exhaust heap memory.
     */
    public static final int MAX_TRACKED_KEYS = 50_000;

    private volatile boolean enabled;
    private final Clock clock;
    private final Cache<String, SlidingWindowBucket> buckets;

    /**
     * Primary Spring constructor resolving optional {@link RateLimiterProperties} and {@link Clock}.
     *
     * @param propertiesProvider optional configuration properties bean
     * @param clockProvider      optional clock bean (defaults to {@link Clock#systemUTC()})
     */
    @Autowired
    public RateLimiterServiceImpl(
            ObjectProvider<RateLimiterProperties> propertiesProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                propertiesProvider != null
                        ? propertiesProvider.getIfAvailable(RateLimiterProperties::defaults)
                        : RateLimiterProperties.defaults(),
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    /**
     * Creates a rate limiter with explicit properties and clock.
     *
     * @param properties rate-limiter configuration properties (defaults used when {@code null})
     * @param clock      time source (UTC system clock used when {@code null})
     */
    public RateLimiterServiceImpl(RateLimiterProperties properties, Clock clock) {
        RateLimiterProperties resolved = properties != null ? properties : RateLimiterProperties.defaults();
        this.enabled = resolved.enabled();
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.buckets = Caffeine.newBuilder()
                .maximumSize(resolved.maxTrackedKeys())
                .expireAfterAccess(resolved.idleExpireAfter())
                .ticker(() -> {
                    Instant now = this.clock.instant();
                    return now.getEpochSecond() * 1_000_000_000L + now.getNano();
                })
                .executor(Runnable::run)
                .build();
    }

    /**
     * Creates a rate limiter with default properties and a custom clock.
     *
     * @param clock time source (UTC system clock used when {@code null})
     */
    public RateLimiterServiceImpl(Clock clock) {
        this(RateLimiterProperties.defaults(), clock);
    }

    /**
     * Creates a rate limiter with default properties and the UTC system clock.
     */
    public RateLimiterServiceImpl() {
        this(Clock.systemUTC());
    }

    @Override
    public boolean isEnabled() {
        return enabled;
    }

    @Override
    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    @Override
    public RateLimitDecision acquire(String key, int maxRequests, Duration window) {
        validatePolicy(maxRequests, window);
        if (!enabled || key == null || key.isBlank()) {
            return new RateLimitDecision(true, maxRequests, 0L);
        }
        SlidingWindowBucket bucket = buckets.get(
                key, _ -> new SlidingWindowBucket(maxRequests, window, clock));
        if (bucket == null) {
            return new RateLimitDecision(true, maxRequests, 0L);
        }
        return bucket.acquire(maxRequests, window);
    }

    @Override
    public boolean tryAcquire(String key, int maxRequests, Duration window) {
        return acquire(key, maxRequests, window).allowed();
    }

    /**
     * Returns how many keys are currently tracked after synchronous Caffeine maintenance
     * (package-private for tests).
     *
     * @return estimated tracked key count
     */
    public int trackedKeys() {
        buckets.cleanUp();
        return (int) buckets.estimatedSize();
    }

    @Override
    public int getRemainingAttempts(String key, int maxRequests, Duration window) {
        validatePolicy(maxRequests, window);
        if (!enabled || key == null || key.isBlank()) {
            return maxRequests;
        }
        SlidingWindowBucket bucket = buckets.getIfPresent(key);
        if (bucket == null) {
            return maxRequests;
        }
        return bucket.getRemainingAttempts(maxRequests, window);
    }

    @Override
    public long getSecondsUntilReset(String key, Duration window) {
        validateWindow(window);
        if (key == null || key.isBlank()) {
            return 0L;
        }
        SlidingWindowBucket bucket = buckets.getIfPresent(key);
        if (bucket == null) {
            return 0L;
        }
        return bucket.getSecondsUntilReset(window);
    }

    @Override
    public void reset(String key) {
        if (key != null && !key.isBlank()) {
            buckets.invalidate(key);
        }
    }

    @Override
    public void clearAll() {
        buckets.invalidateAll();
    }

    @Override
    @Scheduled(fixedRate = 300000)
    public void cleanupExpiredBuckets() {
        long before = buckets.estimatedSize();
        for (String key : buckets.asMap().keySet()) {
            buckets.asMap().computeIfPresent(key, (_, bucket) ->
                    bucket.isExpiredNonBlocking() ? null : bucket);
        }
        buckets.cleanUp();
        long after = buckets.estimatedSize();
        if (before != after) {
            log.debug("RateLimiter cleanupExpiredBuckets: purged {} empty/stale buckets (retained {})",
                    before - after, after);
        }
    }

    private static void validatePolicy(int maxRequests, Duration window) {
        if (maxRequests <= 0) {
            throw new IllegalArgumentException("Rate limit capacity must be strictly greater than zero");
        }
        validateWindow(window);
    }

    private static void validateWindow(Duration window) {
        if (window == null || window.isNegative() || window.isZero()) {
            throw new IllegalArgumentException("Rate limit window must be positive");
        }
    }

    /**
     * Thread-safe sliding-window timestamp ring buffer backed by a primitive {@code long[]} array
     * and guarded by a {@link ReentrantLock} for {@code O(1)} size checks, zero autoboxing, and
     * dynamic per-call {@code (maxRequests, window)} evaluation.
     */
    public static class SlidingWindowBucket {

        private static final int MIN_BUFFER_CAPACITY = 8;
        private static final int MAX_INITIAL_BUFFER_CAPACITY = 1024;

        private final int defaultCapacity;
        private final Duration defaultWindow;
        private final Clock clock;
        private final ReentrantLock lock = new ReentrantLock();

        private long[] timestamps;
        private int head;
        private int size;
        private long lastWindowMillis;

        /**
         * Creates a sliding-window bucket with a default capacity, window, and clock.
         *
         * @param capacity default maximum requests per window
         * @param window   default sliding window duration
         * @param clock    time source (defaults to {@link Clock#systemUTC()})
         */
        public SlidingWindowBucket(int capacity, Duration window, Clock clock) {
            validatePolicy(capacity, window);
            this.defaultCapacity = capacity;
            this.defaultWindow = window;
            this.clock = clock != null ? clock : Clock.systemUTC();
            this.lastWindowMillis = window.toMillis();
            int initialLen = Math.min(Math.max(capacity, MIN_BUFFER_CAPACITY), MAX_INITIAL_BUFFER_CAPACITY);
            this.timestamps = new long[initialLen];
        }

        /**
         * Creates a sliding-window bucket using the UTC system clock.
         *
         * @param capacity default maximum requests per window
         * @param window   default sliding window duration
         */
        public SlidingWindowBucket(int capacity, Duration window) {
            this(capacity, window, Clock.systemUTC());
        }

        /**
         * Atomically evaluates and records an attempt under the given policy limits.
         *
         * @param maxRequests maximum permitted requests within {@code window}
         * @param window      sliding window duration
         * @return atomic decision with consistent remaining and retry-after values
         */
        public RateLimitDecision acquire(int maxRequests, Duration window) {
            validatePolicy(maxRequests, window);
            long windowMillis = window.toMillis();
            lock.lock();
            try {
                this.lastWindowMillis = windowMillis;
                long now = clock.millis();
                evictExpired(now, windowMillis);

                if (size < maxRequests) {
                    append(now);
                    return new RateLimitDecision(true, maxRequests - size, 0L);
                }

                // When maxRequests shrinks below current size, wait until enough oldest entries expire
                // for size to drop below maxRequests.
                int releaseOffset = size - maxRequests;
                long releaseTimestamp = timestamps[(head + releaseOffset) % timestamps.length];
                long resetTime = releaseTimestamp + windowMillis;
                long retryAfter = Math.max(1L, (resetTime - now + 999L) / 1000L);
                return new RateLimitDecision(false, 0, retryAfter);
            } finally {
                lock.unlock();
            }
        }

        /**
         * Attempts to acquire using this bucket's default capacity and window.
         *
         * @return {@code true} if permitted
         */
        public boolean tryAcquire() {
            return acquire(defaultCapacity, defaultWindow).allowed();
        }

        /**
         * Returns remaining permitted attempts under the given capacity and window.
         *
         * @param maxRequests maximum permitted requests
         * @param window      sliding window duration
         * @return remaining attempts ({@code >= 0})
         */
        public int getRemainingAttempts(int maxRequests, Duration window) {
            validatePolicy(maxRequests, window);
            long windowMillis = window.toMillis();
            lock.lock();
            try {
                this.lastWindowMillis = windowMillis;
                evictExpired(clock.millis(), windowMillis);
                return Math.max(0, maxRequests - size);
            } finally {
                lock.unlock();
            }
        }

        /**
         * Returns remaining permitted attempts using this bucket's default capacity and window.
         *
         * @return remaining attempts ({@code >= 0})
         */
        public int getRemainingAttempts() {
            return getRemainingAttempts(defaultCapacity, defaultWindow);
        }

        /**
         * Returns seconds until the oldest timestamp in {@code window} expires.
         *
         * @param window sliding window duration
         * @return seconds until reset, or {@code 0} when empty
         */
        public long getSecondsUntilReset(Duration window) {
            validateWindow(window);
            long windowMillis = window.toMillis();
            lock.lock();
            try {
                this.lastWindowMillis = windowMillis;
                long now = clock.millis();
                evictExpired(now, windowMillis);
                if (size == 0) {
                    return 0L;
                }
                long resetTime = timestamps[head] + windowMillis;
                return Math.max(1L, (resetTime - now + 999L) / 1000L);
            } finally {
                lock.unlock();
            }
        }

        /**
         * Returns seconds until reset using this bucket's default window.
         *
         * @return seconds until reset, or {@code 0} when empty
         */
        public long getSecondsUntilReset() {
            return getSecondsUntilReset(defaultWindow);
        }

        /**
         * Returns whether all recorded timestamps in this bucket have expired.
         *
         * @return {@code true} if empty after eviction
         */
        public boolean isExpired() {
            lock.lock();
            try {
                evictExpired(clock.millis(), lastWindowMillis);
                return size == 0;
            } finally {
                lock.unlock();
            }
        }

        /**
         * Non-blocking expiration check used inside {@code ConcurrentHashMap.computeIfPresent}
         * so cleanup never blocks on an active bucket or creates nested lock inversions.
         */
        boolean isExpiredNonBlocking() {
            if (!lock.tryLock()) {
                return false;
            }
            try {
                evictExpired(clock.millis(), lastWindowMillis);
                return size == 0;
            } finally {
                lock.unlock();
            }
        }

        private void evictExpired(long now, long windowMillis) {
            long windowStart = now - windowMillis;
            while (size > 0 && timestamps[head] <= windowStart) {
                head = (head + 1) % timestamps.length;
                size--;
            }
            if (size == 0) {
                head = 0;
            }
        }

        private void append(long timestamp) {
            if (size == timestamps.length) {
                grow();
            }
            int tail = (head + size) % timestamps.length;
            timestamps[tail] = timestamp;
            size++;
        }

        private void grow() {
            int oldLen = timestamps.length;
            int newLen = oldLen < (Integer.MAX_VALUE / 2) ? oldLen * 2 : Integer.MAX_VALUE;
            long[] grown = new long[newLen];
            int firstPart = Math.min(size, oldLen - head);
            System.arraycopy(timestamps, head, grown, 0, firstPart);
            int remaining = size - firstPart;
            if (remaining > 0) {
                System.arraycopy(timestamps, 0, grown, firstPart, remaining);
            }
            timestamps = grown;
            head = 0;
        }
    }
}
