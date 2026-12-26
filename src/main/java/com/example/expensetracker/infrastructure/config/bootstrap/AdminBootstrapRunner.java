package com.example.expensetracker.infrastructure.config.bootstrap;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.PostRestoreHook;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Provisions or elevates the initial {@code ROLE_SUPER_ADMIN} account at startup
 * and after database restores when explicitly configured.
 */
@Slf4j
@Component
@Order(10)
public class AdminBootstrapRunner implements CommandLineRunner, PostRestoreHook {

    static final int MIN_PASSWORD_LENGTH = 12;
    static final int MAX_PASSWORD_BYTES = 72;
    private static final Pattern SIX_DIGIT_PIN = Pattern.compile("^\\d{6}$");

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AdminBootstrapProperties properties;
    private final Clock clock;

    @Autowired
    public AdminBootstrapRunner(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            ObjectProvider<AdminBootstrapProperties> propertiesProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                userRepository,
                passwordEncoder,
                propertiesProvider != null ? propertiesProvider.getIfAvailable() : null,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public AdminBootstrapRunner(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AdminBootstrapProperties properties) {
        this(userRepository, passwordEncoder, properties, Clock.systemUTC());
    }

    AdminBootstrapRunner(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            AdminBootstrapProperties properties,
            Clock clock) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.properties = (properties != null)
                ? properties
                : new AdminBootstrapProperties(true, "", "", "", "");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    @Transactional
    public void onDatabaseRestored() {
        bootstrapAdmin();
    }

    @Override
    @Transactional
    public void run(String... args) {
        bootstrapAdmin();
    }

    private void bootstrapAdmin() {
        if (!properties.enabled() || properties.email() == null || properties.email().isBlank()) {
            log.info("Admin bootstrapping is disabled or email is not specified");
            return;
        }

        String targetEmail = properties.email().trim().toLowerCase(Locale.ROOT);
        String maskedEmail = LoggingUtils.maskEmail(targetEmail);

        userRepository.findByEmailIgnoreCase(targetEmail).ifPresentOrElse(existing -> {
            log.info("Ensuring user '{}' is assigned ROLE_SUPER_ADMIN clearance", maskedEmail);
            boolean modified = false;
            if (existing.getRole() != Role.ROLE_SUPER_ADMIN) {
                existing.setRole(Role.ROLE_SUPER_ADMIN);
                modified = true;
            }
            if (existing.isAccountLocked()) {
                existing.setAccountLocked(false);
                modified = true;
            }
            if (!existing.isEnabled()) {
                existing.setEnabled(true);
                modified = true;
            }
            if (modified) {
                userRepository.save(existing);
                log.info("Successfully elevated '{}' to ROLE_SUPER_ADMIN", maskedEmail);
            }
        }, () -> createBootstrapAdmin(targetEmail, maskedEmail));
    }

    private void createBootstrapAdmin(String targetEmail, String maskedEmail) {
        String rawPass = properties.password();
        if (rawPass == null || rawPass.isBlank()) {
            log.warn("Not creating bootstrap Super Administrator for {}: no password is configured "
                    + "(set app.admin.bootstrap.password / ADMIN_PASSWORD).", maskedEmail);
            return;
        }
        if (rawPass.length() < MIN_PASSWORD_LENGTH
                || rawPass.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            log.warn("Not creating bootstrap Super Administrator for {}: password must be at least {} "
                    + "characters and at most {} UTF-8 bytes.",
                    maskedEmail, MIN_PASSWORD_LENGTH, MAX_PASSWORD_BYTES);
            return;
        }

        String fallbackUser = (properties.username() != null && !properties.username().isBlank())
                ? properties.username().trim()
                : "admin";
        if (userRepository.existsByUsernameIgnoreCase(fallbackUser)) {
            log.warn("Skipping bootstrap Super Administrator creation for {}: username '{}' is already taken.",
                    maskedEmail, fallbackUser);
            return;
        }

        log.info("Bootstrapping default Super Administrator: email={}, username={}", maskedEmail, fallbackUser);

        User bootstrapAdmin = User.builder()
                .name("Super Administrator")
                .email(targetEmail)
                .username(fallbackUser)
                .password(passwordEncoder.encode(rawPass))
                .role(Role.ROLE_SUPER_ADMIN)
                .enabled(true)
                .accountLocked(false)
                .failedPinAttempts(0)
                .createdAt(LocalDateTime.now(clock))
                .build();

        String configuredPin = properties.pin() != null ? properties.pin().trim() : "";
        if (!configuredPin.isEmpty()) {
            if (SIX_DIGIT_PIN.matcher(configuredPin).matches()) {
                bootstrapAdmin.setSecurityPinHash(passwordEncoder.encode(configuredPin));
            } else {
                log.warn("Ignoring invalid bootstrap Security PIN for {}: PIN must be exactly 6 digits.",
                        maskedEmail);
            }
        }

        userRepository.save(bootstrapAdmin);
        log.info("Default Super Administrator account provisioned successfully: email={}", maskedEmail);
    }
}
