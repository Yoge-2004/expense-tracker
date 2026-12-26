package com.example.expensetracker.infrastructure.security.ratelimit;

import java.time.Duration;

/**
 * Service interface for sliding window request rate limiting.
 *
 * @author Yogeshwaran
 */
public interface RateLimiterService {

    /**
     * Immutable outcome of a single atomic rate-limit check-and-acquire operation.
     *
     * @param allowed           {@code true} if the request was permitted
     * @param remaining         remaining permitted requests in the current window (0 when rejected)
     * @param retryAfterSeconds seconds until a slot frees up (0 when permitted, {@code >= 1} when rejected)
     */
    record RateLimitDecision(boolean allowed, int remaining, long retryAfterSeconds) {
    }

    /**
     * Checks if rate limiting is globally active.
     *
     * @return {@code true} if rate limiting is enabled
     */
    boolean isEnabled();

    /**
     * Sets whether rate limiting is enabled.
     *
     * @param enabled new enabled state
     */
    void setEnabled(boolean enabled);

    /**
     * Atomically evaluates and records a request against the sliding window, returning both the
     * permission decision and consistent remaining / retry-after metadata in one call.
     *
     * @param key         unique rate-limit key
     * @param maxRequests maximum calls allowed within the sliding window
     * @param window      duration of the sliding window
     * @return atomic rate-limit decision
     */
    default RateLimitDecision acquire(String key, int maxRequests, Duration window) {
        if (!isEnabled()) {
            return new RateLimitDecision(true, Math.max(0, maxRequests), 0L);
        }
        boolean allowed = tryAcquire(key, maxRequests, window);
        if (allowed) {
            int remaining = Math.max(0, getRemainingAttempts(key, maxRequests, window));
            return new RateLimitDecision(true, remaining, 0L);
        }
        long retryAfter = Math.max(1L, getSecondsUntilReset(key, window));
        return new RateLimitDecision(false, 0, retryAfter);
    }

    /**
     * Attempts to acquire permission for an execution under the specified key.
     *
     * @param key         unique rate-limit key
     * @param maxRequests maximum calls allowed within sliding window
     * @param window      duration of the sliding window
     * @return {@code true} if permitted, {@code false} if rate limit exceeded
     */
    boolean tryAcquire(String key, int maxRequests, Duration window);

    /**
     * Gets the remaining calls allowed for the given key in the current window.
     *
     * @param key         unique rate-limit key
     * @param maxRequests maximum calls allowed within sliding window
     * @param window      duration of the sliding window
     * @return remaining permitted calls
     */
    int getRemainingAttempts(String key, int maxRequests, Duration window);

    /**
     * Calculates the seconds remaining until at least one slot in the sliding window frees up.
     *
     * @param key    unique rate-limit key
     * @param window duration of the sliding window
     * @return seconds until reset, or {@code 0} if no active timestamps exist
     */
    long getSecondsUntilReset(String key, Duration window);

    /**
     * Resets rate limit counters for a specific key.
     *
     * @param key unique rate-limit key
     */
    void reset(String key);

    /**
     * Clears all active rate limit buckets.
     */
    void clearAll();

    /**
     * Periodic cleanup of expired rate limit buckets.
     */
    void cleanupExpiredBuckets();
}
