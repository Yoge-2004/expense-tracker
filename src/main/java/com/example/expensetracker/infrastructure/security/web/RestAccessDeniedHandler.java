package com.example.expensetracker.infrastructure.security.web;

import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;
import java.io.IOException;
import java.time.Clock;

/**
 * Handles requests Spring Security's filter chain rejects as forbidden (403).
 *
 * <p>Emits non-cacheable HTML error pages for browser navigations and UTF-8 JSON
 * {@code ErrorResponse} payloads for API clients via {@link SecurityErrorResponseWriter}.</p>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class RestAccessDeniedHandler implements AccessDeniedHandler {

    private static final String FORBIDDEN_MESSAGE = "You don't have permission to perform this action.";

    private final SecurityErrorResponseWriter responseWriter;

    /**
     * Primary Spring constructor resolving optional {@link ObjectMapper} and {@link Clock} beans.
     *
     * @param objectMapperProvider optional JSON mapper bean
     * @param clockProvider        optional clock bean (defaults to {@link Clock#systemUTC()})
     */
    @Autowired
    public RestAccessDeniedHandler(
            ObjectProvider<ObjectMapper> objectMapperProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                objectMapperProvider != null ? objectMapperProvider.getIfAvailable() : null,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    /**
     * Creates a handler with an explicit {@link ObjectMapper} and {@link Clock}.
     *
     * @param objectMapper JSON mapper (ISO-8601 fallback used when {@code null})
     * @param clock        time source (UTC system clock used when {@code null})
     */
    public RestAccessDeniedHandler(ObjectMapper objectMapper, Clock clock) {
        this.responseWriter = new SecurityErrorResponseWriter(objectMapper, clock);
    }

    /**
     * Creates a handler with an explicit {@link ObjectMapper} and the UTC system clock.
     *
     * @param objectMapper JSON mapper (ISO-8601 fallback used when {@code null})
     */
    public RestAccessDeniedHandler(ObjectMapper objectMapper) {
        this(objectMapper, Clock.systemUTC());
    }

    /**
     * Creates a handler with default ISO-8601 JSON serialization and the UTC system clock.
     */
    public RestAccessDeniedHandler() {
        this((ObjectMapper) null, Clock.systemUTC());
    }

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response,
                       AccessDeniedException accessDeniedException) throws IOException {
        String safeUri = SecurityErrorResponseWriter.sanitizeForLog(request.getRequestURI());
        // RestSecurityHandlersTest passes null despite Spring Security's @NullMarked contract.
        @SuppressWarnings("ConstantValue")
        String safeReason = accessDeniedException != null
                ? SecurityErrorResponseWriter.sanitizeForLog(accessDeniedException.getMessage())
                : "none";
        log.warn("Access denied for request at URI '{}': {}", safeUri, safeReason);

        responseWriter.writeError(
                request,
                response,
                HttpServletResponse.SC_FORBIDDEN,
                HttpServletResponse.SC_FORBIDDEN,
                "Forbidden",
                FORBIDDEN_MESSAGE,
                null);
    }
}
