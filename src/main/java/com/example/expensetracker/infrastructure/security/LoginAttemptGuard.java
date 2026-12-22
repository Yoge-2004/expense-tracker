package com.example.expensetracker.infrastructure.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Optional;

import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Per-account brake on password guessing, independent of the caller's IP address.
 *
 * <p>The IP-based limit alone is not enough: an address can be rotated. This guard counts wrong
 * passwords per normalized account identifier and, after {@code maxFailures} failures inside
 * {@code window}, enforces a full {@code lockoutDuration} cooldown anchored to the lockout moment.
 * A successful sign-in clears the counter. Policy values are externalized via
 * {@link LoginAttemptGuardProperties} and backing storage is pluggable via
 * {@link LoginAttemptStore} (defaulting to bounded {@link InMemoryLoginAttemptStore}).
 *
 * @author Yogeshwaran
 */
@Component
public class LoginAttemptGuard {

    private static final Logger log = LoggerFactory.getLogger(LoginAttemptGuard.class);

    static final int MAX_FAILURES = 8;
    static final Duration WINDOW = Duration.ofMinutes(15);
    static final int MAX_TRACKED = 20_000;
    private static final int MAX_RAW_KEY_LENGTH = 254;
    private static final HexFormat HEX = HexFormat.of();

    private final LoginAttemptGuardProperties properties;
    private final LoginAttemptStore store;
    private final Clock clock;

    /**
     * Primary Spring constructor resolving optional {@link LoginAttemptGuardProperties},
     * {@link LoginAttemptStore}, and {@link Clock} beans with safe defaults.
     *
     * @param propertiesProvider optional configuration properties bean
     * @param storeProvider      optional custom backing store bean (e.g., Redis)
     * @param clockProvider      optional injectable clock bean
     */
    @Autowired
    public LoginAttemptGuard(
            ObjectProvider<LoginAttemptGuardProperties> propertiesProvider,
            ObjectProvider<LoginAttemptStore> storeProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                propertiesProvider != null
                        ? propertiesProvider.getIfAvailable(LoginAttemptGuardProperties::defaults)
                        : LoginAttemptGuardProperties.defaults(),
                storeProvider != null ? storeProvider.getIfAvailable() : null,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    /**
     * Creates a guard with explicit properties, backing store, and clock.
     *
     * @param properties lockout policy properties (defaults used when {@code null})
     * @param store      attempt backing store (bounded in-memory store used when {@code null})
     * @param clock      time source (UTC system clock used when {@code null})
     */
    public LoginAttemptGuard(LoginAttemptGuardProperties properties, LoginAttemptStore store, Clock clock) {
        this.properties = properties != null ? properties : LoginAttemptGuardProperties.defaults();
        this.store = store != null
                ? store
                : new InMemoryLoginAttemptStore(this.properties.maxTracked(), this.properties.sweepInterval());
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Creates a guard with default policy, in-memory storage, and a custom clock.
     *
     * @param clock time source (UTC system clock used when {@code null})
     */
    public LoginAttemptGuard(Clock clock) {
        this(LoginAttemptGuardProperties.defaults(), null, clock);
    }

    /**
     * Creates a guard with default policy, in-memory storage, and the UTC system clock.
     */
    public LoginAttemptGuard() {
        this(Clock.systemUTC());
    }

    /**
     * Verifies whether the given account identifier is currently allowed to attempt sign-in.
     *
     * @param identifier raw email or username submitted by the caller
     * @throws RateLimitExceededException while the account is in its cool-down period
     */
    public void checkAllowed(String identifier) {
        String key = normalize(identifier);
        if (key.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        Optional<Instant> lockedUntil = store.findLockedUntil(key, now, properties.window());
        if (lockedUntil.isPresent()) {
            long remainingMillis = Duration.between(now, lockedUntil.get()).toMillis();
            long retryAfter = Math.max(1L, (remainingMillis + 999L) / 1000L);
            throw new RateLimitExceededException(
                    "Too many failed sign-in attempts for this account. Please try again in " + retryAfter + " seconds.",
                    retryAfter);
        }
    }

    /**
     * Records a failed sign-in attempt for the given account identifier and logs a masked warning
     * when the failure threshold is crossed.
     *
     * @param identifier raw email or username submitted by the caller
     */
    public void recordFailure(String identifier) {
        String key = normalize(identifier);
        if (key.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        LoginAttemptStore.AttemptState state = store.recordFailure(
                key,
                now,
                properties.maxFailures(),
                properties.window(),
                properties.lockoutDuration());
        if (state.failures() == properties.maxFailures() && state.isLockedAt(now)) {
            log.warn("Account temporarily locked after {} failed sign-in attempts for identifier={} (lockout={}s)",
                    state.failures(),
                    LoggingUtils.maskEmail(identifier.strip()),
                    properties.lockoutDuration().toSeconds());
        }
    }

    /**
     * Clears any tracked failure count or lockout state after a successful sign-in.
     *
     * @param identifier raw email or username submitted by the caller
     */
    public void recordSuccess(String identifier) {
        String key = normalize(identifier);
        if (!key.isEmpty()) {
            store.clear(key);
        }
    }

    /**
     * Normalizes an account identifier using Unicode-aware stripping and root-locale lowercasing.
     * Identifiers exceeding {@value #MAX_RAW_KEY_LENGTH} characters are SHA-256 hashed so distinct
     * long inputs sharing a prefix never collide on the same lockout bucket.
     */
    static String normalize(String identifier) {
        if (identifier == null) {
            return "";
        }
        String stripped = stripUnicodeSpaces(identifier);
        if (stripped.isEmpty()) {
            return "";
        }
        String normalized = stripped.toLowerCase(Locale.ROOT);
        if (normalized.length() <= MAX_RAW_KEY_LENGTH) {
            return normalized;
        }
        return "sha256:" + sha256Hex(normalized);
    }

    private static String stripUnicodeSpaces(String value) {
        int start = 0;
        int end = value.length();
        while (start < end) {
            int cp = value.codePointAt(start);
            if (!Character.isWhitespace(cp) && !Character.isSpaceChar(cp)) {
                break;
            }
            start += Character.charCount(cp);
        }
        while (end > start) {
            int cp = value.codePointBefore(end);
            if (!Character.isWhitespace(cp) && !Character.isSpaceChar(cp)) {
                break;
            }
            end -= Character.charCount(cp);
        }
        return value.substring(start, end);
    }

    private static String sha256Hex(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HEX.formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 MessageDigest unavailable", ex);
        }
    }
}
