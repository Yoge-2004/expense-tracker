package com.example.expensetracker.infrastructure.web;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.webmvc.error.ErrorController;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.Set;

import com.example.expensetracker.common.ErrorResponse;

/**
 * Content-negotiated error controller that serves branded HTML error pages
 * ({@code 400.html}, {@code 403.html}, {@code 404.html}, {@code 500.html},
 * {@code 502.html}, {@code 503.html}) for browser navigations while preserving
 * structured JSON {@link ErrorResponse} payloads for {@code /api/**} clients.
 */
@Slf4j
@Controller
public class BrowserErrorPageController implements ErrorController {

    private static final Set<Integer> SUPPORTED_ERROR_PAGES = Set.of(400, 403, 404, 500, 502, 503);

    @RequestMapping("/error")
    public ResponseEntity<?> handleError(HttpServletRequest request) {
        int statusCode = resolveStatusCode(request);
        String originalUri = resolveOriginalUri(request);
        if (isBrowserHtmlRequest(request, originalUri)) {
            return buildHtmlErrorResponse(statusCode);
        }
        HttpStatus status = HttpStatus.resolve(statusCode);
        HttpStatus effective = status != null ? status : HttpStatus.INTERNAL_SERVER_ERROR;
        return ResponseEntity.status(effective)
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ErrorResponse(
                        LocalDateTime.now(),
                        effective.value(),
                        effective.getReasonPhrase(),
                        effective.getReasonPhrase(),
                        originalUri
                ));
    }

    public static boolean isBrowserHtmlRequest(HttpServletRequest request) {
        return isBrowserHtmlRequest(request, resolveOriginalUri(request));
    }

    public static boolean isBrowserHtmlRequest(HttpServletRequest request, String uri) {
        if (request == null) {
            return false;
        }
        String path = uri != null ? uri : "";
        if (path.startsWith("/api/") || path.equals("/api")) {
            return false;
        }
        String accept = request.getHeader(HttpHeaders.ACCEPT);
        return accept != null && accept.contains(MediaType.TEXT_HTML_VALUE);
    }

    public static ResponseEntity<String> buildHtmlErrorResponse(int statusCode) {
        int pageCode = mapToSupportedPage(statusCode);
        String html = loadErrorPageHtml(pageCode);
        HttpStatus status = HttpStatus.resolve(statusCode);
        return ResponseEntity.status(status != null ? status : HttpStatus.INTERNAL_SERVER_ERROR)
                .contentType(MediaType.TEXT_HTML)
                .body(html);
    }

    public static String loadErrorPageHtml(int pageCode) {
        String filename = mapToSupportedPage(pageCode) + ".html";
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
        Object attr = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        if (attr instanceof Integer code) {
            return code;
        }
        if (attr instanceof String str) {
            try {
                return Integer.parseInt(str);
            } catch (NumberFormatException ignored) {
                return 500;
            }
        }
        return 500;
    }

    private static String resolveOriginalUri(HttpServletRequest request) {
        Object attr = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
        return attr instanceof String s && !s.isBlank() ? s : request.getRequestURI();
    }
}
