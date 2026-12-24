package com.example.expensetracker.domain.user.service;


import com.example.expensetracker.domain.user.service.auth.AuthEmailServiceImpl;
import com.example.expensetracker.domain.user.service.auth.OtpDeliveryListener;
import com.example.expensetracker.domain.user.service.recovery.PasswordResetServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.MailSendException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import java.time.LocalDateTime;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.example.expensetracker.domain.user.model.PasswordResetOtp;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.PasswordResetOtpRepository;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;




@ExtendWith(MockitoExtension.class)
class PasswordResetServiceImplTest {

    @Mock private UserRepository userRepository;
    @Mock private PasswordResetOtpRepository otpRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private ObjectProvider<JavaMailSender> mailSenderProvider;
    @Mock private ObjectProvider<OtpDeliveryListener> otpDeliveryListenerProvider;

    private PasswordResetServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new PasswordResetServiceImpl(
                userRepository,
                otpRepository,
                passwordEncoder,
                mailSenderProvider,
                otpDeliveryListenerProvider
        );
    }

    @Test
    @DisplayName("requestReset throws when email is blank or missing")
    void requestReset_blankEmail_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.requestReset("  "));
        assertThrows(IllegalArgumentException.class, () -> service.requestReset(null));
        verify(otpRepository, never()).save(any());
    }

    @Test
    @DisplayName("requestReset silently returns without saving OTP when user not found (anti-enumeration)")
    void requestReset_userNotFound_silentlyReturns() {
        when(userRepository.findByEmailIgnoreCase("unknown@example.com")).thenReturn(Optional.empty());

        assertDoesNotThrow(() -> service.requestReset("unknown@example.com"));
        verify(otpRepository, never()).save(any());
        verify(mailSenderProvider, never()).getIfAvailable();
    }

    @Test
    @DisplayName("requestReset creates new OTP and invalidates existing unused OTP")
    void requestReset_success() {
        User user = new User();
        user.setEmail("user@example.com");
        when(userRepository.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));

        PasswordResetOtp oldOtp = new PasswordResetOtp();
        oldOtp.setUsed(false);
        when(otpRepository.findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(
                "user@example.com", "PASSWORD_RESET"))
                .thenReturn(Optional.of(oldOtp));
        when(passwordEncoder.encode(anyString())).thenReturn("hashedOtp");

        service.requestReset("user@example.com");

        assertTrue(oldOtp.isUsed());
        verify(otpRepository, times(2)).save(any(PasswordResetOtp.class));
    }

    @Test
    @DisplayName("resetPassword authorizes reset via 6-digit Security PIN")
    void resetPassword_viaSecurityPin_success() {
        User user = new User();
        user.setEmail("user@example.com");
        user.setSecurityPinHash("hashedPin");

        when(userRepository.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("123456", "hashedPin")).thenReturn(true);
        when(passwordEncoder.encode("NewSecretPassword")).thenReturn("newHashedPassword");

        service.resetPassword("user@example.com", "123456", "NewSecretPassword");

        assertEquals("newHashedPassword", user.getPassword());
        assertEquals(0, user.getFailedPinAttempts());
        assertNull(user.getPinLockedUntil());
        verify(userRepository).save(user);
    }

    @Test
    @DisplayName("resetPassword authorizes reset via valid Email OTP")
    void resetPassword_viaEmailOtp_success() {
        User user = new User();
        user.setEmail("user@example.com");
        user.setSecurityPinHash("differentPinHash");

        when(userRepository.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("654321", "differentPinHash")).thenReturn(false);

        PasswordResetOtp otpRecord = new PasswordResetOtp();
        otpRecord.setEmail("user@example.com");
        otpRecord.setOtpHash("hashedOtp");
        otpRecord.setExpiresAt(LocalDateTime.now().plusMinutes(5));
        otpRecord.setAttempts(0);
        otpRecord.setUsed(false);

        when(otpRepository.findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc(
                "user@example.com", "PASSWORD_RESET"))
                .thenReturn(Optional.of(otpRecord));
        when(passwordEncoder.matches("654321", "hashedOtp")).thenReturn(true);
        when(passwordEncoder.encode("NewPassword123")).thenReturn("newHashedPassword");

        service.resetPassword("user@example.com", "654321", "NewPassword123");

        assertTrue(otpRecord.isUsed());
        assertEquals("newHashedPassword", user.getPassword());
        verify(otpRepository).save(otpRecord);
        verify(userRepository).save(user);
    }

    @Test
    @DisplayName("resetPassword rejects deprecated BYPASS token")
    void resetPassword_rejectsBypassToken() {
        assertThrows(BadCredentialsException.class, () ->
                service.resetPassword("user@example.com", "BYPASS", "Password123")
        );
        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("resetPassword blocks attempt when account is temporarily locked")
    void resetPassword_accountLocked_throwsBadCredentialsException() {
        User user = new User();
        user.setEmail("user@example.com");
        user.setPinLockedUntil(LocalDateTime.now().plusMinutes(10));

        when(userRepository.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));

        BadCredentialsException ex = assertThrows(BadCredentialsException.class, () ->
                service.resetPassword("user@example.com", "123456", "Password123")
        );

        assertTrue(ex.getMessage().contains("temporarily locked"));
        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("sendSignupOtp skips when email is already registered")
    void sendSignupOtp_alreadyRegistered_returnsFalse() {
        when(userRepository.existsByEmailIgnoreCase("user@example.com")).thenReturn(true);

        boolean sent = service.sendSignupOtp("user@example.com", "Existing User");

        assertFalse(sent);
        verify(otpRepository, never()).save(any());
    }

    @Test
    @DisplayName("sendSignupOtp creates OTP for new user")
    void sendSignupOtp_newUser_returnsTrue() {
        when(userRepository.existsByEmailIgnoreCase("new@example.com")).thenReturn(false);
        when(otpRepository.findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc("new@example.com", "SIGNUP"))
                .thenReturn(Optional.empty());
        when(passwordEncoder.encode(anyString())).thenReturn("hashedOtp");

        boolean sent = service.sendSignupOtp("new@example.com", "New User");

        assertTrue(sent);
        verify(otpRepository).save(any(PasswordResetOtp.class));
    }

    @Test
    @DisplayName("requestReset: mail sender failure screams EmailDeliveryException")
    void requestReset_mailSenderFailure_throwsEmailDeliveryException() {
        AuthEmailServiceImpl emailService = (AuthEmailServiceImpl)
                org.springframework.test.util.ReflectionTestUtils.getField(service, "authEmailService");
        emailService.setMailEnabled(true);
        emailService.setConfiguredMailHost("smtp.example.com");

        User user = new User();
        user.setEmail("user@example.com");
        when(userRepository.findByEmailIgnoreCase("user@example.com")).thenReturn(Optional.of(user));

        JavaMailSender mailSender = mock(JavaMailSender.class);
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        jakarta.mail.internet.MimeMessage mimeMessage = mock(jakarta.mail.internet.MimeMessage.class);
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);
        doThrow(new MailSendException("SMTP failure")).when(mailSender)
                .send(any(jakarta.mail.internet.MimeMessage.class));

        assertThrows(EmailDeliveryException.class, () -> service.requestReset("user@example.com"));
    }

    @Test
    @DisplayName("sendSignupOtp: blank or null email screams IllegalArgumentException")
    void sendSignupOtp_blankOrNullEmail_throwsException() {
        assertThrows(IllegalArgumentException.class, () -> service.sendSignupOtp(null, "Test"));
        assertThrows(IllegalArgumentException.class, () -> service.sendSignupOtp("   ", "Test"));
    }

    @Test
    @DisplayName("sendSignupOtp: mail sender failure screams EmailDeliveryException")
    void sendSignupOtp_mailSenderFailure_throwsEmailDeliveryException() {
        AuthEmailServiceImpl emailService = (AuthEmailServiceImpl)
                org.springframework.test.util.ReflectionTestUtils.getField(service, "authEmailService");
        emailService.setMailEnabled(true);
        emailService.setConfiguredMailHost("smtp.example.com");

        when(userRepository.existsByEmailIgnoreCase("new@example.com")).thenReturn(false);
        JavaMailSender mailSender = mock(JavaMailSender.class);
        when(mailSenderProvider.getIfAvailable()).thenReturn(mailSender);
        jakarta.mail.internet.MimeMessage mimeMessage = mock(jakarta.mail.internet.MimeMessage.class);
        when(mailSender.createMimeMessage()).thenReturn(mimeMessage);
        doThrow(new MailSendException("SMTP failure")).when(mailSender)
                .send(any(jakarta.mail.internet.MimeMessage.class));

        assertThrows(EmailDeliveryException.class, () -> service.sendSignupOtp("new@example.com", "New User"));
    }

    @Test
    @DisplayName("resetPassword: password shorter than 6 chars screams IllegalArgumentException")
    void resetPassword_shortPassword_throwsException() {
        assertThrows(IllegalArgumentException.class, () ->
                service.resetPassword("user@example.com", "123456", "12345"));
        assertThrows(IllegalArgumentException.class, () ->
                service.resetPassword("user@example.com", "123456", null));
    }

    @Test
    @DisplayName("resetPasswordForVerifiedUser: stores the encoded password, clears lockout and retires a pending reset code")
    void resetPasswordForVerifiedUser_appliesPasswordAndClearsRecoveryState() {
        User user = new User();
        user.setEmail("user@example.com");
        user.setFailedPinAttempts(3);
        user.setPinLockedUntil(LocalDateTime.now().minusMinutes(1));
        PasswordResetOtp pending = new PasswordResetOtp();
        pending.setUsed(false);
        when(otpRepository.findFirstByEmailAndPurposeAndUsedFalseOrderByCreatedAtDesc("user@example.com", "PASSWORD_RESET"))
                .thenReturn(Optional.of(pending));
        when(passwordEncoder.encode("brandNewSecret")).thenReturn("encoded");

        service.resetPasswordForVerifiedUser(user, "brandNewSecret");

        assertEquals("encoded", user.getPassword());
        assertEquals(0, user.getFailedPinAttempts());
        assertNull(user.getPinLockedUntil());
        assertTrue(pending.isUsed());
        verify(otpRepository).save(pending);
        verify(userRepository).save(user);
    }

    @Test
    @DisplayName("resetPasswordForVerifiedUser: applies the same minimum length as the code-based reset")
    void resetPasswordForVerifiedUser_rejectsShortPassword() {
        User user = new User();
        user.setEmail("user@example.com");

        assertThrows(IllegalArgumentException.class, () -> service.resetPasswordForVerifiedUser(user, "12345"));
        assertThrows(IllegalArgumentException.class, () -> service.resetPasswordForVerifiedUser(user, " "));
        assertThrows(IllegalArgumentException.class, () -> service.resetPasswordForVerifiedUser(null, "validPassword"));

        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("resetPassword and resetPasswordForVerifiedUser reject passwords exceeding 72 UTF-8 bytes")
    void rejectsOversizedPasswords() {
        String tooLongAscii = "a".repeat(73);
        User user = new User();
        user.setEmail("user@example.com");

        assertThrows(IllegalArgumentException.class,
                () -> service.resetPassword("user@example.com", "123456", tooLongAscii));
        assertThrows(IllegalArgumentException.class,
                () -> service.resetPasswordForVerifiedUser(user, tooLongAscii));
        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("Oversized verification codes are rejected cleanly without passing huge input to PasswordEncoder")
    void rejectsOversizedOtpCodes() {
        String hugeOtp = "9".repeat(128);

        assertThrows(BadCredentialsException.class,
                () -> service.resetPassword("user@example.com", hugeOtp, "ValidPassword123"));
        assertThrows(BadCredentialsException.class,
                () -> service.verifySignupOtp("user@example.com", hugeOtp));
        verify(passwordEncoder, never()).matches(eq(hugeOtp), any());
    }

    @Test
    @DisplayName("requestReset burns a dummy hash operation for unknown emails to equalize timing")
    void requestReset_unknownEmail_burnsDummyHash() {
        when(userRepository.findByEmailIgnoreCase("ghost@example.com")).thenReturn(Optional.empty());

        service.requestReset("ghost@example.com");

        verify(passwordEncoder).matches(eq("000000"), any());
        verify(otpRepository, never()).save(any());
    }

    @Test
    @DisplayName("Injected UTC Clock deterministically controls OTP expiry and tokensValidAfter")
    @SuppressWarnings("unchecked")
    void injectedUtcClockControlsTimestamps() {
        java.time.Instant fixedInstant = java.time.Instant.parse("2026-12-20T12:00:00Z");
        java.time.Clock fixedClock = java.time.Clock.fixed(fixedInstant, java.time.ZoneOffset.UTC);
        com.example.expensetracker.domain.user.service.auth.AuthEmailService emailService =
                mock(com.example.expensetracker.domain.user.service.auth.AuthEmailService.class);
        ObjectProvider<java.time.Clock> clockProvider = mock(ObjectProvider.class);
        when(clockProvider.getIfAvailable(any())).thenReturn(fixedClock);

        PasswordResetServiceImpl clockedService = new PasswordResetServiceImpl(
                userRepository, otpRepository, passwordEncoder, emailService, clockProvider);

        User user = new User();
        user.setEmail("clock@example.com");
        when(passwordEncoder.encode("ValidPassword123")).thenReturn("ENC");

        clockedService.resetPasswordForVerifiedUser(user, "ValidPassword123");

        assertEquals(fixedInstant, user.getTokensValidAfter());
        verify(otpRepository).markAllUnusedAsUsed("clock@example.com", "PASSWORD_RESET");
    }
}
