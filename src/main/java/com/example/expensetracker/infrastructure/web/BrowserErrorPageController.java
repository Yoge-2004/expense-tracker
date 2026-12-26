package com.example.expensetracker.infrastructure.web;

import com.example.expensetracker.common.ErrorResponse;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.regex.Pattern;

/**
 * Content-negotiated error controller serving cached HTML error pages for browser navigations and
 * structured JSON {@link ErrorResponse} payloads for API clients.
 *
 * <p>Caches the 6 static HTML templates in memory, sanitizes reflected request URIs, injects a UTC
 * {@link Clock}, performs case-insensitive {@code Accept} negotiation, and emits
 * {@code Cache-Control: no-store}, {@code X-Content-Type-Options: nosniff}, and {@code Vary: Accept}.</p>
 */
@Slf4j
@Controller
public class BrowserErrorPageController implements ErrorController {

    private static final Set<Integer> SUPPORTED_ERROR_PAGES = Set.of(400, 403, 404, 500, 502, 503);
    private static final MediaType TEXT_HTML_UTF8 = new MediaType(MediaType.TEXT_HTML, StandardCharsets.UTF_8);
    private static final int MAX_URI_LENGTH = 256;
    private static final Pattern HTML_ZERO_QUALITY = Pattern.compile("text/html\\s*;[^,]*q\\s*=\\s*0(?:\\.0+)?\\s*(?:;|,|$)");
    private static final ConcurrentMap<Integer, String> HTML_CACHE = new ConcurrentHashMap<>();

    private final Clock clock;

    @Autowired
    public BrowserErrorPageController(ObjectProvider<Clock> clockProvider) {
        this.clock = clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC();
    }

    public BrowserErrorPageController() {
        this((Clock) null);
    }

    BrowserErrorPageController(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @RequestMapping(path = "/error", method = {
            RequestMethod.GET, RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH,
            RequestMethod.DELETE, RequestMethod.HEAD, RequestMethod.OPTIONS
    })
    /** Handles requests to handle error. */
    public ResponseEntity<?> handleError(HttpServletRequest request) {
        int statusCode = resolveStatusCode(request);
        String originalUri = sanitizePath(resolveOriginalUri(request));
        if (isBrowserHtmlRequest(request, originalUri)) {
            return buildHtmlErrorResponse(statusCode);
        }
        HttpStatus status = HttpStatus.resolve(statusCode);
        HttpStatus effective = status != null ? status : HttpStatus.INTERNAL_SERVER_ERROR;
        return ResponseEntity.status(effective)
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.VARY, HttpHeaders.ACCEPT)
                .body(new ErrorResponse(
                        LocalDateTime.now(clock),
                        effective.value(),
                        effective.getReasonPhrase(),
                        effective.getReasonPhrase(),
                        originalUri
                ));
    }

    /** Handles requests to is browser html request. */
    public static boolean isBrowserHtmlRequest(HttpServletRequest request) {
        return isBrowserHtmlRequest(request, resolveOriginalUri(request));
    }

    /** Handles requests to is browser html request. */
    public static boolean isBrowserHtmlRequest(HttpServletRequest request, String uri) {
        if (request == null) {
            return false;
        }
        String path = uri != null ? uri.trim() : "";
        if (isJsonFirstPath(path)) {
            return false;
        }
        String accept = request.getHeader(HttpHeaders.ACCEPT);
        if (accept == null || accept.isBlank()) {
            return false;
        }
        String lower = accept.toLowerCase(Locale.ROOT);
        if (!lower.contains(MediaType.TEXT_HTML_VALUE)) {
            return false;
        }
        return !HTML_ZERO_QUALITY.matcher(lower).find();
    }

    /** Handles requests to build html error response. */
    public static ResponseEntity<String> buildHtmlErrorResponse(int statusCode) {
        int pageCode = mapToSupportedPage(statusCode);
        String html = loadErrorPageHtml(pageCode);
        HttpStatus status = HttpStatus.resolve(statusCode);
        return ResponseEntity.status(status != null ? status : HttpStatus.INTERNAL_SERVER_ERROR)
                .contentType(TEXT_HTML_UTF8)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.VARY, HttpHeaders.ACCEPT)
                .body(html);
    }

    /** Handles requests to load error page html. */
    public static String loadErrorPageHtml(int pageCode) {
        int mapped = mapToSupportedPage(pageCode);
        return HTML_CACHE.computeIfAbsent(mapped, BrowserErrorPageController::readErrorPageHtml);
    }

    private static String readErrorPageHtml(int pageCode) {
        String filename = pageCode + ".html";
        Path fsPath = Path.of("frontend", filename);
        try {
            if (Files.isRegularFile(fsPath)) {
                return Files.readString(fsPath, StandardCharsets.UTF_8);
            }
            ClassPathResource cpFrontend = new ClassPathResource("frontend/" + filename);
            if (cpFrontend.exists()) {
                return cpFrontend.getContentAsString(StandardCharsets.UTF_8);
            }
            ClassPathResource cpStatic = new ClassPathResource("static/error/" + filename);
            if (cpStatic.exists()) {
                return cpStatic.getContentAsString(StandardCharsets.UTF_8);
            }
        } catch (Exception ex) {
            log.debug("Fallback error page read failed for {}: {}", filename, ex.getMessage());
        }
        return """
                <!DOCTYPE html>
                <html lang="en">
                <head><meta charset="utf-8"><title>Error %d — ExpenseTracker PRO</title></head>
                <body style="font-family:system-ui,sans-serif;background:#0b0f17;color:#f5efe6;padding:48px;text-align:center;">
                  <h1>Error %d</h1>
                  <p>The page you requested could not be displayed.</p>
                  <p><a href="/index.html" style="color:#d4ae6d;">Return to ExpenseTracker PRO</a></p>
                </body>
                </html>
                """.formatted(pageCode, pageCode);
    }

    private static boolean isJsonFirstPath(String path) {
        return path.equals("/api")
                || path.startsWith("/api/")
                || path.equals("/v3/api-docs")
                || path.startsWith("/v3/api-docs/");
    }

    private static int mapToSupportedPage(int statusCode) {
        if (SUPPORTED_ERROR_PAGES.contains(statusCode)) {
            return statusCode;
        }
        if (statusCode == 401) {
            return 403;
        }
        return statusCode >= 500 ? 500 : 404;
    }

    private static int resolveStatusCode(HttpServletRequest request) {
        if (request == null) {
            return 500;
        }
        Object attr = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        if (attr instanceof Integer code) {
            return code;
        }
        if (attr instanceof String str) {
            try {
                return Integer.parseInt(str);
            } catch (NumberFormatException _) {
                return 500;
            }
        }
        return 500;
    }

    private static String resolveOriginalUri(HttpServletRequest request) {
        if (request == null) {
            return "/error";
        }
        Object attr = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
        return attr instanceof String s && !s.isBlank() ? s : request.getRequestURI();
    }

    static String sanitizePath(String rawUri) {
        if (rawUri == null || rawUri.isBlank()) {
            return "/error";
        }
        String cleaned = rawUri.replaceAll("[\\r\\n\\t\\x00-\\x1F\\x7F]", "").trim();
        if (cleaned.isEmpty()) {
            return "/error";
        }
        return cleaned.length() > MAX_URI_LENGTH ? cleaned.substring(0, MAX_URI_LENGTH) : cleaned;
    }
}
