package com.example.expensetracker.infrastructure.security;

import jakarta.servlet.http.HttpServletRequest;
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
 * <p><b>Targeted lockout.</b> A limit keyed only by the account lets anyone lock a victim out by failing a few
 * times. The request-aware methods therefore keep two counters: one per account <em>and client address</em> that
 * locks at {@code maxFailures}, so an attacker only locks out their own address, and one per account across all
 * addresses with a {@link #ACCOUNT_FAILURE_MULTIPLIER} times higher limit, which still caps guessing from many
 * addresses but needs a distributed attack to lock the real owner out.
 *
 * @author Yogeshwaran
 */
@Component
public class LoginAttemptGuard {

    private static final Logger log = LoggerFactory.getLogger(LoginAttemptGuard.class);

    static final int MAX_FAILURES = 8;
    /** Failures across all addresses before the whole account is locked, as a multiple of the per-address limit. */
    static final int ACCOUNT_FAILURE_MULTIPLIER = 5;
    static final Duration WINDOW = Duration.ofMinutes(15);
    static final int MAX_TRACKED = 20_000;
    private static final int MAX_RAW_KEY_LENGTH = 254;
    private static final HexFormat HEX = HexFormat.of();

    private final LoginAttemptGuardProperties properties;
    private final LoginAttemptStore store;
    private final Clock clock;
    private final ClientIpResolver clientIpResolver;

    /**
     * Primary Spring constructor resolving optional {@link LoginAttemptGuardProperties},
     * {@link LoginAttemptStore}, and {@link Clock} beans with safe defaults.
     *
     * @param propertiesProvider optional configuration properties bean
     * @param storeProvider      optional custom backing store bean (e.g., Redis)
     * @param clockProvider      optional injectable clock bean
     * @param clientIpResolverProvider optional resolver used to tell client addresses apart behind a proxy
     */
    @Autowired
    public LoginAttemptGuard(
            ObjectProvider<LoginAttemptGuardProperties> propertiesProvider,
            ObjectProvider<LoginAttemptStore> storeProvider,
            ObjectProvider<Clock> clockProvider,
            ObjectProvider<ClientIpResolver> clientIpResolverProvider) {
        this(
                propertiesProvider != null
                        ? propertiesProvider.getIfAvailable(LoginAttemptGuardProperties::defaults)
                        : LoginAttemptGuardProperties.defaults(),
                storeProvider != null ? storeProvider.getIfAvailable() : null,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC(),
                clientIpResolverProvider != null ? clientIpResolverProvider.getIfAvailable() : null);
    }

    public LoginAttemptGuard(
            ObjectProvider<LoginAttemptGuardProperties> propertiesProvider,
            ObjectProvider<LoginAttemptStore> storeProvider,
            ObjectProvider<Clock> clockProvider) {
        this(propertiesProvider, storeProvider, clockProvider, null);
    }

    /**
     * Creates a guard with explicit properties, backing store, and clock.
     *
     * @param properties lockout policy properties (defaults used when {@code null})
     * @param store      attempt backing store (bounded in-memory store used when {@code null})
     * @param clock      time source (UTC system clock used when {@code null})
     */
    public LoginAttemptGuard(LoginAttemptGuardProperties properties, LoginAttemptStore store, Clock clock) {
        this(properties, store, clock, null);
    }

    LoginAttemptGuard(LoginAttemptGuardProperties properties, LoginAttemptStore store, Clock clock,
                      ClientIpResolver clientIpResolver) {
        this.clientIpResolver = clientIpResolver;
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
        ensureNotLocked(key, clock.instant());
    }

    /**
     * Request-aware variant of {@link #checkAllowed(String)}: rejects the sign-in when either this client address
     * or the account as a whole is locked.
     *
     * @throws RateLimitExceededException when a lock is active
     */
    public void checkAllowed(String identifier, HttpServletRequest request) {
        String key = normalize(identifier);
        if (key.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        ensureNotLocked(clientKey(key, request), now);
        ensureNotLocked(accountKey(key), now);
    }

    /**
     * Request-aware variant of {@link #recordFailure(String)}: counts the failure against this client address
     * (locks at {@code maxFailures}) and against the account overall (locks at
     * {@code maxFailures * ACCOUNT_FAILURE_MULTIPLIER}).
     */
    public void recordFailure(String identifier, HttpServletRequest request) {
        String key = normalize(identifier);
        if (key.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        int accountLimit = properties.maxFailures() * ACCOUNT_FAILURE_MULTIPLIER;
        LoginAttemptStore.AttemptState client = store.recordFailure(
                clientKey(key, request), now, properties.maxFailures(), properties.window(), properties.lockoutDuration());
        LoginAttemptStore.AttemptState account = store.recordFailure(
                accountKey(key), now, accountLimit, properties.window(), properties.lockoutDuration());
        if (client.failures() == properties.maxFailures() && client.isLockedAt(now)) {
            log.warn("Sign-in locked for a client address after {} failed attempts for identifier={} (lockout={}s)",
                    client.failures(), LoggingUtils.maskEmail(identifier.strip()), properties.lockoutDuration().toSeconds());
        }
        if (account.failures() == accountLimit && account.isLockedAt(now)) {
            log.warn("Account locked for all addresses after {} failed attempts for identifier={} (lockout={}s)",
                    account.failures(), LoggingUtils.maskEmail(identifier.strip()), properties.lockoutDuration().toSeconds());
        }
    }

    /** Request-aware variant of {@link #recordSuccess(String)}: clears both the client and the account counters. */
    public void recordSuccess(String identifier, HttpServletRequest request) {
        String key = normalize(identifier);
        if (!key.isEmpty()) {
            store.clear(clientKey(key, request));
            store.clear(accountKey(key));
        }
    }

    private void ensureNotLocked(String storeKey, Instant now) {
        Optional<Instant> lockedUntil = store.findLockedUntil(storeKey, now, properties.window());
        if (lockedUntil.isPresent()) {
            long remainingMillis = Duration.between(now, lockedUntil.get()).toMillis();
            long retryAfter = Math.max(1L, (remainingMillis + 999L) / 1000L);
            throw new RateLimitExceededException(
                    "Too many failed sign-in attempts for this account. Please try again in " + retryAfter + " seconds.",
                    retryAfter);
        }
    }

    private static String accountKey(String normalizedIdentifier) {
        return "acct:" + normalizedIdentifier;
    }

    private String clientKey(String normalizedIdentifier, HttpServletRequest request) {
        return "ip:" + clientAddress(request) + "|" + normalizedIdentifier;
    }

    private String clientAddress(HttpServletRequest request) {
        if (request == null) {
            return "unknown";
        }
        String address = clientIpResolver != null ? clientIpResolver.resolve(request) : request.getRemoteAddr();
        return address == null || address.isBlank() ? "unknown" : address.strip();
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
