package com.example.expensetracker.infrastructure.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("SwaggerConfig")
class SwaggerConfigTest {

    private final SwaggerConfig config = new SwaggerConfig();

    @Test
    @DisplayName("SWAG-001 & SWAG-002: defaults to relative server only and honors configured API version")
    void defaultsToRelativeServerAndHonorsApiVersion() {
        OpenAPI api = config.expenseTrackerOpenAPI("2.4.0", false);

        assertEquals("Expense Tracker System API", api.getInfo().getTitle());
        assertEquals("2.4.0", api.getInfo().getVersion());
        assertEquals("Apache License 2.0", api.getInfo().getLicense().getName());
        assertEquals("https://github.com/Yoge-2004/expense-tracker", api.getExternalDocs().getUrl());

        assertEquals(1, api.getServers().size());
        assertEquals("/", api.getServers().getFirst().getUrl());

        // Blank/null version falls back safely to default 1.0.0
        assertEquals("1.0.0", config.expenseTrackerOpenAPI("   ", false).getInfo().getVersion());
        assertEquals("1.0.0", config.expenseTrackerOpenAPI(null, false).getInfo().getVersion());
    }

    @Test
    @DisplayName("SWAG-001: includes localhost server only when explicitly enabled")
    void includesLocalhostServerOnlyWhenEnabled() {
        OpenAPI api = config.expenseTrackerOpenAPI("1.0.0", true);

        assertEquals(2, api.getServers().size());
        assertEquals("/", api.getServers().get(0).getUrl());
        assertEquals("http://localhost:8080", api.getServers().get(1).getUrl());
    }

    @Test
    @DisplayName("SWAG-002: registers BearerAuth HTTP JWT security scheme and global security requirement")
    void registersBearerAuthSecurityScheme() {
        OpenAPI api = config.expenseTrackerOpenAPI("1.0.0", false);

        SecurityScheme scheme = api.getComponents().getSecuritySchemes().get(SwaggerConfig.SECURITY_SCHEME_NAME);
        assertNotNull(scheme);
        assertEquals(SecurityScheme.Type.HTTP, scheme.getType());
        assertEquals("bearer", scheme.getScheme());
        assertEquals("JWT", scheme.getBearerFormat());
        assertTrue(api.getSecurity().stream().anyMatch(req -> req.containsKey(SwaggerConfig.SECURITY_SCHEME_NAME)));
    }

    @Test
    @DisplayName("SWAG-001 & SWAG-003: disables proxyBeanMethods and gates bean on springdoc.api-docs.enabled")
    void disablesProxyBeanMethodsAndGatesOnSpringdocProperty() {
        Configuration cfg = SwaggerConfig.class.getAnnotation(Configuration.class);
        assertNotNull(cfg);
        assertFalse(cfg.proxyBeanMethods());

        ConditionalOnProperty cond = SwaggerConfig.class.getAnnotation(ConditionalOnProperty.class);
        assertNotNull(cond);
        assertEquals("springdoc.api-docs.enabled", cond.name()[0]);
        assertEquals("true", cond.havingValue());
        assertTrue(cond.matchIfMissing());
    }
}
