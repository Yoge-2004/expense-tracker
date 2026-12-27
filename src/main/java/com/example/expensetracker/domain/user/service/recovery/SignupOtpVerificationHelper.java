package com.example.expensetracker.domain.user.service.recovery;

import com.example.expensetracker.domain.user.model.PasswordResetOtp;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.PasswordResetOtpRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.service.auth.AuthEmailService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Signup OTP generation/verification and shared OTP issuance, invalidation,
 * password validation, and lockout helpers extracted from {@link PasswordResetServiceImpl} (SRP).
 */
@Slf4j
final class SignupOtpVerificationHelper {

    static final String PURPOSE_SIGNUP = "SIGNUP";
    static final int OTP_TTL_MINUTES = 10;
    static final int MAX_ATTEMPTS = 5;

    private final UserRepository userRepository;
    private final PasswordResetOtpRepository otpRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthEmailService authEmailService;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    SignupOtpVerificationHelper(
            UserRepository userRepository,
            PasswordResetOtpRepository otpRepository,
            PasswordEncoder passwordEncoder,
            AuthEmailService authEmailService,
            Clock clock) {
        this.userRepository = userRepository;
        this.otpRepository = otpRepository;
        this.passwordEncoder = passwordEncoder;
        this.authEmailService = authEmailService;
        this.clock = clock;
    }

    boolean sendSignupOtp(String email, String name) {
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
        String otp = issueOtpRecord(otpKey, PURPOSE_SIGNUP);

        User tempUser = new User();
        tempUser.setName(sanitizeRecipientName(name, recipient));
        tempUser.setEmail(recipient);
        authEmailService.sendOtpEmail(tempUser, otp, PURPOSE_SIGNUP);
        return true;
    }

    void verifySignupOtp(String email, String otp) {
        if (email == null || otp == null || email.isBlank() || otp.isBlank()) {
            log.warn("Signup OTP verification rejected: missing parameters");
            throw new BadCredentialsException("Invalid or expired code.");
        }

        String trimmedOtp = otp.trim();
        if (trimmedOtp.length() > PasswordResetServiceImpl.MAX_OTP_LENGTH) {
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

        if (record.getExpiresAt().isBefore(LocalDateTime.now(clock))) {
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

    String issueOtpRecord(String emailKey, String purpose) {
        String otp = String.format(Locale.ROOT, "%06d", random.nextInt(1_000_000));
        PasswordResetOtp record = new PasswordResetOtp();
        record.setEmail(emailKey);
        record.setPurpose(purpose);
        record.setOtpHash(passwordEncoder.encode(otp));
        record.setExpiresAt(LocalDateTime.now(clock).plusMinutes(OTP_TTL_MINUTES));
        otpRepository.save(record);
        return otp;
    }

    void invalidatePendingOtps(String email, String purpose) {
        otpRepository.findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(email, purpose)
                .ifPresent(existing -> {
                    existing.setUsed(true);
                    otpRepository.save(existing);
                });
        otpRepository.markAllUnusedAsUsed(email, purpose);
    }

    void recordRecoveryFailure(User user, PasswordResetOtp eligibleOtp, String email,
                               int maxFailedAttempts, int lockMinutes) {
        if (eligibleOtp != null) {
            eligibleOtp.setAttempts(eligibleOtp.getAttempts() + 1);
            otpRepository.save(eligibleOtp);
        }
        int failed = user.getFailedPinAttempts() + 1;
        user.setFailedPinAttempts(failed);
        if (failed >= maxFailedAttempts) {
            user.setPinLockedUntil(LocalDateTime.now(clock).plusMinutes(lockMinutes));
            log.warn("Account recovery locked for {} minutes after {} consecutive failed attempts for email={}",
                    lockMinutes, failed, LoggingUtils.maskEmail(email));
        }
        userRepository.save(user);
    }

    static void validateNewPassword(String newPassword) {
        if (newPassword.length() < 8) {
            throw new IllegalArgumentException("New password must be at least 8 characters long.");
        }
        if (newPassword.getBytes(StandardCharsets.UTF_8).length > PasswordResetServiceImpl.MAX_PASSWORD_BYTES) {
            throw new IllegalArgumentException(
                    "New password must not exceed " + PasswordResetServiceImpl.MAX_PASSWORD_BYTES + " bytes.");
        }
    }

    static void clearRecoveryFailures(User user) {
        user.setFailedPinAttempts(0);
        user.setPinLockedUntil(null);
    }

    static String signupOtpKey(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    static String sanitizeRecipientName(String name, String fallback) {
        if (name == null) {
            return fallback;
        }
        StringBuilder cleaned = new StringBuilder(
                Math.min(name.length(), PasswordResetServiceImpl.MAX_SIGNUP_NAME_LENGTH));
        for (int i = 0; i < name.length() && cleaned.length() < PasswordResetServiceImpl.MAX_SIGNUP_NAME_LENGTH; i++) {
            char ch = name.charAt(i);
            if (ch >= 0x20 && ch != 0x7F) {
                cleaned.append(ch);
            }
        }
        String result = cleaned.toString().trim();
        return result.isEmpty() ? fallback : result;
    }
}
