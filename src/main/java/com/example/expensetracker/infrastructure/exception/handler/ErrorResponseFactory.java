package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.web.BrowserErrorPageController;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.Clock;
import java.time.LocalDateTime;

/**
 * Factory building standardised JSON {@link ErrorResponse} and browser HTML error responses
 * with {@code Cache-Control: no-store}, {@code Pragma: no-cache}, optional {@code Vary: Accept},
 * and UTC timestamps.
 */
final class ErrorResponseFactory {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";

    private final Clock clock;

    ErrorResponseFactory(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    ResponseEntity<ErrorResponse> json(HttpStatus status, String message, HttpServletRequest request) {
        return json(status, status.getReasonPhrase(), message, request);
    }

    ResponseEntity<ErrorResponse> json(
            HttpStatus status, String errorPhrase, String message, HttpServletRequest request) {
        return json(
                status.value(),
                errorPhrase != null ? errorPhrase : status.getReasonPhrase(),
                message,
                request,
                null,
                false
        );
    }

    ResponseEntity<ErrorResponse> json(
            int statusCode,
            String errorPhrase,
            String message,
            HttpServletRequest request,
            HttpHeaders extraHeaders,
            boolean varyAccept) {
        ErrorResponse response = new ErrorResponse(
                LocalDateTime.now(clock),
                statusCode,
                errorPhrase,
                message,
                request != null ? request.getRequestURI() : ""
        );
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(statusCode)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE);
        if (varyAccept) {
            builder.header(HttpHeaders.VARY, HttpHeaders.ACCEPT);
        }
        if (extraHeaders != null && !extraHeaders.isEmpty()) {
            builder.headers(extraHeaders);
        }
        return builder.body(response);
    }

    ResponseEntity<String> html(int statusCode) {
        ResponseEntity<String> html = BrowserErrorPageController.buildHtmlErrorResponse(statusCode);
        return ResponseEntity.status(html.getStatusCode())
                .headers(html.getHeaders())
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(HttpHeaders.VARY, HttpHeaders.ACCEPT)
                .body(html.getBody());
    }
}
