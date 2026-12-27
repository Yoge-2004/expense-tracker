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

/**
 * High-performance, thread-safe in-memory sliding window rate limiter implementation
 * backed by a bounded, auto-expiring Caffeine cache and {@link SlidingWindowRingBucket}
 * ring-buffer buckets.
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

    /** Creates a rate limiter with default properties and a custom clock. */
    public RateLimiterServiceImpl(Clock clock) {
        this(RateLimiterProperties.defaults(), clock);
    }

    /** Creates a rate limiter with default properties and the UTC system clock. */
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
        SlidingWindowRingBucket.validatePolicy(maxRequests, window);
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
     * Returns how many keys are currently tracked after synchronous Caffeine maintenance.
     */
    public int trackedKeys() {
        buckets.cleanUp();
        return (int) buckets.estimatedSize();
    }

    @Override
    public int getRemainingAttempts(String key, int maxRequests, Duration window) {
        SlidingWindowRingBucket.validatePolicy(maxRequests, window);
        if (!enabled || key == null || key.isBlank()) {
            return maxRequests;
        }
        SlidingWindowBucket bucket = buckets.getIfPresent(key);
        return bucket == null ? maxRequests : bucket.getRemainingAttempts(maxRequests, window);
    }

    @Override
    public long getSecondsUntilReset(String key, Duration window) {
        SlidingWindowRingBucket.validateWindow(window);
        if (key == null || key.isBlank()) {
            return 0L;
        }
        SlidingWindowBucket bucket = buckets.getIfPresent(key);
        return bucket == null ? 0L : bucket.getSecondsUntilReset(window);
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

    /**
     * Public nested sliding-window bucket type preserved for binary compatibility;
     * implementation lives in {@link SlidingWindowRingBucket}.
     */
    public static class SlidingWindowBucket extends SlidingWindowRingBucket {

        public SlidingWindowBucket(int capacity, Duration window, Clock clock) {
            super(capacity, window, clock);
        }

        public SlidingWindowBucket(int capacity, Duration window) {
            super(capacity, window);
        }
    }
}
