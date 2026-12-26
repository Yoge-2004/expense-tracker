package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Boundary, UTF-8 byte-limit, injection, and DTO-mapping tests for {@link AdminUserInputValidator}.
 */
class AdminUserInputValidatorTest {

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "\t\n\r"})
    void requireNonBlankRejectsNullEmptyAndWhitespace(String input) {
        BadRequestException ex = assertThrows(BadRequestException.class,
                () -> AdminUserInputValidator.requireNonBlank(input, "Username"));
        assertTrue(ex.getMessage().contains("Username"));
    }

    @Test
    void requireNonBlankTrimsValidText() {
        assertEquals("alice", AdminUserInputValidator.requireNonBlank("  alice  ", "Username"));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "plainaddress", "@missinglocal.com", "missingdomain@", "two@@at.com", "a@b@c.com"})
    void requireValidEmailRejectsMalformedAddresses(String badEmail) {
        assertThrows(BadRequestException.class, () -> AdminUserInputValidator.requireValidEmail(badEmail));
    }

    @Test
    void requireValidEmailTrimsAndLowercasesInRootLocale() {
        assertEquals("user.name+tag@example.com",
                AdminUserInputValidator.requireValidEmail("  User.Name+TAG@Example.COM  "));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"        ", "1234567", "short"})
    void validatePasswordRejectsNullBlankOrTooShort(String badPassword) {
        assertThrows(BadRequestException.class,
                () -> AdminUserInputValidator.validatePassword(badPassword, "Password"));
    }

    @Test
    void validatePasswordEnforcesExact8CharAnd72Utf8ByteBoundaries() {
        // Exact 8-char and 72-byte ASCII boundaries
        assertDoesNotThrow(() -> AdminUserInputValidator.validatePassword("12345678", "Password"));
        assertDoesNotThrow(() -> AdminUserInputValidator.validatePassword("a".repeat(72), "Password"));
        assertThrows(BadRequestException.class,
                () -> AdminUserInputValidator.validatePassword("a".repeat(73), "Password"));

        // Multibyte UTF-8 boundary (BCrypt 72-byte truncation guard):
        // Each 4-byte emoji occupies 4 UTF-8 bytes; 18 * 4 = 72 bytes (valid), 19 * 4 = 76 bytes (must reject)
        String exact72BytesEmoji = "\uD83D\uDE00".repeat(18);
        String over72BytesEmoji = "\uD83D\uDE00".repeat(19);
        assertDoesNotThrow(() -> AdminUserInputValidator.validatePassword(exact72BytesEmoji, "Password"));
        assertThrows(BadRequestException.class,
                () -> AdminUserInputValidator.validatePassword(over72BytesEmoji, "Password"));
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "000000", "123456", "987654"})
    void validateOptionalPinAcceptsEmptyOrExactSixDigits(String pin) {
        assertDoesNotThrow(() -> AdminUserInputValidator.validateOptionalPin(pin));
    }

    @ParameterizedTest
    @ValueSource(strings = {"12345", "1234567", "12345a", " 123456", "123456 ", "12-3456", "abcdef"})
    void validateOptionalPinRejectsInvalidFormats(String badPin) {
        assertThrows(BadRequestException.class, () -> AdminUserInputValidator.validateOptionalPin(badPin));
    }

    @Test
    void sanitizeAuditReasonDefaultsBlankAndNeutralizesCrlfLogForging() {
        assertEquals("N/A", AdminUserInputValidator.sanitizeAuditReason(null));
        assertEquals("N/A", AdminUserInputValidator.sanitizeAuditReason(""));
        assertEquals("N/A", AdminUserInputValidator.sanitizeAuditReason("   \t  "));

        String sanitized = AdminUserInputValidator.sanitizeAuditReason("  fraud\r\nFORGED_ENTRY  ");
        assertFalse(sanitized.contains("\r"));
        assertFalse(sanitized.contains("\n"));
        assertTrue(sanitized.contains("fraud"));
    }

    @Test
    void actorLabelRoleNameAndDtoMappingHandleNullsCleanly() {
        LocalDateTime createdAt = LocalDateTime.of(2026, 12, 20, 10, 15);
        User withoutUsernameOrRole = User.builder()
                .id(42L)
                .name("Test User")
                .username(null)
                .email("u42@test.com")
                .role(null)
                .enabled(true)
                .accountLocked(true)
                .currency("INR")
                .createdAt(createdAt)
                .build();

        assertEquals("u42@test.com", AdminUserInputValidator.actorLabel(withoutUsernameOrRole));
        assertEquals("ROLE_USER", AdminUserInputValidator.roleName(null));
        assertEquals("ROLE_ADMIN", AdminUserInputValidator.roleName(Role.ROLE_ADMIN));

        AdminUserDto dto = AdminUserInputValidator.toAdminUserDto(withoutUsernameOrRole, 123L);
        assertEquals(42L, dto.id());
        assertEquals("Test User", dto.name());
        assertNull(dto.username());
        assertEquals("u42@test.com", dto.email());
        assertEquals("ROLE_USER", dto.role());
        assertTrue(dto.enabled());
        assertTrue(dto.accountLocked());
        assertEquals("INR", dto.currency());
        assertEquals(createdAt, dto.createdAt());
        assertEquals(123L, dto.expenseCount());
    }
}
