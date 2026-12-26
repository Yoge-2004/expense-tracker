package com.example.expensetracker.infrastructure.security.web;

import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.time.Clock;

/**
 * Handles requests that Spring Security's filter chain rejects as unauthenticated
 * (missing/invalid JWT) before they reach a controller.
 *
 * <p>Emits non-cacheable 404 HTML pages for browser navigations and RFC 9110-compliant
 * 401 UTF-8 JSON {@code ErrorResponse} payloads with {@code WWW-Authenticate: Bearer} for
 * API clients via {@link SecurityErrorResponseWriter}.</p>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class RestAuthenticationEntryPoint implements AuthenticationEntryPoint {

    static final String WWW_AUTHENTICATE_BEARER = "Bearer realm=\"expense-tracker\"";
    private static final String UNAUTHORIZED_MESSAGE =
            "Authentication is required to access this resource. Please sign in again.";

    private final SecurityErrorResponseWriter responseWriter;

    /**
     * Primary Spring constructor resolving optional {@link ObjectMapper} and {@link Clock} beans.
     *
     * @param objectMapperProvider optional JSON mapper bean
     * @param clockProvider        optional clock bean (defaults to {@link Clock#systemUTC()})
     */
    @Autowired
    public RestAuthenticationEntryPoint(
            ObjectProvider<ObjectMapper> objectMapperProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                objectMapperProvider != null ? objectMapperProvider.getIfAvailable() : null,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    /**
     * Creates an entry point with an explicit {@link ObjectMapper} and {@link Clock}.
     *
     * @param objectMapper JSON mapper (ISO-8601 fallback used when {@code null})
     * @param clock        time source (UTC system clock used when {@code null})
     */
    public RestAuthenticationEntryPoint(ObjectMapper objectMapper, Clock clock) {
        this.responseWriter = new SecurityErrorResponseWriter(objectMapper, clock);
    }

    /**
     * Creates an entry point with an explicit {@link ObjectMapper} and the UTC system clock.
     *
     * @param objectMapper JSON mapper (ISO-8601 fallback used when {@code null})
     */
    public RestAuthenticationEntryPoint(ObjectMapper objectMapper) {
        this(objectMapper, Clock.systemUTC());
    }

    /**
     * Creates an entry point with default ISO-8601 JSON serialization and the UTC system clock.
     */
    public RestAuthenticationEntryPoint() {
        this((ObjectMapper) null, Clock.systemUTC());
    }

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response,
                         AuthenticationException authException) throws IOException {
        String safeUri = SecurityErrorResponseWriter.sanitizeForLog(request.getRequestURI());
        // RestSecurityHandlersTest passes null despite Spring Security's @NullMarked contract.
        @SuppressWarnings("ConstantValue")
        String safeReason = authException != null
                ? SecurityErrorResponseWriter.sanitizeForLog(authException.getMessage())
                : "none";
        log.warn("Unauthorized request intercepted at URI '{}': {}", safeUri, safeReason);

        responseWriter.writeError(
                request,
                response,
                HttpServletResponse.SC_UNAUTHORIZED,
                HttpServletResponse.SC_NOT_FOUND,
                "Unauthorized",
                UNAUTHORIZED_MESSAGE,
                WWW_AUTHENTICATE_BEARER);
    }
}
