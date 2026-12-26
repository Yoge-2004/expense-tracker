package com.example.expensetracker.infrastructure.security.bruteforce;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * Storage SPI for per-account failed login tracking.
 *
 * <p>Allows multi-node deployments to plug in a shared backing store (such as Redis, Valkey, or
 * JDBC) as a Spring bean without modifying {@link LoginAttemptGuard}. When no custom bean is
 * registered, {@link InMemoryLoginAttemptStore} is used by default.
 *
 * @author Yogeshwaran
 */
public interface LoginAttemptStore {

    /**
     * Immutable snapshot of failed sign-in state for a normalized account key.
     *
     * @param failures    cumulative failures recorded in the current window
     * @param windowStart instant when the current failure window started
     * @param lockedUntil instant when an active lockout expires, or {@code null} if not locked
     */
    record AttemptState(int failures, Instant windowStart, Instant lockedUntil) {

        /**
         * Returns whether this state represents an active lockout at {@code now}.
         *
         * @param now current instant
         * @return {@code true} if locked and {@code lockedUntil} is strictly after {@code now}
         */
        public boolean isLockedAt(Instant now) {
            return lockedUntil != null && lockedUntil.isAfter(now);
        }

        /**
         * Returns whether this state has expired at {@code now} and can be discarded.
         *
         * @param now    current instant
         * @param window failure accumulation window for unlocked entries
         * @return {@code true} if an active lockout or failure window has elapsed
         */
        public boolean isExpiredAt(Instant now, Duration window) {
            if (lockedUntil != null) {
                return !lockedUntil.isAfter(now);
            }
            return !windowStart.plus(window).isAfter(now);
        }
    }

    /**
     * Returns the lockout expiry instant if {@code key} is currently locked at {@code now}.
     *
     * @param key    normalized account key
     * @param now    current instant
     * @param window failure accumulation window used to purge expired unlocked entries
     * @return active lockout expiry instant, or empty if attempts are allowed
     */
    Optional<Instant> findLockedUntil(String key, Instant now, Duration window);

    /**
     * Records a failed login attempt for {@code key} and returns the updated state.
     *
     * @param key             normalized account key
     * @param now             current instant
     * @param maxFailures     failure threshold at which lockout begins
     * @param window          failure accumulation window
     * @param lockoutDuration cooldown duration enforced once {@code maxFailures} is reached
     * @return updated attempt state after recording this failure
     */
    AttemptState recordFailure(String key, Instant now, int maxFailures, Duration window, Duration lockoutDuration);

    /**
     * Clears any tracked failure or lockout state for {@code key}.
     *
     * @param key normalized account key
     */
    void clear(String key);
}
