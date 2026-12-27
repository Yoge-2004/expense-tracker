package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.web.BrowserErrorPageController;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingPathVariableException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static com.example.expensetracker.infrastructure.exception.handler.DomainAndInfraExceptionDelegate.friendlyOrDefault;
import static com.example.expensetracker.infrastructure.exception.handler.DomainAndInfraExceptionDelegate.safeMsg;
import static com.example.expensetracker.infrastructure.exception.handler.DomainAndInfraExceptionDelegate.safeUri;

/**
 * Delegate handling Spring MVC, HTTP negotiation, multipart, and Bean Validation
 * exceptions for {@link GlobalExceptionHandler}.
 */
@Slf4j
final class WebAndValidationExceptionDelegate {

    private static final int MAX_DATE_INPUT_LENGTH = 64;

    private final ErrorResponseFactory responses;

    WebAndValidationExceptionDelegate(ErrorResponseFactory responses) {
        this.responses = responses;
    }

    ResponseEntity<ErrorResponse> handleResponseStatus(ResponseStatusException ex, HttpServletRequest request) {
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

    ResponseEntity<ErrorResponse> handleMissingMultipartPart(MissingServletRequestPartException ex, HttpServletRequest request) {
        log.warn("Missing multipart request part at '{}': part='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getRequestPartName()));
        return responses.json(HttpStatus.BAD_REQUEST, "Required multipart file part is missing.", request);
    }

    ResponseEntity<ErrorResponse> handleMissingRequestParameter(MissingServletRequestParameterException ex, HttpServletRequest request) {
        log.warn("Missing request parameter at '{}': parameter='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getParameterName()));
        return responses.json(
                HttpStatus.BAD_REQUEST, "Required request parameter '" + ex.getParameterName() + "' is missing", request);
    }

    ResponseEntity<ErrorResponse> handleMissingPathVariable(MissingPathVariableException ex, HttpServletRequest request) {
        log.warn("Missing path variable at '{}': variable='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getVariableName()));
        return responses.json(
                HttpStatus.BAD_REQUEST, "Required path variable '" + ex.getVariableName() + "' is missing", request);
    }

    ResponseEntity<ErrorResponse> handleMissingRequestHeader(MissingRequestHeaderException ex, HttpServletRequest request) {
        log.warn("Missing request header at '{}': header='{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getHeaderName()));
        return responses.json(
                HttpStatus.BAD_REQUEST, "Required request header '" + ex.getHeaderName() + "' is missing", request);
    }

    ResponseEntity<ErrorResponse> handleMultipartException(MultipartException ex, HttpServletRequest request) {
        log.warn("Multipart request failure at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.BAD_REQUEST, "Required multipart file part is missing.", request);
    }

    ResponseEntity<ErrorResponse> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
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

    ResponseEntity<ErrorResponse> handleMediaTypeNotSupported(HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
        log.warn("HTTP Content-Type '{}' not supported for URI '{}'",
                ExceptionLogSanitizer.sanitize(ex.getContentType()), safeUri(request));
        return responses.json(
                HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Content-Type '" + ex.getContentType() + "' is not supported", request);
    }

    ResponseEntity<ErrorResponse> handleMediaTypeNotAcceptable(HttpMediaTypeNotAcceptableException ex, HttpServletRequest request) {
        log.warn("Acceptable media types cannot be produced for URI '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(
                HttpStatus.NOT_ACCEPTABLE, "Could not produce acceptable response format requested by Accept header", request);
    }

    ResponseEntity<?> handleNoResourceFound(NoResourceFoundException ex, HttpServletRequest request) {
        log.warn("No static or routed resource found at '{}': {}", safeUri(request), safeMsg(ex));
        if (BrowserErrorPageController.isBrowserHtmlRequest(request)) {
            return responses.html(HttpStatus.NOT_FOUND.value());
        }
        return responses.json(
                HttpStatus.NOT_FOUND.value(), HttpStatus.NOT_FOUND.getReasonPhrase(),
                "Requested resource was not found.", request, null, true);
    }

    ResponseEntity<ErrorResponse> handleValidationErrors(MethodArgumentNotValidException ex, HttpServletRequest request) {
        List<String> errors = new ArrayList<>();
        ex.getBindingResult().getFieldErrors()
                .forEach(err -> errors.add(err.getField() + ": " + friendlyOrDefault(err.getDefaultMessage(), "invalid value")));
        ex.getBindingResult().getGlobalErrors()
                .forEach(err -> errors.add(friendlyOrDefault(err.getDefaultMessage(), "Please double-check your entries.")));
        String message = errors.isEmpty() ? "Please double-check your entries and try again." : String.join(" · ", errors);
        log.warn("Validation error at '{}': {}", safeUri(request), ExceptionLogSanitizer.sanitize(message));
        return responses.json(HttpStatus.BAD_REQUEST, message, request);
    }

    ResponseEntity<ErrorResponse> handleConstraintViolation(ConstraintViolationException ex, HttpServletRequest request) {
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

    ResponseEntity<ErrorResponse> handleMessageNotReadable(HttpMessageNotReadableException ex, HttpServletRequest request) {
        Throwable root = ex.getMostSpecificCause();
        String firstLine = ExceptionLogSanitizer.firstLine(root.getMessage());
        String detail = firstLine.isEmpty() ? safeMsg(ex) : ExceptionLogSanitizer.sanitize(firstLine);
        log.warn("Message not readable at '{}': {}", safeUri(request), detail);
        return responses.json(HttpStatus.BAD_REQUEST, "We couldn’t read those details. Please refresh and try again.", request);
    }

    ResponseEntity<ErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex, HttpServletRequest request) {
        log.warn("Type mismatch at '{}': parameter '{}' with value '{}'",
                safeUri(request), ExceptionLogSanitizer.sanitize(ex.getName()), ExceptionLogSanitizer.sanitize(ex.getValue()));
        return responses.json(HttpStatus.BAD_REQUEST, "Invalid parameter value.", request);
    }

    ResponseEntity<ErrorResponse> handleDateTimeParseException(DateTimeParseException ex, HttpServletRequest request) {
        String sanitized = ExceptionLogSanitizer.sanitize(ex.getParsedString(), MAX_DATE_INPUT_LENGTH);
        log.warn("Invalid date format at '{}': parsedString='{}', errorIndex={}",
                safeUri(request), sanitized, ex.getErrorIndex());
        return responses.json(
                HttpStatus.BAD_REQUEST, "Invalid date format: '" + sanitized + "'. Expected format: yyyy-MM-dd", request);
    }

    ResponseEntity<ErrorResponse> handleMaxUploadSize(MaxUploadSizeExceededException ex, HttpServletRequest request) {
        log.warn("Max upload size exceeded at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.CONTENT_TOO_LARGE, "Uploaded file exceeds maximum allowed size limit.", request);
    }

    ResponseEntity<ErrorResponse> handleAsyncTimeout(AsyncRequestTimeoutException ex, HttpServletRequest request) {
        log.warn("Async request timeout at '{}': {}", safeUri(request), safeMsg(ex));
        return responses.json(HttpStatus.SERVICE_UNAVAILABLE, "Request processing timed out. Please try again.", request);
    }
}
