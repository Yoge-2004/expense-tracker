package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ConflictException;
import com.example.expensetracker.infrastructure.exception.DatabaseUnavailableException;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.exception.FileStorageException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.web.BrowserErrorPageController;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.OptimisticLockException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.exception.JDBCConnectionException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mail.MailException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingPathVariableException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.Clock;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Global exception handler for the Expense Tracker REST API and browser error pages.
 *
 * <p>Delegates response construction to {@link ErrorResponseFactory}, constraint resolution to
 * {@link DataIntegrityMessageCatalog}, database cause inspection to {@link DatabaseCauseInspector},
 * and log sanitization to {@link ExceptionLogSanitizer}.</p>
 *
 * @author Yogeshwaran
 * @version 2.0
 * @see ErrorResponse
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final int MAX_DATE_INPUT_LENGTH = 64;

    private final List<DataIntegrityMessageResolver> constraintResolvers;
    private final ErrorResponseFactory responses;

    /** Creates a handler with default constraint resolvers and a UTC system clock. */
    public GlobalExceptionHandler() {
        this(List.of(), Clock.systemUTC());
    }

    /** Creates a handler with custom constraint resolvers and a UTC system clock. */
    public GlobalExceptionHandler(List<DataIntegrityMessageResolver> constraintResolvers) {
        this(constraintResolvers, Clock.systemUTC());
    }

    /** Creates a handler with custom constraint resolvers and an explicit clock (for tests). */
    public GlobalExceptionHandler(List<DataIntegrityMessageResolver> constraintResolvers, Clock clock) {
        this.constraintResolvers = constraintResolvers != null ? List.copyOf(constraintResolvers) : List.of();
        this.responses = new ErrorResponseFactory(clock);
    }

    /** Spring constructor resolving ordered {@link DataIntegrityMessageResolver} beans and optional {@link Clock}. */
    @Autowired
    public GlobalExceptionHandler(
            ObjectProvider<DataIntegrityMessageResolver> constraintResolverProvider,
            ObjectProvider<Clock> clockProvider) {
        this(
                constraintResolverProvider != null ? constraintResolverProvider.orderedStream().toList() : List.of(),
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC()
        );
    }

    /** Handles invalid argument errors as HTTP 400. */
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) {
        logWarnOrCause("Bad request", request, ex);
        return responses.json(HttpStatus.BAD_REQUEST,
                friendlyOrDefault(ex.getMessage(), "Please double-check your entries and try again."), request);
    }

    /** Handles explicit {@link BadRequestException} as HTTP 400. */
    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<ErrorResponse> handleBadRequest(BadRequestException ex, HttpServletRequest request) {
        logWarnOrCause("Bad request exception", request, ex);
        return responses.json(HttpStatus.BAD_REQUEST,
                friendlyOrDefault(ex.getMessage(), "Please double-check your entries and try again."), request);
    }

    /** Handles illegal state conflicts as HTTP 409. */
    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ErrorResponse> handleIllegalState(IllegalStateException ex, HttpServletRequest request) {
        logConflict("Conflict / Illegal state", request, ex);
        return responses.json(HttpStatus.CONFLICT,
                friendlyOrDefault(ex.getMessage(), "This action cannot be completed right now. Refresh and try again."), request);
    }

    /** Handles explicit {@link ConflictException} as HTTP 409. */
    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ErrorResponse> handleConflict(ConflictException ex, HttpServletRequest request) {
        logConflict("Conflict exception", request, ex);
        return responses.json(HttpStatus.CONFLICT,
                friendlyOrDefault(ex.getMessage(), "That item already exists or conflicts with a recent change."), request);
    }

    /** Handles missing elements as HTTP 404. */
    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(NoSuchElementException ex, HttpServletRequest request) {
        log.warn("Resource not found at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND,
                friendlyOrDefault(ex.getMessage(), "We couldn’t find what you were looking for."), request);
    }

    /** Handles explicit {@link ResourceNotFoundException} as HTTP 404. */
    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleResourceNotFound(ResourceNotFoundException ex, HttpServletRequest request) {
        log.warn("Resource not found exception at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND,
                friendlyOrDefault(ex.getMessage(), "We couldn’t find what you were looking for."), request);
    }

    /** Handles JPA entity-not-found errors as HTTP 404 without leaking internal entity class names. */
    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleEntityNotFound(EntityNotFoundException ex, HttpServletRequest request) {
        log.warn("Entity not found at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND, "Requested resource was not found.", request);
    }

    /** Handles Spring Data empty-result lookups as HTTP 404. */
    @ExceptionHandler(EmptyResultDataAccessException.class)
    public ResponseEntity<ErrorResponse> handleEmptyResultDataAccess(
            EmptyResultDataAccessException ex, HttpServletRequest request) {
        log.warn("Empty result data access at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.NOT_FOUND, "Requested resource was not found.", request);
    }

    /** Handles database constraint violations as HTTP 409 using registered resolvers. */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrityViolation(
            DataIntegrityViolationException ex, HttpServletRequest request) {
        String message = DataIntegrityMessageCatalog.resolve(ex.getMostSpecificCause().getMessage(), constraintResolvers);
        log.warn("Data integrity violation at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.CONFLICT, message, request);
    }

    /** Handles Spring {@link ResponseStatusException}, including non-standard HTTP status codes. */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ErrorResponse> handleResponseStatus(ResponseStatusException ex, HttpServletRequest request) {
        int rawCode = ex.getStatusCode().value();
        HttpStatus resolved = HttpStatus.resolve(rawCode);
        String errorPhrase = resolved != null ? resolved.getReasonPhrase() : "HTTP " + rawCode;
        String reason = ex.getReason() != null ? ex.getReason() : errorPhrase;
        if (ex.getStatusCode().is5xxServerError()) {
            log.error("ResponseStatusException ({}) at '{}': {}",
                    rawCode, safeUri(request), ExceptionLogSanitizer.sanitize(reason), ex);
        } else {
            log.warn("ResponseStatusException ({}) at '{}': {}",
                    rawCode, safeUri(request), ExceptionLogSanitizer.sanitize(reason));
        }
        return responses.json(rawCode, errorPhrase, reason, request, null, false);
    }

    /** Handles database connectivity and transaction acquisition outages as HTTP 503. */
    @ExceptionHandler({
            DataAccessException.class, CannotCreateTransactionException.class,
            JDBCConnectionException.class, DatabaseUnavailableException.class
    })
    /** Executes {@code handleDatabaseUnavailable} (handle database unavailable). */
    public ResponseEntity<?> handleDatabaseUnavailable(Exception ex, HttpServletRequest request) {
        log.error("Database connection failure at '{}': {}", safeUri(request), safeMsg(ex), ex);
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.SERVICE_UNAVAILABLE.value());
        }
        return responses.json(
                HttpStatus.SERVICE_UNAVAILABLE.value(), HttpStatus.SERVICE_UNAVAILABLE.getReasonPhrase(),
                "Unable to connect to the server. Please try again in a few moments.", request, null, true);
    }

    /** Handles authentication failures as HTTP 401, escalating wrapped DB failures to HTTP 503. */
    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<?> handleAuthenticationException(AuthenticationException ex, HttpServletRequest request) {
        Exception dbCause = DatabaseCauseInspector.findDatabaseUnavailableCause(ex);
        if (dbCause != null) {
            return handleDatabaseUnavailable(dbCause, request);
        }
        String msg = "Bad credentials".equalsIgnoreCase(ex.getMessage())
                ? "Invalid email/username or password" : ex.getMessage();
        log.warn("Authentication failed at '{}': {}", safeUri(request), ExceptionLogSanitizer.sanitize(msg));
        return responses.json(HttpStatus.UNAUTHORIZED, "Authentication Failed", msg, request);
    }

    /** Handles rate-limit rejections as HTTP 429 with a clamped {@code Retry-After} header. */
    @ExceptionHandler(RateLimitExceededException.class)
    public ResponseEntity<ErrorResponse> handleRateLimitExceeded(
            RateLimitExceededException ex, HttpServletRequest request) {
        long retryAfter = Math.max(1L, ex.getRetryAfterSeconds());
        log.warn("Rate limit exceeded at '{}': {}", safeUri(request), safeMsg(ex));
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.RETRY_AFTER, String.valueOf(retryAfter));
        return responses.json(
                HttpStatus.TOO_MANY_REQUESTS.value(), HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase(),
                ex.getMessage(), request, headers, false);
    }

    /** Handles missing multipart file parts as HTTP 400. */
    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ErrorResponse> handleMissingMultipartPart(
            MissingServletRequestPartException ex, HttpServletRequest request) {
        log.warn("Missing multipart request part at '{}': part='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getRequestPartName()));
        return responses.json(HttpStatus.BAD_REQUEST, "Required multipart file part is missing.", request);
    }

    /** Handles missing query/form parameters as HTTP 400. */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ErrorResponse> handleMissingRequestParameter(
            MissingServletRequestParameterException ex, HttpServletRequest request) {
        log.warn("Missing request parameter at '{}': parameter='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getParameterName()));
        return responses.json(
                HttpStatus.BAD_REQUEST, "Required request parameter '" + ex.getParameterName() + "' is missing", request);
    }

    /** Handles missing path variables as HTTP 400. */
    @ExceptionHandler(MissingPathVariableException.class)
    public ResponseEntity<ErrorResponse> handleMissingPathVariable(
            MissingPathVariableException ex, HttpServletRequest request) {
        log.warn("Missing path variable at '{}': variable='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getVariableName()));
        return responses.json(
                HttpStatus.BAD_REQUEST, "Required path variable '" + ex.getVariableName() + "' is missing", request);
    }

    /** Handles missing required headers as HTTP 400. */
    @ExceptionHandler(MissingRequestHeaderException.class)
    public ResponseEntity<ErrorResponse> handleMissingRequestHeader(
            MissingRequestHeaderException ex, HttpServletRequest request) {
        log.warn("Missing request header at '{}': header='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getHeaderName()));
        return responses.json(
                HttpStatus.BAD_REQUEST, "Required request header '" + ex.getHeaderName() + "' is missing", request);
    }

    /** Handles malformed multipart payloads as HTTP 400. */
    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ErrorResponse> handleMultipartException(MultipartException ex, HttpServletRequest request) {
        log.warn("Multipart request failure at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.BAD_REQUEST, "Required multipart file part is missing.", request);
    }

    /** Handles unsupported HTTP methods as HTTP 405 with an RFC 9110 {@code Allow} header. */
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMethodNotSupported(
            HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        log.warn("HTTP method '{}' not supported for URI '{}'",
                ExceptionLogSanitizer.sanitize(ex.getMethod()), safeUri(request));
        HttpHeaders headers = new HttpHeaders();
        Set<HttpMethod> supported = ex.getSupportedHttpMethods();
        if (supported != null && !supported.isEmpty()) {
            headers.setAllow(supported);
        }
        return responses.json(
                HttpStatus.METHOD_NOT_ALLOWED.value(), HttpStatus.METHOD_NOT_ALLOWED.getReasonPhrase(),
                "Request method '" + ex.getMethod() + "' is not supported for this endpoint", request, headers, false);
    }

    /** Handles unsupported {@code Content-Type} headers as HTTP 415. */
    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMediaTypeNotSupported(
            HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
        log.warn("HTTP Content-Type '{}' not supported for URI '{}'",
                ExceptionLogSanitizer.sanitize(ex.getContentType()), safeUri(request));
        return responses.json(
                HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Content-Type '" + ex.getContentType() + "' is not supported", request);
    }

    /** Handles unnegotiable {@code Accept} headers as HTTP 406. */
    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<ErrorResponse> handleMediaTypeNotAcceptable(
            HttpMediaTypeNotAcceptableException ex, HttpServletRequest request) {
        log.warn("Acceptable media types cannot be produced for URI '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(
                HttpStatus.NOT_ACCEPTABLE, "Could not produce acceptable response format requested by Accept header", request);
    }

    /** Handles unmapped static or routed resources as HTTP 404 (HTML for browsers, JSON for APIs). */
    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<?> handleNoResourceFound(NoResourceFoundException ex, HttpServletRequest request) {
        log.warn("No static or routed resource found at '{}': {}", safeUri(request), safeMsg(ex));
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.NOT_FOUND.value());
        }
        return responses.json(
                HttpStatus.NOT_FOUND.value(), HttpStatus.NOT_FOUND.getReasonPhrase(),
                "Requested resource was not found.", request, null, true);
    }

    /** Handles Bean Validation {@code @Valid} errors (both field-level and object-level) as HTTP 400. */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationErrors(
            MethodArgumentNotValidException ex, HttpServletRequest request) {
        List<String> errors = new ArrayList<>();
        ex.getBindingResult().getFieldErrors()
                .forEach(err -> errors.add(err.getField() + ": " + friendlyOrDefault(err.getDefaultMessage(), "invalid value")));
        ex.getBindingResult().getGlobalErrors()
                .forEach(err -> errors.add(friendlyOrDefault(err.getDefaultMessage(), "Please double-check your entries.")));
        String message = errors.isEmpty() ? "Please double-check your entries and try again." : String.join(" · ", errors);
        log.warn("Validation error at '{}': {}", safeUri(request), ExceptionLogSanitizer.sanitize(message));
        return responses.json(HttpStatus.BAD_REQUEST, message, request);
    }

    /** Handles Jakarta Bean Validation constraint violations as HTTP 400. */
    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ErrorResponse> handleConstraintViolation(
            ConstraintViolationException ex, HttpServletRequest request) {
        String violations = ex.getConstraintViolations().stream()
                .map(v -> {
                    String path = v.getPropertyPath() != null ? v.getPropertyPath().toString() : "";
                    String leaf = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1) : path;
                    return leaf + ": " + friendlyOrDefault(v.getMessage(), "invalid value");
                })
                .collect(Collectors.joining(" · "));
        String message = violations.isBlank() ? "Please double-check your entries and try again." : violations;
        log.warn("Constraint violation at '{}': {}", safeUri(request), ExceptionLogSanitizer.sanitize(message));
        return responses.json(HttpStatus.BAD_REQUEST, message, request);
    }

    /** Handles malformed JSON request bodies as HTTP 400. */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleMessageNotReadable(
            HttpMessageNotReadableException ex, HttpServletRequest request) {
        Throwable root = ex.getMostSpecificCause();
        String firstLine = ExceptionLogSanitizer.firstLine(root.getMessage());
        String detail = firstLine.isEmpty() ? safeMsg(ex) : ExceptionLogSanitizer.sanitize(firstLine);
        log.warn("Message not readable at '{}': {}", safeUri(request), detail);
        return responses.json(HttpStatus.BAD_REQUEST, "We couldn’t read those details. Please refresh and try again.", request);
    }

    /** Handles transaction commit failures, delegating wrapped constraint violations to HTTP 400. */
    @ExceptionHandler(TransactionSystemException.class)
    public ResponseEntity<ErrorResponse> handleTransactionSystemException(
            TransactionSystemException ex, HttpServletRequest request) {
        if (ex.getRootCause() instanceof ConstraintViolationException cve) {
            return handleConstraintViolation(cve, request);
        }
        log.error("Transaction failure at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.INTERNAL_SERVER_ERROR, "We couldn’t save your changes right now. Please try again.", request);
    }

    /** Handles JPA/Spring optimistic lock conflicts as HTTP 409. */
    @ExceptionHandler({OptimisticLockingFailureException.class, OptimisticLockException.class})
    public ResponseEntity<ErrorResponse> handleOptimisticLock(Exception ex, HttpServletRequest request) {
        log.warn("Optimistic lock conflict at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(
                HttpStatus.CONFLICT, "The resource was modified by another operation. Please reload and try again.", request);
    }

    /** Handles query/path parameter type mismatches as HTTP 400. */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> handleTypeMismatch(
            MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        log.warn("Type mismatch at '{}': parameter '{}' with value '{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getName()), ExceptionLogSanitizer.sanitize(ex.getValue()));
        return responses.json(HttpStatus.BAD_REQUEST, "Invalid parameter value.", request);
    }

    /** Handles invalid date strings as HTTP 400 with sanitized input echo. */
    @ExceptionHandler(DateTimeParseException.class)
    public ResponseEntity<ErrorResponse> handleDateTimeParseException(
            DateTimeParseException ex, HttpServletRequest request) {
        String sanitized = ExceptionLogSanitizer.sanitize(ex.getParsedString(), MAX_DATE_INPUT_LENGTH);
        log.warn("Invalid date format at '{}': parsedString='{}', errorIndex={}",
                safeUri(request), sanitized, ex.getErrorIndex());
        return responses.json(
                HttpStatus.BAD_REQUEST, "Invalid date format: '" + sanitized + "'. Expected format: yyyy-MM-dd", request);
    }

    /** Handles explicit {@link ForbiddenException} as HTTP 403. */
    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ErrorResponse> handleForbidden(ForbiddenException ex, HttpServletRequest request) {
        log.warn("Forbidden at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.FORBIDDEN, ex.getMessage(), request);
    }

    /** Handles Spring Security {@link AccessDeniedException} as HTTP 403 (HTML or JSON). */
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<?> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) {
        log.warn("Access denied at '{}': {}", safeUri(request), safeMsg(ex));
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.FORBIDDEN.value());
        }
        String message = ex.getMessage() != null && !ex.getMessage().isBlank()
                ? "Access is denied: " + ex.getMessage() : "Access is denied.";
        return responses.json(HttpStatus.FORBIDDEN.value(), HttpStatus.FORBIDDEN.getReasonPhrase(), message, request, null, true);
    }

    /** Handles oversized multipart uploads as HTTP 413. */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ErrorResponse> handleMaxUploadSize(
            MaxUploadSizeExceededException ex, HttpServletRequest request) {
        log.warn("Max upload size exceeded at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.CONTENT_TOO_LARGE, "Uploaded file exceeds maximum allowed size limit.", request);
    }

    /** Handles email delivery failures as HTTP 503 without exposing internal SMTP details. */
    @ExceptionHandler(EmailDeliveryException.class)
    public ResponseEntity<ErrorResponse> handleEmailDeliveryException(
            EmailDeliveryException ex, HttpServletRequest request) {
        log.error("Email delivery failed at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.SERVICE_UNAVAILABLE, "Email delivery service is currently unavailable.", request);
    }

    /** Handles Spring Mail failures as HTTP 503. */
    @ExceptionHandler(MailException.class)
    public ResponseEntity<ErrorResponse> handleMailException(MailException ex, HttpServletRequest request) {
        log.error("Mail service error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.SERVICE_UNAVAILABLE, "Email delivery service is currently unavailable.", request);
    }

    /** Handles async servlet timeouts as HTTP 503. */
    @ExceptionHandler(AsyncRequestTimeoutException.class)
    public ResponseEntity<ErrorResponse> handleAsyncTimeout(
            AsyncRequestTimeoutException ex, HttpServletRequest request) {
        log.warn("Async request timeout at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.SERVICE_UNAVAILABLE, "Request processing timed out. Please try again.", request);
    }

    /** Handles user-facing import validation errors as HTTP 400. */
    @ExceptionHandler(ImportException.class)
    public ResponseEntity<ErrorResponse> handleImportException(ImportException ex, HttpServletRequest request) {
        log.warn("Import failure at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.BAD_REQUEST, ex.getMessage(), request);
    }

    /** Handles export generation failures as HTTP 500 without leaking internal paths or stack details. */
    @ExceptionHandler(ExportException.class)
    public ResponseEntity<ErrorResponse> handleExportException(ExportException ex, HttpServletRequest request) {
        log.error("Export generation error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to generate export. Please try again later.", request);
    }

    /** Handles file storage failures as HTTP 500 without leaking filesystem paths or IO errors. */
    @ExceptionHandler(FileStorageException.class)
    public ResponseEntity<ErrorResponse> handleFileStorageException(
            FileStorageException ex, HttpServletRequest request) {
        log.error("File storage error at '{}': {}", safeUri(request), safeMsg(ex), ex);
        return responses.json(
                HttpStatus.INTERNAL_SERVER_ERROR, "Failed to store or retrieve the file. Please try again later.", request);
    }

    /** Catch-all handler escalating wrapped DB failures to HTTP 503 and returning safe HTTP 500 otherwise. */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<?> handleGeneric(Exception ex, HttpServletRequest request) {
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

    private static String friendlyOrDefault(String message, String fallback) {
        if (message == null || message.isBlank()) {
            return fallback;
        }
        String trimmed = message.trim();
        if (trimmed.startsWith("java.") || trimmed.startsWith("org.") || trimmed.startsWith("jakarta.")
                || trimmed.contains("NullPointerException") || trimmed.contains("SQLException")) {
            return fallback;
        }
        return trimmed;
    }

    private static String safeUri(HttpServletRequest request) {
        return request != null ? ExceptionLogSanitizer.sanitize(request.getRequestURI()) : "";
    }

    private static String safeMsg(Throwable ex) {
        return ex != null ? ExceptionLogSanitizer.sanitize(ex.getMessage()) : "";
    }
}
