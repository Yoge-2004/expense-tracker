package com.example.expensetracker.infrastructure.security.ratelimit;

import com.example.expensetracker.infrastructure.security.ratelimit.RateLimiterService.RateLimitDecision;
import java.time.Clock;
import java.time.Duration;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Thread-safe sliding-window timestamp ring buffer backed by a primitive {@code long[]} array
 * and guarded by a {@link ReentrantLock} for {@code O(1)} size checks, zero autoboxing, and
 * dynamic per-call {@code (maxRequests, window)} evaluation (SRP).
 */
public class SlidingWindowRingBucket {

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

    SlidingWindowRingBucket(int capacity, Duration window, Clock clock) {
        validatePolicy(capacity, window);
        this.defaultCapacity = capacity;
        this.defaultWindow = window;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.lastWindowMillis = window.toMillis();
        int initialLen = Math.min(Math.max(capacity, MIN_BUFFER_CAPACITY), MAX_INITIAL_BUFFER_CAPACITY);
        this.timestamps = new long[initialLen];
    }

    SlidingWindowRingBucket(int capacity, Duration window) {
        this(capacity, window, Clock.systemUTC());
    }

    static void validatePolicy(int maxRequests, Duration window) {
        if (maxRequests <= 0) {
            throw new IllegalArgumentException("Rate limit capacity must be strictly greater than zero");
        }
        validateWindow(window);
    }

    static void validateWindow(Duration window) {
        if (window == null || window.isNegative() || window.isZero()) {
            throw new IllegalArgumentException("Rate limit window must be positive");
        }
    }

    /** Atomically evaluates and records an attempt under the given policy limits. */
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

    /** Attempts to acquire using this bucket's default capacity and window. */
    public boolean tryAcquire() {
        return acquire(defaultCapacity, defaultWindow).allowed();
    }

    /** Returns remaining permitted attempts under the given capacity and window. */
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

    /** Returns remaining permitted attempts using this bucket's default capacity and window. */
    public int getRemainingAttempts() {
        return getRemainingAttempts(defaultCapacity, defaultWindow);
    }

    /** Returns seconds until the oldest timestamp in {@code window} expires. */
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

    /** Returns seconds until reset using this bucket's default window. */
    public long getSecondsUntilReset() {
        return getSecondsUntilReset(defaultWindow);
    }

    /** Returns whether all recorded timestamps in this bucket have expired. */
    public boolean isExpired() {
        lock.lock();
        try {
            evictExpired(clock.millis(), lastWindowMillis);
            return size == 0;
        } finally {
            lock.unlock();
        }
    }

    /** Non-blocking expiration check used inside ConcurrentHashMap.computeIfPresent. */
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
