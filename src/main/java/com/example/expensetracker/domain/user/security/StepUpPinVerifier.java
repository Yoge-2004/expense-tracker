package com.example.expensetracker.domain.user.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Objects;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.BadRequestException;

/**
 * Verifies the Security PIN an administrator supplies to confirm a high-privilege action.
 *
 * <p>A wrong PIN counts toward the same lockout the ordinary PIN flows use, so a stolen
 * administrator session cannot be used to guess the PIN: after {@value #MAX_FAILED_ATTEMPTS}
 * failures the PIN is locked for {@value #LOCK_MINUTES} minutes. The counter is written in its
 * own transaction so it survives the exception that rejects the request.
 *
 * <p>The administrator row is read with a pessimistic write lock so concurrent guesses are
 * serialised: without it, parallel requests could all read the same failed-attempt count and
 * the lockout could be exceeded.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class StepUpPinVerifier {

    static final int MAX_FAILED_ATTEMPTS = 5;
    static final int LOCK_MINUTES = 15;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;

    @Autowired
    public StepUpPinVerifier(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            ObjectProvider<Clock> clockProvider) {
        this(userRepository, passwordEncoder,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public StepUpPinVerifier(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this(userRepository, passwordEncoder, Clock.systemUTC());
    }

    public StepUpPinVerifier(UserRepository userRepository, PasswordEncoder passwordEncoder, Clock clock) {
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository");
        this.passwordEncoder = Objects.requireNonNull(passwordEncoder, "passwordEncoder");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Verifies the step-up Security PIN for an administrator action, tracking failed attempts
     * in an independent transaction.
     *
     * @param actor the administrator confirming the action
     * @param pin   the PIN they typed
     * @throws BadRequestException when the account no longer exists, no PIN is configured,
     *                             the PIN is locked, or the PIN is wrong
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW, noRollbackFor = BadRequestException.class)
    public void verify(User actor, String pin) {
        if (actor == null) {
            throw new BadRequestException("Authenticated administrator is required");
        }
        User current = loadForUpdate(actor);

        if (!current.hasSecurityPin()) {
            throw new BadRequestException(
                    "You must configure a Security PIN on your administrator account before executing high-privilege actions");
        }

        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime lockedUntil = current.getPinLockedUntil();
        if (lockedUntil != null) {
            if (lockedUntil.isAfter(now)) {
                ZoneId zone = clock.getZone();
                long minutes = Math.max(1, Duration.between(now.atZone(zone), lockedUntil.atZone(zone)).toMinutes() + 1);
                throw new BadRequestException(
                        "Security PIN is temporarily locked after too many wrong attempts. Try again in about "
                                + minutes + " minute(s).");
            }
            current.setPinLockedUntil(null);
            current.setFailedPinAttempts(0);
        }

        if (pin != null && passwordEncoder.matches(pin, current.getSecurityPinHash())) {
            if (current.getFailedPinAttempts() > 0 || current.getPinLockedUntil() != null) {
                current.setFailedPinAttempts(0);
                current.setPinLockedUntil(null);
                userRepository.save(current);
            }
            return;
        }

        int failed = current.getFailedPinAttempts() + 1;
        current.setFailedPinAttempts(failed);
        if (failed >= MAX_FAILED_ATTEMPTS) {
            current.setPinLockedUntil(now.plusMinutes(LOCK_MINUTES));
            log.warn("Step-up PIN locked for userId={} after {} failed attempts", current.getId(), failed);
        }
        userRepository.save(current);
        throw new BadRequestException("Invalid step-up Security PIN. Verification failed.");
    }

    /**
     * Re-reads the administrator under a row lock. A persisted actor that has since been deleted
     * is rejected rather than falling back to the (stale) principal object, which would otherwise
     * be verified against an outdated PIN hash and then saved.
     */
    private User loadForUpdate(User actor) {
        if (actor.getId() == null) {
            return actor;
        }
        return userRepository.findByIdForUpdate(actor.getId())
                .orElseThrow(() -> new BadRequestException("Administrator account is no longer available"));
    }
}
