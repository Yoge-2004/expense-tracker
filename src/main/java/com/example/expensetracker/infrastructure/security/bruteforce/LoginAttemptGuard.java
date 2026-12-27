package com.example.expensetracker.infrastructure.security.bruteforce;

import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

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
@Slf4j
public class LoginAttemptGuard {

    static final int MAX_FAILURES = 8;
    /** Failures across all addresses before the whole account is locked, as a multiple of the per-address limit. */
    static final int ACCOUNT_FAILURE_MULTIPLIER = 5;
    static final Duration WINDOW = Duration.ofMinutes(15);
    static final int MAX_TRACKED = 20_000;

    private final LoginAttemptGuardProperties properties;
    private final LoginAttemptStore store;
    private final Clock clock;
    private final ClientIpResolver clientIpResolver;

    /**
     * Primary Spring constructor resolving optional {@link LoginAttemptGuardProperties},
     * {@link LoginAttemptStore}, and {@link Clock} beans with safe defaults.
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

    /** Creates a guard with explicit properties, backing store, and clock. */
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

    /** Creates a guard with default policy, in-memory storage, and a custom clock. */
    public LoginAttemptGuard(Clock clock) {
        this(LoginAttemptGuardProperties.defaults(), null, clock);
    }

    /** Creates a guard with default policy, in-memory storage, and the UTC system clock. */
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
     */
    public void checkAllowed(String identifier, HttpServletRequest request) {
        String key = normalize(identifier);
        if (key.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        ensureNotLocked(LoginAttemptKeyNormalizer.clientKey(key, request, clientIpResolver), now);
        ensureNotLocked(LoginAttemptKeyNormalizer.accountKey(key), now);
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
                LoginAttemptKeyNormalizer.clientKey(key, request, clientIpResolver),
                now, properties.maxFailures(), properties.window(), properties.lockoutDuration());
        LoginAttemptStore.AttemptState account = store.recordFailure(
                LoginAttemptKeyNormalizer.accountKey(key),
                now, accountLimit, properties.window(), properties.lockoutDuration());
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
            store.clear(LoginAttemptKeyNormalizer.clientKey(key, request, clientIpResolver));
            store.clear(LoginAttemptKeyNormalizer.accountKey(key));
        }
    }

    /** Records a failed sign-in attempt for the given account identifier and logs when locked. */
    public void recordFailure(String identifier) {
        String key = normalize(identifier);
        if (key.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        LoginAttemptStore.AttemptState state = store.recordFailure(
                key, now, properties.maxFailures(), properties.window(), properties.lockoutDuration());
        if (state.failures() == properties.maxFailures() && state.isLockedAt(now)) {
            log.warn("Account temporarily locked after {} failed sign-in attempts for identifier={} (lockout={}s)",
                    state.failures(), LoggingUtils.maskEmail(identifier.strip()), properties.lockoutDuration().toSeconds());
        }
    }

    /** Clears any tracked failure count or lockout state after a successful sign-in. */
    public void recordSuccess(String identifier) {
        String key = normalize(identifier);
        if (!key.isEmpty()) {
            store.clear(key);
        }
    }

    static String normalize(String identifier) {
        return LoginAttemptKeyNormalizer.normalize(identifier);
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
}
