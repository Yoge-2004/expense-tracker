package com.example.expensetracker.infrastructure.config.bootstrap;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.security.crypto.password.PasswordEncoder;

@DisplayName("AdminBootstrapRunner")
class AdminBootstrapRunnerTest {

    private UserRepository userRepository;
    private PasswordEncoder passwordEncoder;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        passwordEncoder = mock(PasswordEncoder.class);
        when(passwordEncoder.encode(any())).thenAnswer(inv -> "enc:" + inv.getArgument(0));
        when(userRepository.findByEmailIgnoreCase(any())).thenReturn(Optional.empty());
        when(userRepository.existsByUsernameIgnoreCase(any())).thenReturn(false);
    }

    private AdminBootstrapRunner runnerWith(String password) {
        return new AdminBootstrapRunner(userRepository, passwordEncoder,
                new AdminBootstrapProperties(true, "owner@example.com", "owner", password, ""));
    }

    @Test
    @DisplayName("never creates a Super Admin with a built-in default password")
    void blankPasswordCreatesNoAccount() {
        runnerWith("").run();
        runnerWith(null).run();
        runnerWith("   ").run();

        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("rejects weak (< 12 chars) and oversized (> 72 bytes) bootstrap passwords")
    void weakOrOversizedPasswordCreatesNoAccount() {
        runnerWith("Short123!").run();
        runnerWith("A".repeat(73)).run();

        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("creates the Super Admin with configured password, valid 6-digit PIN, and injected UTC Clock")
    void configuredPasswordAndValidPinAreUsed() {
        Instant fixed = Instant.parse("2026-12-20T15:30:00Z");
        Clock fixedClock = Clock.fixed(fixed, ZoneOffset.UTC);
        AdminBootstrapRunner runner = new AdminBootstrapRunner(
                userRepository,
                passwordEncoder,
                new AdminBootstrapProperties(true, "owner@example.com", "owner", "S3cure-Passw0rd!", "654321"),
                fixedClock);

        runner.run();

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertEquals(Role.ROLE_SUPER_ADMIN, saved.getValue().getRole());
        assertEquals("enc:S3cure-Passw0rd!", saved.getValue().getPassword());
        assertEquals("enc:654321", saved.getValue().getSecurityPinHash());
        assertEquals("owner@example.com", saved.getValue().getEmail());
        assertEquals(LocalDateTime.ofInstant(fixed, ZoneOffset.UTC), saved.getValue().getCreatedAt());
    }

    @Test
    @DisplayName("ignores malformed bootstrap PIN without failing account provisioning")
    void malformedPinIsIgnored() {
        AdminBootstrapRunner runner = new AdminBootstrapRunner(
                userRepository,
                passwordEncoder,
                new AdminBootstrapProperties(true, "owner@example.com", "owner", "S3cure-Passw0rd!", "abc12"));

        runner.run();

        ArgumentCaptor<User> saved = ArgumentCaptor.forClass(User.class);
        verify(userRepository).save(saved.capture());
        assertNull(saved.getValue().getSecurityPinHash());
    }

    @Test
    @DisplayName("skips creation cleanly when configured username is already taken")
    void usernameCollisionSkipsCreationGracefully() {
        when(userRepository.existsByUsernameIgnoreCase("owner")).thenReturn(true);

        runnerWith("S3cure-Passw0rd!").run();

        verify(userRepository, never()).save(any());
    }

    @Test
    @DisplayName("elevates, unlocks, and enables existing user on startup or database restore")
    void elevatesAndUnlocksExistingUser() {
        User existing = User.builder()
                .email("owner@example.com")
                .role(Role.ROLE_USER)
                .accountLocked(true)
                .enabled(false)
                .build();
        when(userRepository.findByEmailIgnoreCase("owner@example.com")).thenReturn(Optional.of(existing));

        runnerWith("").onDatabaseRestored();

        assertEquals(Role.ROLE_SUPER_ADMIN, existing.getRole());
        assertFalse(existing.isAccountLocked());
        assertTrue(existing.isEnabled());
        verify(userRepository).save(existing);
    }

    @Test
    @DisplayName("does nothing when bootstrap is disabled or email is blank")
    void disabledOrBlankEmailDoesNothing() {
        new AdminBootstrapRunner(userRepository, passwordEncoder,
                new AdminBootstrapProperties(false, "owner@example.com", "owner", "S3cure-Passw0rd!", "")).run();
        new AdminBootstrapRunner(userRepository, passwordEncoder,
                new AdminBootstrapProperties(true, "   ", "owner", "S3cure-Passw0rd!", "")).run();

        verifyNoInteractions(userRepository);
    }

    @Test
    @DisplayName("AdminBootstrapProperties#toString() redacts password and pin and masks email")
    void propertiesToStringRedactsSecrets() {
        AdminBootstrapProperties props = new AdminBootstrapProperties(
                true, "superadmin@example.com", "admin", "TopSecretPassw0rd!", "987654");

        String rendered = props.toString();

        assertFalse(rendered.contains("TopSecretPassw0rd!"));
        assertFalse(rendered.contains("987654"));
        assertFalse(rendered.contains("superadmin@example.com"));
        assertTrue(rendered.contains("password=[REDACTED]"));
        assertTrue(rendered.contains("pin=[REDACTED]"));
    }
}
