package com.example.expensetracker.domain.user.service.recovery;

import com.example.expensetracker.domain.user.model.PasswordResetOtp;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.PasswordResetOtpRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.service.auth.AuthEmailService;
import com.example.expensetracker.domain.user.service.auth.AuthEmailServiceImpl;
import com.example.expensetracker.domain.user.service.auth.OtpDeliveryListener;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Locale;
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
 * clock handling.
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class PasswordResetServiceImpl implements PasswordResetService {

    static final int MAX_PASSWORD_BYTES = 72;
    static final int MAX_OTP_LENGTH = 32;
    static final int MAX_SIGNUP_NAME_LENGTH = 120;

    private static final String PURPOSE_PASSWORD_RESET = "PASSWORD_RESET";
    private static final String PURPOSE_SIGNUP = "SIGNUP";

    private static final int OTP_TTL_MINUTES = 10;
    private static final int MAX_ATTEMPTS = 5;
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
    private final SecureRandom random = new SecureRandom();
    private final String dummyHash;

    @Autowired
    public PasswordResetServiceImpl(
            UserRepository userRepository,
            PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder,
            @Autowired(required = false) AuthEmailService authEmailService,
            ObjectProvider<Clock> clockProvider) {
        this(
                userRepository,
                otpRepository,
                passwordEncoder,
                authEmailService,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public PasswordResetServiceImpl(
            UserRepository userRepository,
            PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder,
            AuthEmailService authEmailService) {
        this(userRepository, otpRepository, passwordEncoder, authEmailService, Clock.systemUTC());
    }

    public PasswordResetServiceImpl(
            UserRepository userRepository,
            PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder,
            ObjectProvider<JavaMailSender> mailSenderProvider,
            ObjectProvider<OtpDeliveryListener> otpDeliveryListenerProvider) {
        this(
                userRepository,
                otpRepository,
                passwordEncoder,
                new AuthEmailServiceImpl(mailSenderProvider, otpDeliveryListenerProvider),
                Clock.systemUTC());
    }

    PasswordResetServiceImpl(
            UserRepository userRepository,
            PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder,
            AuthEmailService authEmailService,
            Clock clock) {
        this.userRepository = userRepository;
        this.otpRepository = otpRepository;
        this.passwordEncoder = passwordEncoder;
        this.authEmailService = authEmailService != null
                ? authEmailService
                : new AuthEmailServiceImpl(null, null);
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.dummyHash = passwordEncoder.encode(UUID.randomUUID().toString());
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
            // Equalize BCrypt work with registered accounts to prevent timing-based enumeration.
            passwordEncoder.matches("000000", dummyHash);
            return;
        }

        log.info("Generating password reset OTP for email={}", LoggingUtils.maskEmail(email));
        invalidatePendingOtps(user.getEmail(), PURPOSE_PASSWORD_RESET);

        String otp = generateOtp();
        PasswordResetOtp record = new PasswordResetOtp();
        record.setEmail(user.getEmail());
        record.setPurpose(PURPOSE_PASSWORD_RESET);
        record.setOtpHash(passwordEncoder.encode(otp));
        record.setExpiresAt(nowLocal().plusMinutes(OTP_TTL_MINUTES));
        otpRepository.save(record);

        sendOtpEmail(user, otp, PURPOSE_PASSWORD_RESET);
    }

    @Override
    @Transactional(noRollbackFor = BadCredentialsException.class)
    public void resetPassword(String email, String otp, String newPassword) {
        if (email == null || otp == null || newPassword == null
                || email.isBlank() || otp.isBlank() || newPassword.isBlank()) {
            throw new IllegalArgumentException("Email, verification code, and new password are required.");
        }

        validateNewPassword(newPassword);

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

        LocalDateTime now = nowLocal();
        if (user.getPinLockedUntil() != null) {
            if (user.getPinLockedUntil().isAfter(now)) {
                log.warn("Recovery attempt blocked for locked account email={}; lockedUntil={}",
                        LoggingUtils.maskEmail(email), user.getPinLockedUntil());
                burnHashWork(inputCode, 0);
                throw new BadCredentialsException(INVALID_CODE_MESSAGE);
            }
            user.setPinLockedUntil(null);
            user.setFailedPinAttempts(0);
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
                .filter(r -> !r.getExpiresAt().isBefore(now) && r.getAttempts() < MAX_ATTEMPTS)
                .orElse(null);
        boolean otpOk = false;
        if (eligibleOtp != null) {
            otpOk = passwordEncoder.matches(inputCode, eligibleOtp.getOtpHash());
            comparisons++;
        }

        burnHashWork(inputCode, comparisons);

        if (pinOk) {
            if (eligibleOtp != null) {
                eligibleOtp.setUsed(true);
                otpRepository.save(eligibleOtp);
            }
            otpRepository.markAllUnusedAsUsed(user.getEmail(), PURPOSE_PASSWORD_RESET);
            clearRecoveryFailures(user);
            log.info("Password reset authorized via 6-digit Security PIN for email={}",
                    LoggingUtils.maskEmail(email));
        } else if (otpOk) {
            eligibleOtp.setUsed(true);
            otpRepository.save(eligibleOtp);
            otpRepository.markAllUnusedAsUsed(user.getEmail(), PURPOSE_PASSWORD_RESET);
            clearRecoveryFailures(user);
            log.info("Password reset authorized via Email OTP for email={}", LoggingUtils.maskEmail(email));
        } else {
            if (eligibleOtp != null) {
                int attempts = eligibleOtp.getAttempts() + 1;
                eligibleOtp.setAttempts(attempts);
                otpRepository.save(eligibleOtp);
            }
            int failed = user.getFailedPinAttempts() + 1;
            user.setFailedPinAttempts(failed);
            if (failed >= MAX_FAILED_ATTEMPTS) {
                user.setPinLockedUntil(nowLocal().plusMinutes(LOCK_MINUTES));
                log.warn("Account recovery locked for {} minutes after {} consecutive failed attempts for email={}",
                        LOCK_MINUTES, failed, LoggingUtils.maskEmail(email));
            }
            userRepository.save(user);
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
        if (user == null) {
            throw new IllegalArgumentException("Account is required.");
        }
        if (newPassword == null || newPassword.isBlank()) {
            throw new IllegalArgumentException("New password is required.");
        }
        validateNewPassword(newPassword);

        invalidatePendingOtps(user.getEmail(), PURPOSE_PASSWORD_RESET);
        clearRecoveryFailures(user);
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setTokensValidAfter(Instant.now(clock));
        userRepository.save(user);
        log.info("Password reset applied via verified passkey for email={}", LoggingUtils.maskEmail(user.getEmail()));
    }

    @Override
    @Transactional
    public boolean sendSignupOtp(String email, String name) {
        if (email == null || email.isBlank()) {
            throw new IllegalArgumentException("Email address is required.");
        }

        String recipient = email.trim();
        String otpKey = signupOtpKey(email);

        if (userRepository.existsByEmailIgnoreCase(recipient)) {
            log.info("Signup OTP skipped: email already registered: {}", LoggingUtils.maskEmail(email));
            return false;
        }

        log.info("Generating signup OTP for email={}", LoggingUtils.maskEmail(email));
        invalidatePendingOtps(otpKey, PURPOSE_SIGNUP);

        String otp = generateOtp();
        PasswordResetOtp record = new PasswordResetOtp();
        record.setEmail(otpKey);
        record.setPurpose(PURPOSE_SIGNUP);
        record.setOtpHash(passwordEncoder.encode(otp));
        record.setExpiresAt(nowLocal().plusMinutes(OTP_TTL_MINUTES));
        otpRepository.save(record);

        User tempUser = new User();
        tempUser.setName(sanitizeRecipientName(name, recipient));
        tempUser.setEmail(recipient);
        sendOtpEmail(tempUser, otp, PURPOSE_SIGNUP);
        return true;
    }

    @Override
    @Transactional(noRollbackFor = BadCredentialsException.class)
    public void verifySignupOtp(String email, String otp) {
        if (email == null || otp == null || email.isBlank() || otp.isBlank()) {
            log.warn("Signup OTP verification rejected: missing parameters");
            throw new BadCredentialsException("Invalid or expired code.");
        }

        String trimmedOtp = otp.trim();
        if (trimmedOtp.length() > MAX_OTP_LENGTH) {
            log.warn("Signup OTP verification rejected: oversized code for email={}", LoggingUtils.maskEmail(email));
            throw new BadCredentialsException("Invalid or expired code.");
        }

        PasswordResetOtp record = otpRepository
                .findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(signupOtpKey(email), PURPOSE_SIGNUP)
                .orElseThrow(() -> {
                    log.warn("Signup OTP verification failed: no active OTP found for email={}",
                            LoggingUtils.maskEmail(email));
                    return new BadCredentialsException("Invalid or expired verification code.");
                });

        if (record.getExpiresAt().isBefore(nowLocal())) {
            record.setUsed(true);
            otpRepository.save(record);
            log.warn("Signup OTP verification failed: expired for email={}", LoggingUtils.maskEmail(email));
            throw new BadCredentialsException("Verification code has expired. Please request a new one.");
        }

        if (record.getAttempts() >= MAX_ATTEMPTS) {
            record.setUsed(true);
            otpRepository.save(record);
            log.warn("Signup OTP verification failed: max attempts exceeded for email={}",
                    LoggingUtils.maskEmail(email));
            throw new BadCredentialsException("Too many incorrect attempts. Please request a new verification code.");
        }

        if (!passwordEncoder.matches(trimmedOtp, record.getOtpHash())) {
            int attempts = record.getAttempts() + 1;
            record.setAttempts(attempts);
            if (attempts >= MAX_ATTEMPTS) {
                record.setUsed(true);
            }
            otpRepository.save(record);
            log.warn("Signup OTP verification failed: incorrect OTP for email={}, attempt={}",
                    LoggingUtils.maskEmail(email), attempts);
            throw new BadCredentialsException("Invalid verification code.");
        }

        record.setUsed(true);
        otpRepository.save(record);
        otpRepository.markAllUnusedAsUsed(signupOtpKey(email), PURPOSE_SIGNUP);
        log.info("Signup OTP verified successfully for email={}", LoggingUtils.maskEmail(email));
    }

    private void invalidatePendingOtps(String email, String purpose) {
        otpRepository.findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(email, purpose)
                .ifPresent(existing -> {
                    existing.setUsed(true);
                    otpRepository.save(existing);
                });
        otpRepository.markAllUnusedAsUsed(email, purpose);
    }

    private static void validateNewPassword(String newPassword) {
        if (newPassword.length() < 8) {
            throw new IllegalArgumentException("New password must be at least 8 characters long.");
        }
        if (newPassword.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw new IllegalArgumentException(
                    "New password must not exceed " + MAX_PASSWORD_BYTES + " bytes.");
        }
    }

    static String sanitizeRecipientName(String name, String fallback) {
        if (name == null) {
            return fallback;
        }
        StringBuilder cleaned = new StringBuilder(Math.min(name.length(), MAX_SIGNUP_NAME_LENGTH));
        for (int i = 0; i < name.length() && cleaned.length() < MAX_SIGNUP_NAME_LENGTH; i++) {
            char ch = name.charAt(i);
            if (ch >= 0x20 && ch != 0x7F) {
                cleaned.append(ch);
            }
        }
        String result = cleaned.toString().trim();
        return result.isEmpty() ? fallback : result;
    }

    private LocalDateTime nowLocal() {
        return LocalDateTime.now(clock);
    }

    private static void clearRecoveryFailures(User user) {
        user.setFailedPinAttempts(0);
        user.setPinLockedUntil(null);
    }

    private void burnHashWork(String inputCode, int alreadyDone) {
        for (int i = alreadyDone; i < HASH_COMPARISONS_PER_ATTEMPT; i++) {
            passwordEncoder.matches(inputCode, dummyHash);
        }
    }

    /** Trimmed, lower-cased key under which a SIGNUP OTP row is stored and looked up. */
    public static String signupOtpKey(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private String generateOtp() {
        return String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
    }

    private void sendOtpEmail(User user, String otp, String purpose) {
        authEmailService.sendOtpEmail(user, otp, purpose);
    }

    /**
     * Delegates to {@link AuthEmailService#buildOtpHtml(String, String, String)}.
     */
    public String buildOtpHtml(String recipientName, String otp, String purpose) {
        return authEmailService.buildOtpHtml(recipientName, otp, purpose);
    }
}
