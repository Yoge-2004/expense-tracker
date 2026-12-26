package com.example.expensetracker.infrastructure.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.ExternalDocumentation;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.info.License;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import java.util.ArrayList;
import java.util.List;

/**
 * Swagger / OpenAPI 3.0 configuration for the Expense Tracker System.
 *
 * <p>Registers an {@link OpenAPI} bean that drives the auto-generated
 * Swagger UI available at {@code /swagger-ui/index.html} only when
 * {@code springdoc.api-docs.enabled} is enabled. The configuration declares a
 * single Bearer-token security scheme so protected endpoints can be tested
 * directly from the UI after pasting a JWT.</p>
 *
 * @author Yogeshwaran
 * @version 1.1
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "springdoc.api-docs.enabled", havingValue = "true", matchIfMissing = true)
public class SwaggerConfig {

    /** The name used to reference the JWT Bearer security scheme throughout the spec. */
    public static final String SECURITY_SCHEME_NAME = "BearerAuth";
    static final String DEFAULT_API_VERSION = "1.3.0";

    /**
     * Builds and returns the main {@link OpenAPI} specification bean.
     *
     * @param apiVersion             configured API version ({@code app.api.version}, default {@code 1.3.0})
     * @param includeLocalhostServer whether to advertise {@code http://localhost:8080} alongside relative {@code /}
     * @return the fully configured {@link OpenAPI} instance
     */
    @Bean
    public OpenAPI expenseTrackerOpenAPI(
            @Value("${app.api.version:" + DEFAULT_API_VERSION + "}") String apiVersion,
            @Value("${app.openapi.include-localhost-server:false}") boolean includeLocalhostServer) {
        String resolvedVersion = (apiVersion == null || apiVersion.isBlank())
                ? DEFAULT_API_VERSION
                : apiVersion.trim();
        List<Server> servers = new ArrayList<>();
        servers.add(new Server()
                .url("/")
                .description("This server (current address)"));
        if (includeLocalhostServer) {
            servers.add(new Server()
                    .url("http://localhost:8080")
                    .description("Local development"));
        }
        return new OpenAPI()
                .info(apiInfo(resolvedVersion))
                .externalDocs(new ExternalDocumentation()
                        .description("GitHub Repository")
                        .url("https://github.com/Yoge-2004/expense-tracker"))
                .servers(List.copyOf(servers))
                .addSecurityItem(new SecurityRequirement().addList(SECURITY_SCHEME_NAME))
                .components(new Components()
                        .addSecuritySchemes(SECURITY_SCHEME_NAME, bearerSecurityScheme()));
    }

    private Info apiInfo(String version) {
        return new Info()
                .title("Expense Tracker System API")
                .description("""
                        REST API for the **Expense Tracker** — personal finance management for expenses, \
                        income, budgets, savings goals, loans, reports and smart (ML) suggestions.

                        ## Authentication

                        Most endpoints need a **JWT Bearer token**.

                        1. Call `POST /api/auth/login` with your credentials.
                        2. Copy the `token` from the response.
                        3. Click **Authorize** and paste the token. Leave out the `Bearer ` prefix, the \
                        UI adds it.

                        A few routes are public: registration, sign-in, passkey sign-in and recovery, and \
                        health. Operator routes (`/api/sync/**`, `/api/internal/ml/**`) use their own \
                        shared-secret header instead of a JWT.

                        ## API areas

                        Use the **Select a definition** list at the top right to focus on one area:

                        - **Auth & Account**: registration, login, profile and passkeys.
                        - **Expenses & Categories**: expense records, budgets and recurring charges.
                        - **Income, Savings & Loans**: money coming in, goals and loan tracking.
                        - **Reports**: range and monthly exports.
                        - **ML & Insights**: category suggestions and feedback.
                        - **Notifications & Sync**: in-app alerts and data sync.
                        - **Admin & Operations**: admin tools and service health.

                        ## Errors

                        Errors share one JSON shape with a `message` and, for validation failures, \
                        per-field details. Typical codes: `400` invalid input, `401` missing or expired \
                        token, `403` not allowed, `404` not found, `429` rate limited.
                        """)
                .version(version)
                .contact(new Contact()
                        .name("Yogeshwaran")
                        .url("https://github.com/Yoge-2004"))
                .license(new License()
                        .name("Apache License 2.0")
                        .url("https://www.apache.org/licenses/LICENSE-2.0"));
    }

    private SecurityScheme bearerSecurityScheme() {
        return new SecurityScheme()
                .name(SECURITY_SCHEME_NAME)
                .type(SecurityScheme.Type.HTTP)
                .scheme("bearer")
                .bearerFormat("JWT")
                .description("Paste your JWT token here (without the 'Bearer ' prefix). "
                        + "Obtain a token from POST /api/auth/login.");
    }
}
