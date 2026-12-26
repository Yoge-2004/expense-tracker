package com.example.expensetracker.infrastructure.security.web;

import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.web.BrowserErrorPageController;

/**
 * Shared response writer for filter-chain security error handlers
 * ({@link RestAuthenticationEntryPoint} and {@link RestAccessDeniedHandler}).
 *
 * <p>Centralizes committed-response guards, {@code Cache-Control: no-store} / {@code Vary: Accept}
 * headers, UTF-8 encoding, ISO-8601 fallback {@link ObjectMapper} configuration, UTC clock usage,
 * and CRLF log sanitization.</p>
 *
 * @author Yogeshwaran
 */
final class SecurityErrorResponseWriter {

    private final ObjectMapper objectMapper;
    private final Clock clock;

    SecurityErrorResponseWriter(ObjectMapper objectMapper, Clock clock) {
        this.objectMapper = objectMapper != null ? objectMapper : createDefaultObjectMapper();
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    void writeError(
            HttpServletRequest request,
            HttpServletResponse response,
            int jsonStatus,
            int htmlStatus,
            String errorTitle,
            String message,
            String wwwAuthenticateHeader) throws IOException {
        if (response.isCommitted()) {
            return;
        }
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Pragma", "no-cache");
        response.setHeader("Vary", "Accept");

        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            response.setStatus(htmlStatus);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType(MediaType.TEXT_HTML_VALUE);
            response.getWriter().write(BrowserErrorPageController.loadErrorPageHtml(htmlStatus));
            return;
        }

        response.setStatus(jsonStatus);
        if (wwwAuthenticateHeader != null && !wwwAuthenticateHeader.isBlank()) {
            response.setHeader("WWW-Authenticate", wwwAuthenticateHeader);
        }
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);

        ErrorResponse body = new ErrorResponse(
                LocalDateTime.now(clock),
                jsonStatus,
                errorTitle,
                message,
                request.getRequestURI());
        response.getWriter().write(objectMapper.writeValueAsString(body));
    }

    /**
     * Replaces CR, LF, tab, and ISO control characters with spaces to prevent log forging.
     */
    static String sanitizeForLog(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        StringBuilder sb = null;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (Character.isISOControl(c)) {
                if (sb == null) {
                    sb = new StringBuilder(value.length());
                    sb.append(value, 0, i);
                }
                sb.append(' ');
            } else if (sb != null) {
                sb.append(c);
            }
        }
        return sb != null ? sb.toString() : value;
    }

    private static ObjectMapper createDefaultObjectMapper() {
        return JsonMapper.builder().build();
    }
}
