package com.example.expensetracker.infrastructure.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.resilience.PostRestoreHook;

import java.time.LocalDateTime;

/**
 * Boots the initial system administrator / super admin account at application startup
 * if configured, to ensure zero-lockout deployments.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
@Order(10)
public class AdminBootstrapRunner implements CommandLineRunner, PostRestoreHook {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AdminBootstrapProperties properties;

    @Autowired
    public AdminBootstrapRunner(UserRepository userRepository,
                                PasswordEncoder passwordEncoder,
                                @Autowired(required = false) AdminBootstrapProperties properties) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.properties = (properties != null)
                ? properties
                : new AdminBootstrapProperties(true, "", "", "", "");
    }

    @Override
    @Transactional
    public void onDatabaseRestored() {
        run();
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (!properties.enabled() || properties.email() == null || properties.email().isBlank()) {
            log.info("Admin bootstrapping is disabled or email is not specified");
            return;
        }

        String targetEmail = properties.email().trim().toLowerCase(java.util.Locale.ROOT);

        userRepository.findByEmailIgnoreCase(targetEmail).ifPresentOrElse(existing -> {
            log.info("Ensuring user '{}' is assigned ROLE_SUPER_ADMIN clearance", existing.getEmail());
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
                log.info("Successfully elevated '{}' to ROLE_SUPER_ADMIN", targetEmail);
            }
        }, () -> {
            String fallbackUser = (properties.username() != null && !properties.username().isBlank())
                    ? properties.username().trim()
                    : "admin";

            // There is deliberately no default password: a well-known credential on a ROLE_SUPER_ADMIN account
            // would be a standing backdoor on every fresh deployment that forgot to set ADMIN_PASSWORD.
            if (properties.password() == null || properties.password().isBlank()) {
                log.warn("Not creating the bootstrap Super Administrator for {}: no password is configured "
                        + "(set app.admin.bootstrap.password / ADMIN_PASSWORD). No default password is ever used.",
                        targetEmail);
                return;
            }
            String rawPass = properties.password();

            log.info("Bootstrapping default Super Administrator: email={}, username={}", targetEmail, fallbackUser);

            User bootstrapAdmin = User.builder()
                    .name("Super Administrator")
                    .email(targetEmail)
                    .username(fallbackUser)
                    .password(passwordEncoder.encode(rawPass))
                    .role(Role.ROLE_SUPER_ADMIN)
                    .enabled(true)
                    .accountLocked(false)
                    .failedPinAttempts(0)
                    .createdAt(LocalDateTime.now())
                    .build();

            if (properties.pin() != null && !properties.pin().isBlank()) {
                String trimmedPin = properties.pin().trim();
                if (!trimmedPin.matches("^[0-9]{6}$")) {
                    log.warn("Bootstrap Super Administrator PIN does not match recommended 6-digit numeric format");
                }
                bootstrapAdmin.setSecurityPinHash(passwordEncoder.encode(trimmedPin));
            }

            userRepository.save(bootstrapAdmin);
            log.info("Default Super Administrator account provisioned successfully: email={}", targetEmail);
        });
    }
}
