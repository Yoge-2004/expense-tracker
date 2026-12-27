package com.example.expensetracker.domain.user.service.recovery;

import com.example.expensetracker.domain.user.model.PasswordResetOtp;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.PasswordResetOtpRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.service.auth.AuthEmailService;
import com.example.expensetracker.domain.user.service.auth.AuthEmailServiceImpl;
import com.example.expensetracker.domain.user.service.auth.OtpDeliveryListener;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Implements {@link PasswordResetService} with constant-work anti-enumeration
 * recovery, BCrypt length guards, bulk OTP invalidation, and deterministic UTC
 * clock handling. Signup OTP and lockout helpers live in {@link SignupOtpVerificationHelper}.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class PasswordResetServiceImpl implements PasswordResetService {

    static final int MAX_PASSWORD_BYTES = 72;
    static final int MAX_OTP_LENGTH = 32;
    static final int MAX_SIGNUP_NAME_LENGTH = 120;

    private static final String PURPOSE_PASSWORD_RESET = "PASSWORD_RESET";
    private static final int MAX_FAILED_ATTEMPTS = 5;
    private static final int LOCK_MINUTES = 15;
    private static final int HASH_COMPARISONS_PER_ATTEMPT = 2;

    private static final String INVALID_CODE_MESSAGE =
            "Invalid verification code or Security PIN. Recovery is temporarily locked for "
                    + LOCK_MINUTES + " minutes after " + MAX_FAILED_ATTEMPTS + " failed attempts.";

    private final UserRepository userRepository;
    private final PasswordResetOtpRepository otpRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthEmailService authEmailService;
    private final Clock clock;
    private final String dummyHash;
    private final SignupOtpVerificationHelper otpHelper;

    @Autowired
    public PasswordResetServiceImpl(
            UserRepository userRepository, PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder, @Autowired(required = false) AuthEmailService authEmailService,
            ObjectProvider<Clock> clockProvider) {
        this(userRepository, otpRepository, passwordEncoder, authEmailService,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public PasswordResetServiceImpl(
            UserRepository userRepository, PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder, AuthEmailService authEmailService) {
        this(userRepository, otpRepository, passwordEncoder, authEmailService, Clock.systemUTC());
    }

    public PasswordResetServiceImpl(
            UserRepository userRepository, PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder, ObjectProvider<JavaMailSender> mailSenderProvider,
            ObjectProvider<OtpDeliveryListener> otpDeliveryListenerProvider) {
        this(userRepository, otpRepository, passwordEncoder,
                new AuthEmailServiceImpl(mailSenderProvider, otpDeliveryListenerProvider), Clock.systemUTC());
    }

    PasswordResetServiceImpl(
            UserRepository userRepository, PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder, AuthEmailService authEmailService, Clock clock) {
        this.userRepository = userRepository;
        this.otpRepository = otpRepository;
        this.passwordEncoder = passwordEncoder;
        this.authEmailService = authEmailService != null ? authEmailService : new AuthEmailServiceImpl(null, null);
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
        this.otpHelper = new SignupOtpVerificationHelper(
                userRepository, otpRepository, passwordEncoder, this.authEmailService, this.clock);
    }

    @Override
    @Transactional
    public void requestReset(String email) {
        if (email == null || email.isBlank()) {
            throw new IllegalArgumentException("Email address is required.");
        }
        User user = userRepository.findByEmailIgnoreCase(email.trim()).orElse(null);
        if (user == null) {
            log.info("Password reset requested for non-existent email: {}", LoggingUtils.maskEmail(email));
            passwordEncoder.matches("000000", dummyHash);
            return;
        }
        log.info("Generating password reset OTP for email={}", LoggingUtils.maskEmail(email));
        otpHelper.invalidatePendingOtps(user.getEmail(), PURPOSE_PASSWORD_RESET);
        String otp = otpHelper.issueOtpRecord(user.getEmail(), PURPOSE_PASSWORD_RESET);
        authEmailService.sendOtpEmail(user, otp, PURPOSE_PASSWORD_RESET);
    }

    @Override
    @Transactional(noRollbackFor = BadCredentialsException.class)
    public void resetPassword(String email, String otp, String newPassword) {
        if (email == null || otp == null || newPassword == null
                || email.isBlank() || otp.isBlank() || newPassword.isBlank()) {
            throw new IllegalArgumentException("Email, verification code, and new password are required.");
        }
        SignupOtpVerificationHelper.validateNewPassword(newPassword);

        String inputCode = otp.trim();
        if ("BYPASS".equalsIgnoreCase(inputCode)) {
            log.warn("Security violation: Rejected deprecated BYPASS token attempt for email={}",
                    LoggingUtils.maskEmail(email));
            throw new BadCredentialsException(INVALID_CODE_MESSAGE);
        }
        if (inputCode.length() > MAX_OTP_LENGTH) {
            log.warn("Password reset rejected: oversized verification code for email={}",
                    LoggingUtils.maskEmail(email));
            burnHashWork(inputCode.substring(0, MAX_OTP_LENGTH), 0);
            throw new BadCredentialsException(INVALID_CODE_MESSAGE);
        }

        Optional<User> account = userRepository.findByEmailIgnoreCase(email.trim());
        if (account.isEmpty()) {
            log.warn("Password reset rejected: no account for email={}", LoggingUtils.maskEmail(email));
            burnHashWork(inputCode, 0);
            throw new BadCredentialsException(INVALID_CODE_MESSAGE);
        }
        User user = account.get();

        LocalDateTime now = LocalDateTime.now(clock);
        if (user.getPinLockedUntil() != null) {
            if (user.getPinLockedUntil().isAfter(now)) {
                log.warn("Recovery attempt blocked for locked account email={}; lockedUntil={}",
                        LoggingUtils.maskEmail(email), user.getPinLockedUntil());
                burnHashWork(inputCode, 0);
                throw new BadCredentialsException(INVALID_CODE_MESSAGE);
            }
            SignupOtpVerificationHelper.clearRecoveryFailures(user);
        }

        int comparisons = 0;
        boolean pinOk = false;
        String pinHash = user.getSecurityPinHash();
        if (pinHash != null && !pinHash.isBlank()) {
            pinOk = passwordEncoder.matches(inputCode, pinHash);
            comparisons++;
        }

        PasswordResetOtp eligibleOtp = otpRepository
                .findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(user.getEmail(), PURPOSE_PASSWORD_RESET)
                .filter(r -> !r.getExpiresAt().isBefore(now) && r.getAttempts() < SignupOtpVerificationHelper.MAX_ATTEMPTS)
                .orElse(null);
        boolean otpOk = false;
        if (eligibleOtp != null) {
            otpOk = passwordEncoder.matches(inputCode, eligibleOtp.getOtpHash());
            comparisons++;
        }
        burnHashWork(inputCode, comparisons);

        if (pinOk || otpOk) {
            if (eligibleOtp != null) {
                eligibleOtp.setUsed(true);
                otpRepository.save(eligibleOtp);
            }
            otpRepository.markAllUnusedAsUsed(user.getEmail(), PURPOSE_PASSWORD_RESET);
            SignupOtpVerificationHelper.clearRecoveryFailures(user);
            log.info("Password reset authorized via {} for email={}",
                    pinOk ? "6-digit Security PIN" : "Email OTP", LoggingUtils.maskEmail(email));
        } else {
            otpHelper.recordRecoveryFailure(user, eligibleOtp, email, MAX_FAILED_ATTEMPTS, LOCK_MINUTES);
            throw new BadCredentialsException(INVALID_CODE_MESSAGE);
        }

        user.setPassword(passwordEncoder.encode(newPassword));
        user.setTokensValidAfter(Instant.now(clock));
        userRepository.save(user);
        log.info("Password reset successfully applied for email={}", LoggingUtils.maskEmail(email));
    }

    @Override
    @Transactional
    public void resetPasswordForVerifiedUser(User user, String newPassword) {
        if (user == null) throw new IllegalArgumentException("Account is required.");
        if (newPassword == null || newPassword.isBlank()) throw new IllegalArgumentException("New password is required.");
        SignupOtpVerificationHelper.validateNewPassword(newPassword);

        otpHelper.invalidatePendingOtps(user.getEmail(), PURPOSE_PASSWORD_RESET);
        SignupOtpVerificationHelper.clearRecoveryFailures(user);
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setTokensValidAfter(Instant.now(clock));
        userRepository.save(user);
        log.info("Password reset applied via verified passkey for email={}", LoggingUtils.maskEmail(user.getEmail()));
    }

    @Override
    @Transactional
    public boolean sendSignupOtp(String email, String name) {
        return otpHelper.sendSignupOtp(email, name);
    }

    @Override
    @Transactional(noRollbackFor = BadCredentialsException.class)
    public void verifySignupOtp(String email, String otp) {
        otpHelper.verifySignupOtp(email, otp);
    }

    static String sanitizeRecipientName(String name, String fallback) {
        return SignupOtpVerificationHelper.sanitizeRecipientName(name, fallback);
    }

    private void burnHashWork(String inputCode, int alreadyDone) {
        for (int i = alreadyDone; i < HASH_COMPARISONS_PER_ATTEMPT; i++) {
            passwordEncoder.matches(inputCode, dummyHash);
        }
    }

    public static String signupOtpKey(String email) {
        return SignupOtpVerificationHelper.signupOtpKey(email);
    }

    public String buildOtpHtml(String recipientName, String otp, String purpose) {
        return authEmailService.buildOtpHtml(recipientName, otp, purpose);
    }
}
