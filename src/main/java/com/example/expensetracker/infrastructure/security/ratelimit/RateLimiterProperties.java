package com.example.expensetracker.infrastructure.security.ratelimit;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import java.time.Duration;

/**
 * Configuration properties for the in-memory sliding-window rate limiter.
 *
 * <p>Externalizes global enablement, maximum tracked key capacity, and idle cache expiration
 * under {@code app.security.rate-limit.*}.
 *
 * @param enabled         whether rate limiting is active
 * @param maxTrackedKeys  upper bound on distinct keys held in memory
 * @param idleExpireAfter duration after last access before an idle bucket is evicted
 * @author Yogeshwaran
 */
@ConfigurationProperties(prefix = "app.security.rate-limit")
public record RateLimiterProperties(
        @DefaultValue("true") boolean enabled,
        @DefaultValue("50000") int maxTrackedKeys,
        @DefaultValue("1h") Duration idleExpireAfter
) {

    private static final Duration DEFAULT_IDLE_EXPIRE_AFTER = Duration.ofHours(1);

    public RateLimiterProperties {
        if (maxTrackedKeys <= 0) {
            throw new IllegalArgumentException("app.security.rate-limit.max-tracked-keys must be > 0");
        }
        if (idleExpireAfter == null || idleExpireAfter.isNegative() || idleExpireAfter.isZero()) {
            throw new IllegalArgumentException("app.security.rate-limit.idle-expire-after must be > 0");
        }
    }

    /**
     * Returns the default rate-limiter properties.
     *
     * @return immutable default properties instance
     */
    public static RateLimiterProperties defaults() {
        return new RateLimiterProperties(true, RateLimiterServiceImpl.MAX_TRACKED_KEYS, DEFAULT_IDLE_EXPIRE_AFTER);
    }
}
