package com.example.expensetracker.domain.user.service.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * Unit tests for {@link UserRegistrationServiceImpl} covering input validation,
 * uniqueness checks, credential hashing, and ISO 4217 currency normalization.
 */
class UserRegistrationServiceImplTest {

    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;
    private UserRegistrationServiceImpl service;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        passwordEncoder = mock(PasswordEncoder.class);
        service = new UserRegistrationServiceImpl(userRepository, passwordEncoder);
    }

    @Test
    void registerUserRejectsNullAndBlankRequiredFields() {
        assertThrows(IllegalArgumentException.class, () -> service.registerUser(null));

        User noEmail = new User();
        noEmail.setEmail("  ");
        noEmail.setPassword("secret123");
        assertThrows(IllegalArgumentException.class, () -> service.registerUser(noEmail));

        User noPassword = new User();
        noPassword.setEmail("a@example.com");
        noPassword.setPassword("");
        assertThrows(IllegalArgumentException.class, () -> service.registerUser(noPassword));
    }

    @Test
    void registerUserRejectsDuplicateEmailAndUsernameIgnoringCaseAndWhitespace() {
        User dupEmail = new User();
        dupEmail.setEmail("  Taken@Example.com ");
        dupEmail.setPassword("secret123");
        when(userRepository.findByEmailIgnoreCase("Taken@Example.com")).thenReturn(Optional.of(new User()));

        assertThrows(IllegalArgumentException.class, () -> service.registerUser(dupEmail));
        verify(userRepository, never()).save(any());

        User dupUser = new User();
        dupUser.setEmail("new@example.com");
        dupUser.setUsername("  Yoge  ");
        dupUser.setPassword("secret123");
        when(userRepository.findByEmailIgnoreCase("new@example.com")).thenReturn(Optional.empty());
        when(userRepository.findByUsernameIgnoreCase("Yoge")).thenReturn(Optional.of(new User()));

        assertThrows(IllegalArgumentException.class, () -> service.registerUser(dupUser));
        verify(userRepository, never()).save(any());
    }

    @Test
    void registerUserNormalizesCredentialsDefaultsCurrencyAndHashesPin() {
        User user = new User();
        user.setEmail("  alice@example.com  ");
        user.setUsername("  alice  ");
        user.setPassword("raw-password");
        user.setSecurityPinHash("  123456 ");
        user.setCurrency("  ");
        user.setEnabled(false);

        when(userRepository.findByEmailIgnoreCase("alice@example.com")).thenReturn(Optional.empty());
        when(userRepository.findByUsernameIgnoreCase("alice")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("raw-password")).thenReturn("enc-password");
        when(passwordEncoder.encode("123456")).thenReturn("enc-pin");
        when(userRepository.save(user)).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(42L);
            return u;
        });

        User saved = service.registerUser(user);

        assertEquals(42L, saved.getId());
        assertEquals("alice@example.com", saved.getEmail());
        assertEquals("alice", saved.getUsername());
        assertEquals("enc-password", saved.getPassword());
        assertEquals("enc-pin", saved.getSecurityPinHash());
        assertEquals("INR", saved.getCurrency());
        assertTrue(saved.isEnabled());
    }

    @Test
    void registerUserUppercasesValidCurrencyAndRejectsInvalidIsoCodes() {
        User valid = new User();
        valid.setEmail("bob@example.com");
        valid.setPassword("pw");
        valid.setCurrency(" usd ");
        when(userRepository.findByEmailIgnoreCase("bob@example.com")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("pw")).thenReturn("enc-pw");
        when(userRepository.save(valid)).thenReturn(valid);

        assertEquals("USD", service.registerUser(valid).getCurrency());

        User badLen = new User();
        badLen.setEmail("c@example.com");
        badLen.setPassword("pw");
        badLen.setCurrency("US");
        when(userRepository.findByEmailIgnoreCase("c@example.com")).thenReturn(Optional.empty());
        assertThrows(IllegalArgumentException.class, () -> service.registerUser(badLen));

        User badChars = new User();
        badChars.setEmail("d@example.com");
        badChars.setPassword("pw");
        badChars.setCurrency("12A");
        when(userRepository.findByEmailIgnoreCase("d@example.com")).thenReturn(Optional.empty());
        assertThrows(IllegalArgumentException.class, () -> service.registerUser(badChars));
    }

    @Test
    void existenceChecksHandleNullAndTrimInput() {
        assertFalse(service.userExistsByEmail(null));
        assertFalse(service.userExistsByUsername(null));
        when(userRepository.existsByEmailIgnoreCase("x@example.com")).thenReturn(true);
        when(userRepository.existsByUsernameIgnoreCase("hero")).thenReturn(true);

        assertTrue(service.userExistsByEmail("  x@example.com "));
        assertTrue(service.userExistsByUsername("  hero "));
    }
}
