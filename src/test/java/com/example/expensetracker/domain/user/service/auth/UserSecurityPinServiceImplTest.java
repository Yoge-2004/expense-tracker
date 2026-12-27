package com.example.expensetracker.domain.user.service.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Unit tests for {@link UserSecurityPinServiceImpl} covering PIN validation,
 * password verification, row-locked brute-force counting, and lockout expiry.
 */
class UserSecurityPinServiceImplTest {

    private static final Instant FIXED_INSTANT = Instant.parse("2026-06-01T12:00:00Z");
    private static final LocalDateTime NOW = LocalDateTime.ofInstant(FIXED_INSTANT, ZoneOffset.UTC);

    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;
    private UserSecurityPinServiceImpl service;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        passwordEncoder = mock(PasswordEncoder.class);
        service = new UserSecurityPinServiceImpl(
                userRepository, passwordEncoder, Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC));
    }

    @Test
    void updateSecurityPinValidatesInputsHashesAndClearsLockout() {
        assertThrows(IllegalArgumentException.class, () -> service.updateSecurityPin(null, "123456"));
        assertThrows(IllegalArgumentException.class, () -> service.updateSecurityPin(1L, null));
        assertThrows(IllegalArgumentException.class, () -> service.updateSecurityPin(1L, "12345"));
        assertThrows(IllegalArgumentException.class, () -> service.updateSecurityPin(1L, "1234567"));
        assertThrows(IllegalArgumentException.class, () -> service.updateSecurityPin(1L, "12a456"));

        when(userRepository.findById(99L)).thenReturn(Optional.empty());
        assertThrows(IllegalArgumentException.class, () -> service.updateSecurityPin(99L, "123456"));

        User user = new User();
        user.setFailedPinAttempts(4);
        user.setPinLockedUntil(NOW.plusMinutes(10));
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("654321")).thenReturn("hashed-pin");

        service.updateSecurityPin(1L, "654321");

        assertEquals("hashed-pin", user.getSecurityPinHash());
        assertEquals(0, user.getFailedPinAttempts());
        assertNull(user.getPinLockedUntil());
        verify(userRepository).save(user);
    }

    @Test
    void hasSecurityPinAndVerifyAccountPasswordGuardNullAndBlankInputs() {
        assertFalse(service.hasSecurityPin(null));
        assertFalse(service.verifyAccountPassword(null, "pw"));
        assertFalse(service.verifyAccountPassword(1L, null));
        assertFalse(service.verifyAccountPassword(1L, ""));
        verify(userRepository, never()).findById(any());

        User user = new User();
        user.setPassword("   ");
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        assertFalse(service.hasSecurityPin(1L));
        assertFalse(service.verifyAccountPassword(1L, "pw"));

        user.setSecurityPinHash("pin-hash");
        user.setPassword("pw-hash");
        when(passwordEncoder.matches("pw", "pw-hash")).thenReturn(true);
        assertTrue(service.hasSecurityPin(1L));
        assertTrue(service.verifyAccountPassword(1L, "pw"));
    }

    @Test
    void verifySecurityPinLocksOnFifthFailureAndBlocksWhileLocked() {
        assertThrows(IllegalArgumentException.class, () -> service.verifySecurityPin(null, "123456"));
        assertThrows(IllegalArgumentException.class, () -> service.verifySecurityPin(1L, "12ab56"));

        User user = new User();
        user.setSecurityPinHash("pin-hash");
        user.setFailedPinAttempts(3);
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("000000", "pin-hash")).thenReturn(false);

        assertFalse(service.verifySecurityPin(1L, "000000"));
        assertEquals(4, user.getFailedPinAttempts());
        assertNull(user.getPinLockedUntil());

        assertFalse(service.verifySecurityPin(1L, "000000"));
        assertEquals(5, user.getFailedPinAttempts());
        assertEquals(NOW.plusMinutes(15), user.getPinLockedUntil());

        assertThrows(IllegalStateException.class, () -> service.verifySecurityPin(1L, "000000"));
    }

    @Test
    void verifySecurityPinClearsExpiredLockAndRejectsMissingPin() {
        User user = new User();
        user.setSecurityPinHash("pin-hash");
        user.setFailedPinAttempts(5);
        user.setPinLockedUntil(NOW.minusSeconds(1));
        when(userRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("123456", "pin-hash")).thenReturn(true);

        assertTrue(service.verifySecurityPin(1L, "123456"));
        assertEquals(0, user.getFailedPinAttempts());
        assertNull(user.getPinLockedUntil());

        User noPin = new User();
        noPin.setSecurityPinHash(" ");
        when(userRepository.findByIdForUpdate(2L)).thenReturn(Optional.of(noPin));
        assertThrows(IllegalStateException.class, () -> service.verifySecurityPin(2L, "123456"));
    }
}
