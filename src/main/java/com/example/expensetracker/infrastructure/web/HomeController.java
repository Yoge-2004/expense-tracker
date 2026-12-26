package com.example.expensetracker.infrastructure.web;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.net.URI;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Handles requests to the bare API root ({@code GET /}).
 *
 * <p>When Swagger UI is enabled, redirects visitors to the configured relative
 * Swagger UI path with defensive no-store headers. When Swagger UI is disabled
 * (such as production deployments), returns a minimal JSON service status
 * payload instead of issuing a broken redirect or disclosing documentation
 * routes.</p>
 */
@Tag(name = "Home", description = "API root landing endpoint.")
@Slf4j
@RestController
public class HomeController {

    static final String DEFAULT_SWAGGER_UI_PATH = "/swagger-ui.html";
    private static final int MAX_PATH_LENGTH = 256;
    private static final Map<String, String> DISABLED_FALLBACK_BODY = Map.of(
            "service", "expense-tracker-api",
            "status", "UP"
    );

    private final boolean swaggerUiEnabled;
    private final URI swaggerUiLocation;

    public HomeController(
            @Value("${springdoc.swagger-ui.enabled:true}") boolean swaggerUiEnabled,
            @Value("${springdoc.swagger-ui.path:/swagger-ui.html}") String swaggerUiPath) {
        this.swaggerUiEnabled = swaggerUiEnabled;
        this.swaggerUiLocation = sanitizeRelativePath(swaggerUiPath);
    }

    @Operation(
            summary = "API root landing endpoint",
            description = "Redirects to Swagger UI when API documentation is enabled, "
                    + "or returns a minimal service status JSON payload when Swagger UI is disabled."
    /** Handles HTTP GET {@code /} to index. */
    )
    @ApiResponses({
            @ApiResponse(responseCode = "302", description = "Redirects to Swagger UI when enabled"),
            @ApiResponse(responseCode = "200", description = "Service status JSON when Swagger UI is disabled")
    })
    @GetMapping("/")
    public ResponseEntity<?> index() {
        if (swaggerUiEnabled) {
            log.debug("Redirecting root request (/) to Swagger UI ({})", swaggerUiLocation);
            return ResponseEntity.status(HttpStatus.FOUND)
                    .location(swaggerUiLocation)
                    .headers(HomeController::applySecurityHeaders)
                    .build();
        }
        log.debug("Serving root status payload (Swagger UI disabled)");
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .headers(HomeController::applySecurityHeaders)
                .body(DISABLED_FALLBACK_BODY);
    }

    private static void applySecurityHeaders(HttpHeaders headers) {
        headers.setCacheControl(CacheControl.noStore());
        headers.setPragma("no-cache");
        headers.set("X-Content-Type-Options", "nosniff");
    }

    static URI sanitizeRelativePath(String candidate) {
        if (candidate == null) {
            return URI.create(DEFAULT_SWAGGER_UI_PATH);
        }
        String trimmed = candidate.trim();
        if (trimmed.isEmpty()
                || trimmed.length() > MAX_PATH_LENGTH
                || !trimmed.startsWith("/")
                || trimmed.startsWith("//")
                || trimmed.indexOf('\\') >= 0
                || containsControlOrWhitespace(trimmed)) {
            return URI.create(DEFAULT_SWAGGER_UI_PATH);
        }
        try {
            URI parsed = URI.create(trimmed);
            if (parsed.isAbsolute() || parsed.getAuthority() != null || parsed.getHost() != null) {
                return URI.create(DEFAULT_SWAGGER_UI_PATH);
            }
            return parsed;
        } catch (IllegalArgumentException ex) {
            return URI.create(DEFAULT_SWAGGER_UI_PATH);
        }
    }

    private static boolean containsControlOrWhitespace(String value) {
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch <= 0x20 || ch == 0x7F) {
                return true;
            }
        }
        return false;
    }
}
