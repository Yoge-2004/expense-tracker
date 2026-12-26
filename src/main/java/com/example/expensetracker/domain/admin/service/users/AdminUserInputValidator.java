package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Stateless input validation, sanitization, and DTO mapping helpers
 * for administrative user management operations.
 */
final class AdminUserInputValidator {

    private static final int MIN_PASSWORD_LENGTH = 8;
    private static final int MAX_PASSWORD_BYTES = 72;
    private static final Pattern SIX_DIGIT_PIN_PATTERN = Pattern.compile("^\\d{6}$");

    private AdminUserInputValidator() {
    }

    static String requireNonBlank(String value, String fieldLabel) {
        if (value == null || value.isBlank()) {
            throw new BadRequestException(fieldLabel + " is required");
        }
        return value.trim();
    }

    static String requireValidEmail(String rawEmail) {
        String email = requireNonBlank(rawEmail, "Email").toLowerCase(Locale.ROOT);
        int at = email.indexOf('@');
        if (at <= 0 || at == email.length() - 1 || email.indexOf('@', at + 1) >= 0) {
            throw new BadRequestException("Valid email address is required");
        }
        return email;
    }

    static void validatePassword(String password, String fieldLabel) {
        if (password == null || password.isBlank() || password.length() < MIN_PASSWORD_LENGTH) {
            throw new BadRequestException(fieldLabel + " must be at least " + MIN_PASSWORD_LENGTH + " characters long");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            throw new BadRequestException(fieldLabel + " must not exceed " + MAX_PASSWORD_BYTES + " UTF-8 bytes");
        }
    }

    static void validateOptionalPin(String pin) {
        if (pin != null && !pin.isBlank() && !SIX_DIGIT_PIN_PATTERN.matcher(pin).matches()) {
            throw new BadRequestException("Security PIN must be a 6-digit numeric string");
        }
    }

    static String sanitizeAuditReason(String reason) {
        if (reason == null || reason.isBlank()) {
            return "N/A";
        }
        return LoggingUtils.sanitize(reason.trim());
    }

    static String actorLabel(User actor) {
        return actor.getUsername() != null ? actor.getUsername() : actor.getEmail();
    }

    static String roleName(Role role) {
        return role != null ? role.name() : Role.ROLE_USER.name();
    }

    static AdminUserDto toAdminUserDto(User user, long expenseCount) {
        return new AdminUserDto(
                user.getId(),
                user.getName(),
                user.getUsername(),
                user.getEmail(),
                roleName(user.getRole()),
                user.isEnabled(),
                user.isAccountLocked(),
                user.getCurrency(),
                user.getCreatedAt(),
                expenseCount
        );
    }
}
