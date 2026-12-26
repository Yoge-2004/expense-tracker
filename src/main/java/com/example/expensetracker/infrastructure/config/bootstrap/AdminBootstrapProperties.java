package com.example.expensetracker.infrastructure.config.bootstrap;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Type-safe configuration properties record for initial admin account bootstrapping.
 */
@ConfigurationProperties(prefix = "app.admin.bootstrap")
public record AdminBootstrapProperties(
        boolean enabled,
        String email,
        String username,
        String password,
        String pin
) {
    public AdminBootstrapProperties {
        if (email == null) email = "";
        if (username == null) username = "";
        if (password == null) password = "";
        if (pin == null) pin = "";
    }

    @Override
    public String toString() {
        return "AdminBootstrapProperties[enabled=" + enabled
                + ", email=" + (email.isBlank() ? "[empty]" : LoggingUtils.maskEmail(email))
                + ", username=" + (username.isBlank() ? "[empty]" : username)
                + ", password=" + (password.isBlank() ? "[empty]" : "[REDACTED]")
                + ", pin=" + (pin.isBlank() ? "[empty]" : "[REDACTED]")
                + "]";
    }
}
