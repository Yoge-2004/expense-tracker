package com.example.expensetracker.infrastructure.security.bruteforce;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import java.time.Duration;

/**
 * Configuration properties for per-account login brute-force protection.
 *
 * <p>Externalizes failure thresholds, rolling attempt windows, lockout cooldown duration,
 * in-memory capacity bounds, and expired-entry sweep cadence under
 * {@code app.security.login-guard.*}.
 *
 * @param maxFailures     number of failed attempts within {@code window} before locking an account
 * @param window          rolling time window during which failed attempts accumulate
 * @param lockoutDuration cooldown duration enforced once {@code maxFailures} is reached
 * @param maxTracked      maximum number of distinct account keys held in memory
 * @param sweepInterval   minimum interval between full expired-entry sweeps when capacity is reached
 * @author Yogeshwaran
 */
@ConfigurationProperties(prefix = "app.security.login-guard")
public record LoginAttemptGuardProperties(
        @DefaultValue("8") int maxFailures,
        @DefaultValue("15m") Duration window,
        @DefaultValue("15m") Duration lockoutDuration,
        @DefaultValue("20000") int maxTracked,
        @DefaultValue("30s") Duration sweepInterval
) {

    private static final Duration DEFAULT_SWEEP_INTERVAL = Duration.ofSeconds(30);

    public LoginAttemptGuardProperties {
        if (maxFailures <= 0) {
            throw new IllegalArgumentException("app.security.login-guard.max-failures must be > 0");
        }
        if (window == null || window.isNegative() || window.isZero()) {
            throw new IllegalArgumentException("app.security.login-guard.window must be > 0");
        }
        if (lockoutDuration == null || lockoutDuration.isNegative() || lockoutDuration.isZero()) {
            throw new IllegalArgumentException("app.security.login-guard.lockout-duration must be > 0");
        }
        if (maxTracked <= 0) {
            throw new IllegalArgumentException("app.security.login-guard.max-tracked must be > 0");
        }
        if (sweepInterval == null || sweepInterval.isNegative()) {
            sweepInterval = DEFAULT_SWEEP_INTERVAL;
        }
    }

    /**
     * Returns the default login-attempt protection policy.
     *
     * @return immutable default properties instance
     */
    public static LoginAttemptGuardProperties defaults() {
        return new LoginAttemptGuardProperties(
                LoginAttemptGuard.MAX_FAILURES,
                LoginAttemptGuard.WINDOW,
                LoginAttemptGuard.WINDOW,
                LoginAttemptGuard.MAX_TRACKED,
                DEFAULT_SWEEP_INTERVAL);
    }
}
