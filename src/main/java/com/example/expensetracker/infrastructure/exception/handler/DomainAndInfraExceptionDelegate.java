package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ConflictException;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.exception.FileStorageException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.web.BrowserErrorPageController;
import jakarta.persistence.EntityNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mail.MailException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.transaction.TransactionSystemException;

import java.util.List;
import java.util.NoSuchElementException;

/**
 * Delegate handling domain, persistence, security, rate-limit, mail, I/O,
 * and catch-all exceptions for {@link GlobalExceptionHandler}.
 */
@Slf4j
final class DomainAndInfraExceptionDelegate {

    private final List<DataIntegrityMessageResolver> constraintResolvers;
    private final ErrorResponseFactory responses;

    DomainAndInfraExceptionDelegate(
            List<DataIntegrityMessageResolver> constraintResolvers,
            ErrorResponseFactory responses) {
        this.constraintResolvers = constraintResolvers;
        this.responses = responses;
    }

    ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) {
        logWarnOrCause("Bad request", request, ex);
        return responses.json(HttpStatus.BAD_REQUEST,
                friendlyOrDefault(ex.getMessage(), "Please double-check your entries and try again."), request);
    }

    ResponseEntity<ErrorResponse> handleBadRequest(BadRequestException ex, HttpServletRequest request) {
        logWarnOrCause("Bad request exception", request, ex);
        return responses.json(HttpStatus.BAD_REQUEST,
                friendlyOrDefault(ex.getMessage(), "Please double-check your entries and try again."), request);
    }

    ResponseEntity<ErrorResponse> handleIllegalState(IllegalStateException ex, HttpServletRequest request) {
        logConflict("Conflict / Illegal state", request, ex);
        return responses.json(HttpStatus.CONFLICT,
                friendlyOrDefault(ex.getMessage(), "This action cannot be completed right now. Refresh and try again."), request);
    }

    ResponseEntity<ErrorResponse> handleConflict(ConflictException ex, HttpServletRequest request) {
        logConflict("Conflict exception", request, ex);
        return responses.json(HttpStatus.CONFLICT,
                friendlyOrDefault(ex.getMessage(), "That item already exists or conflicts with a recent change."), request);
    }

    ResponseEntity<ErrorResponse> handleNotFound(NoSuchElementException ex, HttpServletRequest request) {
        log.warn("Resource not found at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND,
                friendlyOrDefault(ex.getMessage(), "We couldn’t find what you were looking for."), request);
    }

    ResponseEntity<ErrorResponse> handleResourceNotFound(ResourceNotFoundException ex, HttpServletRequest request) {
        log.warn("Resource not found exception at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND,
                friendlyOrDefault(ex.getMessage(), "We couldn’t find what you were looking for."), request);
    }

    ResponseEntity<ErrorResponse> handleEntityNotFound(EntityNotFoundException ex, HttpServletRequest request) {
        log.warn("Entity not found at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND, "Requested resource was not found.", request);
    }

    ResponseEntity<ErrorResponse> handleEmptyResultDataAccess(EmptyResultDataAccessException ex, HttpServletRequest request) {
        log.warn("Empty result data access at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND, "Requested resource was not found.", request);
    }

    ResponseEntity<ErrorResponse> handleDataIntegrityViolation(DataIntegrityViolationException ex, HttpServletRequest request) {
        String message = DataIntegrityMessageCatalog.resolve(ex.getMostSpecificCause().getMessage(), constraintResolvers);
        log.warn("Data integrity violation at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.CONFLICT, message, request);
    }

    ResponseEntity<?> handleDatabaseUnavailable(Exception ex, HttpServletRequest request) {
        log.error("Database connection failure at '{}': {}", safeUri(request), safeMsg(ex), ex);
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.SERVICE_UNAVAILABLE.value());
        }
        return responses.json(
                HttpStatus.SERVICE_UNAVAILABLE.value(), HttpStatus.SERVICE_UNAVAILABLE.getReasonPhrase(),
                "Unable to connect to the server. Please try again in a few moments.", request, null, true);
    }

    ResponseEntity<?> handleDataAccessError(DataAccessException ex, HttpServletRequest request) {
        Exception dbCause = DatabaseCauseInspector.findDatabaseUnavailableCause(ex);
        if (dbCause != null) {
            return handleDatabaseUnavailable(dbCause, request);
        }
        log.error("Database query or schema error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.INTERNAL_SERVER_ERROR.value());
        }
        return responses.json(
                HttpStatus.INTERNAL_SERVER_ERROR.value(), HttpStatus.INTERNAL_SERVER_ERROR.getReasonPhrase(),
                "Unexpected error occurred", request, null, true);
    }

    ResponseEntity<?> handleAuthenticationException(AuthenticationException ex, HttpServletRequest request) {
        Exception dbCause = DatabaseCauseInspector.findDatabaseUnavailableCause(ex);
        if (dbCause != null) {
            return handleDatabaseUnavailable(dbCause, request);
        }
        String msg = "Bad credentials".equalsIgnoreCase(ex.getMessage())
                ? "Invalid email/username or password" : ex.getMessage();
        log.warn("Authentication failed at '{}': {}", safeUri(request), ExceptionLogSanitizer.sanitize(msg));
        return responses.json(HttpStatus.UNAUTHORIZED, "Authentication Failed", msg, request);
    }

    ResponseEntity<ErrorResponse> handleRateLimitExceeded(RateLimitExceededException ex, HttpServletRequest request) {
        long retryAfter = Math.max(1L, ex.getRetryAfterSeconds());
        log.warn("Rate limit exceeded at '{}': {}", safeUri(request), safeMsg(ex));
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfter));
        return responses.json(
                HttpStatus.TOO_MANY_REQUESTS.value(), HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase(),
                ex.getMessage(), request, headers, false);
    }

    ResponseEntity<ErrorResponse> handleTransactionSystemException(
            TransactionSystemException ex, HttpServletRequest request, WebAndValidationExceptionDelegate webDelegate) {
        if (ex.getRootCause() instanceof jakarta.validation.ConstraintViolationException cve) {
            return webDelegate.handleConstraintViolation(cve, request);
        }
        log.error("Transaction failure at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.INTERNAL_SERVER_ERROR, "We couldn’t save your changes right now. Please try again.", request);
    }

    ResponseEntity<ErrorResponse> handleOptimisticLock(Exception ex, HttpServletRequest request) {
        log.warn("Optimistic lock conflict at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(
                HttpStatus.CONFLICT, "The resource was modified by another operation. Please reload and try again.", request);
    }

    ResponseEntity<ErrorResponse> handleForbidden(ForbiddenException ex, HttpServletRequest request) {
        log.warn("Forbidden at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.FORBIDDEN, ex.getMessage(), request);
    }

    ResponseEntity<?> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        log.warn("Access denied at '{}': {}", safeUri(request), safeMsg(ex));
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.FORBIDDEN.value());
        }
        String message = ex.getMessage() != null && !ex.getMessage().isBlank()
                ? "Access is denied: " + ex.getMessage() : "Access is denied.";
        return responses.json(HttpStatus.FORBIDDEN.value(), HttpStatus.FORBIDDEN.getReasonPhrase(), message, request, null, true);
    }

    ResponseEntity<ErrorResponse> handleEmailDeliveryException(EmailDeliveryException ex, HttpServletRequest request) {
        log.error("Email delivery failed at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.SERVICE_UNAVAILABLE, "Email delivery service is currently unavailable.", request);
    }

    ResponseEntity<ErrorResponse> handleMailException(MailException ex, HttpServletRequest request) {
        log.error("Mail service error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.SERVICE_UNAVAILABLE, "Email delivery service is currently unavailable.", request);
    }

    ResponseEntity<ErrorResponse> handleImportException(ImportException ex, HttpServletRequest request) {
        log.warn("Import failure at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.BAD_REQUEST, ex.getMessage(), request);
    }

    ResponseEntity<ErrorResponse> handleExportException(ExportException ex, HttpServletRequest request) {
        log.error("Export generation error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to generate export. Please try again later.", request);
    }

    ResponseEntity<ErrorResponse> handleFileStorageException(FileStorageException ex, HttpServletRequest request) {
        log.error("File storage error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(
                HttpStatus.INTERNAL_SERVER_ERROR, "Failed to store or retrieve the file. Please try again later.", request);
    }

    ResponseEntity<?> handleGeneric(Exception ex, HttpServletRequest request) {
        Exception dbCause = DatabaseCauseInspector.findDatabaseUnavailableCause(ex);
        if (dbCause != null) {
            return handleDatabaseUnavailable(dbCause, request);
        }
        log.error("Unhandled exception at '{}': {}", safeUri(request), safeMsg(ex), ex);
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.INTERNAL_SERVER_ERROR.value());
        }
        return responses.json(
                HttpStatus.INTERNAL_SERVER_ERROR.value(), HttpStatus.INTERNAL_SERVER_ERROR.getReasonPhrase(),
                "Unexpected error occurred", request, null, true);
    }

    private void logWarnOrCause(String label, HttpServletRequest request, Exception ex) {
        if (ex.getCause() != null) {
            log.warn("{} at '{}' (with cause): {}", label, safeUri(request), safeMsg(ex), ex);
        } else {
            log.warn("{} at '{}': {}", label, safeUri(request), safeMsg(ex));
        }
    }

    private void logConflict(String label, HttpServletRequest request, Exception ex) {
        if (ex.getCause() != null) {
            log.error("{} at '{}' (conflict with cause): {}", label, safeUri(request), safeMsg(ex), ex);
        } else {
            log.warn("{} at '{}' (conflict): {}", label, safeUri(request), safeMsg(ex));
        }
    }

    static String friendlyOrDefault(String message, String fallback) {
        if (message == null || message.isBlank()) return fallback;
        String trimmed = message.trim();
        if (trimmed.startsWith("java.") || trimmed.startsWith("org.") || trimmed.startsWith("jakarta.")
                || trimmed.contains("NullPointerException") || trimmed.contains("SQLException")) {
            return fallback;
        }
        return trimmed;
    }

    static String safeUri(HttpServletRequest request) {
        return request != null ? ExceptionLogSanitizer.sanitize(request.getRequestURI()) : "";
    }

    static String safeMsg(Throwable ex) {
        return ex != null ? ExceptionLogSanitizer.sanitize(ex.getMessage()) : "";
    }
}
