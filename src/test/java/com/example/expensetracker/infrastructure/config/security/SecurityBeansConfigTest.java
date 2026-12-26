package com.example.expensetracker.infrastructure.config.security;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@DisplayName("SecurityBeansConfig")
class SecurityBeansConfigTest {

    private final SecurityBeansConfig config = new SecurityBeansConfig();

    @Test
    @DisplayName("SECBEAN-001: creates BCryptPasswordEncoder honoring configured strength and verifying hashes")
    void passwordEncoderHonorsConfiguredStrength() {
        PasswordEncoder encoder = config.passwordEncoder(10);
        assertInstanceOf(BCryptPasswordEncoder.class, encoder);

        String hash = encoder.encode("s3cur3P@ssword!");
        assertTrue(hash.startsWith("$2a$10$"), "expected BCrypt cost factor 10 hash, got: " + hash);
        assertTrue(encoder.matches("s3cur3P@ssword!", hash));
        assertFalse(encoder.matches("wrong-password", hash));

        // Verify higher strength encodes with the requested cost factor and still verifies older cost-10 hashes
        PasswordEncoder stronger = config.passwordEncoder(12);
        String strongerHash = stronger.encode("s3cur3P@ssword!");
        assertTrue(strongerHash.startsWith("$2a$12$"));
        assertTrue(stronger.matches("s3cur3P@ssword!", hash));
    }

    @Test
    @DisplayName("SECBEAN-001: rejects BCrypt strengths outside [4, 31]")
    void passwordEncoderRejectsOutOfRangeStrength() {
        assertThrows(IllegalArgumentException.class, () -> config.passwordEncoder(3));
        assertThrows(IllegalArgumentException.class, () -> config.passwordEncoder(0));
        assertThrows(IllegalArgumentException.class, () -> config.passwordEncoder(-1));
        assertThrows(IllegalArgumentException.class, () -> config.passwordEncoder(32));

        // Boundary minimum (4) is still accepted for fast non-prod test configs
        PasswordEncoder minEncoder = config.passwordEncoder(4);
        assertTrue(minEncoder.encode("test").startsWith("$2a$04$"));
    }

    @Test
    @DisplayName("SECBEAN-002: disables CGLIB proxyBeanMethods on @Configuration")
    void disablesProxyBeanMethods() {
        Configuration annotation = SecurityBeansConfig.class.getAnnotation(Configuration.class);
        assertNotNull(annotation);
        assertFalse(annotation.proxyBeanMethods());
    }

    @Test
    @DisplayName("SECBEAN-003: delegates authenticationManager and rejects null AuthenticationConfiguration")
    void delegatesAuthenticationManagerAndRejectsNull() {
        assertThrows(NullPointerException.class, () -> config.authenticationManager(null));

        AuthenticationConfiguration authConfig = mock(AuthenticationConfiguration.class);
        AuthenticationManager expected = mock(AuthenticationManager.class);
        when(authConfig.getAuthenticationManager()).thenReturn(expected);

        assertSame(expected, config.authenticationManager(authConfig));
    }
}
