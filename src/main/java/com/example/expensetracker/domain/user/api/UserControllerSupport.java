package com.example.expensetracker.domain.user.api;

import com.example.expensetracker.domain.user.dto.profile.DeleteAccountRequest;
import com.example.expensetracker.domain.user.dto.profile.UpdateCurrencyRequest;
import com.example.expensetracker.domain.user.dto.recovery.SecurityPinRequest;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.auth.AccountDeletionReauthVerifier;
import com.example.expensetracker.domain.user.service.auth.UserSecurityPinService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.oauth.GoogleIdTokenVerifier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.net.URI;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Validation, re-authentication verification, and safe URI/log helpers supporting {@link UserController}.
 */
@Slf4j
final class UserControllerSupport {

    static final int MAX_LOG_FIELD_LENGTH = 64;
    static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-zA-Z0-9._]{3,30}$");
    private static final Pattern SIX_DIGIT_PIN_PATTERN = Pattern.compile("^\\d{6}$");
    private static final Set<String> VALID_ISO_4217_CODES = Currency.getAvailableCurrencies().stream()
            .map(Currency::getCurrencyCode)
            .collect(Collectors.toUnmodifiableSet());

    private UserControllerSupport() {
    }

    static boolean verifyDeletionCredentials(
            User user,
            DeleteAccountRequest request,
            List<AccountDeletionReauthVerifier> deletionReauthVerifiers,
            PasswordEncoder passwordEncoder,
            UserSecurityPinService userSecurityPinService,
            GoogleIdTokenVerifier googleIdTokenVerifier) {
        if (request == null) {
            return false;
        }
        for (AccountDeletionReauthVerifier verifier : deletionReauthVerifiers) {
            if (verifier.verify(user, request)) {
                return true;
            }
        }
        if (request.password() != null && !request.password().isBlank()) {
            return user.getPassword() != null && passwordEncoder.matches(request.password(), user.getPassword());
        }
        if (request.securityPin() != null && !request.securityPin().isBlank()) {
            return userSecurityPinService.verifySecurityPin(user.getId(), request.securityPin().trim());
        }
        if (request.googleIdToken() != null && !request.googleIdToken().isBlank()) {
            try {
                GoogleIdTokenVerifier.VerifiedIdentity identity =
                        googleIdTokenVerifier.verify(request.googleIdToken());
                return identity != null
                        && identity.email() != null
                        && user.getEmail() != null
                        && identity.email().equalsIgnoreCase(user.getEmail());
            } catch (Exception e) {
                log.warn("Google ID token verification failed during account deletion for userId={}: {}",
                        user.getId(), sanitizeForLog(e.getMessage()));
            }
        }
        return false;
    }

    /**
     * Proves the caller knows the existing PIN (or the account password) before it is replaced. Deliberately done
     * here, outside any transaction: a wrong PIN must keep its failed-attempt count, which a rollback would erase.
     */
    static void requireCurrentCredentialForPinChange(
            Long userId,
            SecurityPinRequest body,
            UserSecurityPinService userSecurityPinService) {
        String currentPin = body != null && body.currentPin() != null ? body.currentPin().trim() : "";
        String currentPassword = body != null ? body.currentPassword() : null;
        if (!currentPin.isEmpty()) {
            if (!SIX_DIGIT_PIN_PATTERN.matcher(currentPin).matches()) {
                throw new IllegalArgumentException("Current Security PIN must be exactly 6 numeric digits");
            }
            if (!userSecurityPinService.verifySecurityPin(userId, currentPin)) {
                throw new IllegalArgumentException("Current Security PIN is incorrect");
            }
            return;
        }
        if (currentPassword != null && !currentPassword.isEmpty()) {
            if (!userSecurityPinService.verifyAccountPassword(userId, currentPassword)) {
                throw new IllegalArgumentException("Current password is incorrect");
            }
            return;
        }
        throw new IllegalArgumentException(
                "Enter your current Security PIN (or your account password) to change your PIN");
    }

    static String requireValidPin(SecurityPinRequest body) {
        String pin = body != null ? body.pin() : null;
        if (pin == null || !SIX_DIGIT_PIN_PATTERN.matcher(pin.trim()).matches()) {
            throw new IllegalArgumentException("Security PIN must be exactly 6 numeric digits");
        }
        return pin.trim();
    }

    static String requireValidCurrency(UpdateCurrencyRequest body) {
        String rawCurrency = body != null ? body.currency() : null;
        String normalizedCurrency = rawCurrency != null ? rawCurrency.trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_ISO_4217_CODES.contains(normalizedCurrency)) {
            throw new IllegalArgumentException("Currency must be a valid 3-letter ISO 4217 code (e.g., USD, EUR, INR)");
        }
        return normalizedCurrency;
    }

    static URI parseSafeHttpsUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return null;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && !uri.getHost().isBlank()) {
                return uri;
            }
        } catch (IllegalArgumentException _) {
            return null;
        }
        return null;
    }

    static String sanitizeForLog(String value) {
        return LoggingUtils.sanitize(value, MAX_LOG_FIELD_LENGTH);
    }
}
