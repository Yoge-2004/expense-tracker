package com.example.expensetracker.infrastructure.config.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import java.util.Objects;

/**
 * Configuration class that exposes core Spring Security beans.
 *
 * <p>This class registers the {@link PasswordEncoder} and
 * {@link AuthenticationManager} as Spring-managed beans, making them available
 * for injection throughout the application — particularly in authentication
 * and user registration flows.</p>
 *
 * <p>{@link BCryptPasswordEncoder} is used as the password hashing strategy,
 * with a configurable work factor ({@code app.security.bcrypt.strength}, default {@code 10})
 * validated within BCrypt's supported {@code [4, 31]} range.</p>
 *
 * @author Yogeshwaran
 * @version 1.1
 * @see org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder
 * @see org.springframework.security.authentication.AuthenticationManager
 */
@Slf4j
@Configuration(proxyBeanMethods = false)
public class SecurityBeansConfig {

    static final int MIN_BCRYPT_STRENGTH = 4;
    static final int MAX_BCRYPT_STRENGTH = 31;
    static final int RECOMMENDED_MIN_STRENGTH = 10;
    static final int DEFAULT_BCRYPT_STRENGTH = 10;

    /**
     * Creates a {@link PasswordEncoder} bean using the BCrypt hashing algorithm.
     *
     * <p>BCrypt automatically handles salt generation and uses the configured work factor
     * ({@code app.security.bcrypt.strength}, default {@code 10}) so operators can increase
     * hashing cost as hardware improves without code changes, while preserving compatibility
     * with existing {@code $2a$}/{@code $2b$} hashes.</p>
     *
     * @param strength BCrypt log rounds in {@code [4, 31]}
     * @return a configured {@link BCryptPasswordEncoder} instance
     */
    @Bean
    public PasswordEncoder passwordEncoder(
            @Value("${app.security.bcrypt.strength:" + DEFAULT_BCRYPT_STRENGTH + "}") int strength) {
        if (strength < MIN_BCRYPT_STRENGTH || strength > MAX_BCRYPT_STRENGTH) {
            throw new IllegalArgumentException(
                    "BCrypt strength must be between " + MIN_BCRYPT_STRENGTH
                            + " and " + MAX_BCRYPT_STRENGTH + ", got: " + strength);
        }
        if (strength < RECOMMENDED_MIN_STRENGTH) {
            log.warn("BCrypt work factor {} is below the recommended minimum of {}; use only in non-production environments.",
                    strength, RECOMMENDED_MIN_STRENGTH);
        }
        return new BCryptPasswordEncoder(strength);
    }

    /**
     * Exposes the {@link AuthenticationManager} from Spring Security's
     * {@link AuthenticationConfiguration} as a Spring bean.
     *
     * <p>The {@code AuthenticationManager} is used in the authentication flow
     * (e.g., login) to delegate credential verification to the configured
     * {@link org.springframework.security.core.userdetails.UserDetailsService}
     * and {@link PasswordEncoder}.</p>
     *
     * @param config the {@link AuthenticationConfiguration} provided by Spring Security
     * @return the configured {@link AuthenticationManager}
     */
    @Bean
    public AuthenticationManager authenticationManager(
            AuthenticationConfiguration config) {
        Objects.requireNonNull(config, "AuthenticationConfiguration must not be null");
        return config.getAuthenticationManager();
    }
}
