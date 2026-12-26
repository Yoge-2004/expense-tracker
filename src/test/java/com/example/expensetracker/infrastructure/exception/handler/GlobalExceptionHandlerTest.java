package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.exception.FileStorageException;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;

import com.example.expensetracker.common.ErrorResponse;
import jakarta.persistence.EntityNotFoundException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import jakarta.validation.Path;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.validation.ObjectError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class GlobalExceptionHandlerTest {

    private static final Instant FIXED_INSTANT = Instant.parse("2026-12-20T08:30:00Z");
    private static final Clock FIXED_CLOCK = Clock.fixed(FIXED_INSTANT, ZoneOffset.UTC);

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler(List.of(), FIXED_CLOCK);
    private final HttpServletRequest request = request("/api/test");

    @Test
    void dateTimeParseExceptionMapsToBadRequestWithSanitizedMessage() {
        var ex = new DateTimeParseException("Text 'bad-date' could not be parsed", "bad-date\r\nforged", 0);
        var response = handler.handleDateTimeParseException(ex, request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(400, response.getBody().status());
        assertEquals("Invalid date format: 'bad-dateforged'. Expected format: yyyy-MM-dd",
                response.getBody().message());
        assertEquals("/api/test", response.getBody().path());
        assertNoStoreHeaders(response);
    }

    @Test
    void illegalArgumentMapsToBadRequestWithUtcTimestampAndNoStoreHeaders() {
        ResponseEntity<ErrorResponse> response =
                handler.handleIllegalArgument(new IllegalArgumentException("Invalid value"), request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(400, response.getBody().status());
        assertEquals("Invalid value", response.getBody().message());
        assertEquals("/api/test", response.getBody().path());
        assertEquals(LocalDateTime.ofInstant(FIXED_INSTANT, ZoneOffset.UTC), response.getBody().timestamp());
        assertNoStoreHeaders(response);
    }

    @Test
    void illegalStateMapsToConflict() {
        var response = handler.handleIllegalState(new IllegalStateException("Already exists"), request);

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(409, response.getBody().status());
        assertEquals("Conflict", response.getBody().error());
        assertEquals("Already exists", response.getBody().message());
    }

    @Test
    void notFoundMapsToNotFound() {
        var response = handler.handleNotFound(new NoSuchElementException("Missing resource"), request);

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(404, response.getBody().status());
        assertEquals("Missing resource", response.getBody().message());
    }

    @Test
    void entityNotFoundRedactsInternalJpaClassNames() {
        var ex = new EntityNotFoundException("Unable to find com.example.expensetracker.domain.user.User with id 42");
        var response = handler.handleEntityNotFound(ex, request);

        assertEquals(HttpStatus.NOT_FOUND, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals("Requested resource was not found.", response.getBody().message());
        assertFalse(response.getBody().message().contains("com.example"));
    }

    @Test
    void authenticationBadCredentialsUsesGenericSafeMessage() {
        var response = handler.handleAuthenticationException(new BadCredentialsException("Bad credentials"), request);

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals(401, body.status());
        assertEquals("Authentication Failed", body.error());
        assertEquals("Invalid email/username or password", body.message());
        assertNoStoreHeaders(response);
    }

    @Test
    void authenticationFailurePreservesNonSensitiveMessage() {
        var response = handler.handleAuthenticationException(
                new BadCredentialsException("Account is disabled"), request);

        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals("Account is disabled", body.message());
    }

    @Test
    void databaseFailureReturnsServiceUnavailableWithoutLeakingDatabaseDetails() {
        var databaseFailure = new DataAccessResourceFailureException(
                "jdbc:postgresql://secret-host:5432/expenses password=secret");

        var response = handler.handleDatabaseUnavailable(databaseFailure, request);

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, response.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals(503, body.status());
        assertEquals("Unable to connect to the server. Please try again in a few moments.", body.message());
        assertFalse(body.message().contains("secret-host"));
        assertFalse(body.message().contains("password"));
        assertNoStoreHeaders(response);
        assertEquals(HttpHeaders.ACCEPT, response.getHeaders().getFirst(HttpHeaders.VARY));
    }

    @Test
    void databaseFailureForBrowserHtmlRequestReturnsHtmlErrorPageWithHeaders() {
        HttpServletRequest browserRequest = browserRequest("/dashboard");
        var response = handler.handleDatabaseUnavailable(
                new DataAccessResourceFailureException("db offline"), browserRequest);

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, response.getStatusCode());
        assertInstanceOf(String.class, response.getBody());
        assertTrue(MediaType.TEXT_HTML.isCompatibleWith(response.getHeaders().getContentType()));
        assertNoStoreHeaders(response);
        assertEquals(HttpHeaders.ACCEPT, response.getHeaders().getFirst(HttpHeaders.VARY));
    }

    @Test
    void rateLimitIncludesRetryAfterHeaderAndClampsNonPositiveValues() {
        var positive = handler.handleRateLimitExceeded(new RateLimitExceededException("Too many requests", 30), request);
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, positive.getStatusCode());
        assertEquals("30", positive.getHeaders().getFirst(HttpHeaders.RETRY_AFTER));
        assertNoStoreHeaders(positive);
        assertNotNull(positive.getBody());
        assertEquals(429, positive.getBody().status());

        var clamped = handler.handleRateLimitExceeded(new RateLimitExceededException("Too many requests", 0), request);
        assertEquals("1", clamped.getHeaders().getFirst(HttpHeaders.RETRY_AFTER));
        assertNoStoreHeaders(clamped);
    }

    @Test
    void methodNotSupportedIncludesAllowHeader() {
        var ex = new HttpRequestMethodNotSupportedException("DELETE", List.of("GET", "POST"));
        var response = handler.handleMethodNotSupported(ex, request);

        assertEquals(HttpStatus.METHOD_NOT_ALLOWED, response.getStatusCode());
        assertEquals(Set.of(HttpMethod.GET, HttpMethod.POST), response.getHeaders().getAllow());
        assertNoStoreHeaders(response);
    }

    @Test
    void responseStatusHandlesStandardAndNonStandardStatusCodes() {
        var standard = handler.handleResponseStatus(
                new ResponseStatusException(HttpStatus.PAYMENT_REQUIRED, "Upgrade required"), request);
        assertEquals(402, standard.getStatusCode().value());
        assertNotNull(standard.getBody());
        assertEquals("Payment Required", standard.getBody().error());
        assertEquals("Upgrade required", standard.getBody().message());

        var custom = handler.handleResponseStatus(
                new ResponseStatusException(HttpStatusCode.valueOf(499), "Client closed request"), request);
        assertEquals(499, custom.getStatusCode().value());
        assertNotNull(custom.getBody());
        assertEquals(499, custom.getBody().status());
        assertEquals("HTTP 499", custom.getBody().error());
        assertEquals("Client closed request", custom.getBody().message());
    }

    @Test
    void validationErrorsIncludeBothFieldAndGlobalErrors() {
        BeanPropertyBindingResult binding = new BeanPropertyBindingResult(new Object(), "passwordForm");
        binding.addError(new FieldError("passwordForm", "email", "must be a valid email"));
        binding.addError(new ObjectError("passwordForm", "passwords must match"));
        var ex = mock(MethodArgumentNotValidException.class);
        when(ex.getBindingResult()).thenReturn(binding);

        var response = handler.handleValidationErrors(ex, request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().message().contains("email: must be a valid email"));
        assertTrue(response.getBody().message().contains("passwords must match"));
    }

    @Test
    void dataIntegrityViolationPrefersCustomResolversThenDefaults() {
        DataIntegrityMessageResolver customResolver = msg -> msg.contains("uk_custom_rule")
                ? Optional.of("Custom conflict message.")
                : Optional.empty();
        var customHandler = new GlobalExceptionHandler(List.of(customResolver), FIXED_CLOCK);

        var customResponse = customHandler.handleDataIntegrityViolation(
                new DataIntegrityViolationException("duplicate key value violates unique constraint \"uk_custom_rule\""),
                request);
        assertEquals(HttpStatus.CONFLICT, customResponse.getStatusCode());
        assertEquals("Custom conflict message.", customResponse.getBody().message());

        var defaultResponse = customHandler.handleDataIntegrityViolation(
                new DataIntegrityViolationException("duplicate key violates uk_category_user"),
                request);
        assertEquals("You already have a category with that name.", defaultResponse.getBody().message());
    }

    @Test
    void exportFileStorageAndEmailDeliveryRedactInternalDetails() {
        var exportResp = handler.handleExportException(
                new ExportException("Failed writing /var/lib/expenses/secret.pdf"), request);
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, exportResp.getStatusCode());
        assertEquals("Failed to generate export. Please try again later.", exportResp.getBody().message());
        assertFalse(exportResp.getBody().message().contains("/var/lib"));

        var storageResp = handler.handleFileStorageException(
                new FileStorageException("Permission denied on /srv/uploads/avatar.png"), request);
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, storageResp.getStatusCode());
        assertEquals("Failed to store or retrieve the file. Please try again later.", storageResp.getBody().message());
        assertFalse(storageResp.getBody().message().contains("/srv/uploads"));

        var emailResp = handler.handleEmailDeliveryException(
                new EmailDeliveryException("SMTP auth failed against smtp.internal:587"), request);
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, emailResp.getStatusCode());
        assertEquals("Email delivery service is currently unavailable.", emailResp.getBody().message());
        assertFalse(emailResp.getBody().message().contains("smtp.internal"));
    }

    @Test
    void noResourceFoundDoesNotEchoRawUriInMessageAndSupportsBrowserHtml() {
        var ex = new NoResourceFoundException(HttpMethod.GET, "/api/missing", "/api/missing");
        var apiResp = handler.handleNoResourceFound(ex, request("/api/missing"));
        assertEquals(HttpStatus.NOT_FOUND, apiResp.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, apiResp.getBody());
        assertEquals("Requested resource was not found.", body.message());
        assertEquals(HttpHeaders.ACCEPT, apiResp.getHeaders().getFirst(HttpHeaders.VARY));

        var htmlResp = handler.handleNoResourceFound(ex, browserRequest("/missing-page"));
        assertEquals(HttpStatus.NOT_FOUND, htmlResp.getStatusCode());
        assertInstanceOf(String.class, htmlResp.getBody());
        assertEquals(HttpHeaders.ACCEPT, htmlResp.getHeaders().getFirst(HttpHeaders.VARY));
        assertNoStoreHeaders(htmlResp);
    }

    @Test
    void missingMultipartPartMapsToBadRequestWithoutExposingPartName() {
        var ex = new MissingServletRequestPartException("file");
        var response = handler.handleMissingMultipartPart(ex, request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(400, response.getBody().status());
        assertEquals("Required multipart file part is missing.", response.getBody().message());
    }

    @Test
    void genericUnexpectedFailureUsesSafeMessage() {
        var response = handler.handleGeneric(new RuntimeException("internal secret details"), request);

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals(500, body.status());
        assertEquals("Unexpected error occurred", body.message());
        assertFalse(body.message().contains("internal secret details"));
        assertEquals(HttpHeaders.ACCEPT, response.getHeaders().getFirst(HttpHeaders.VARY));
    }

    @Test
    void accessDeniedReturnsForbiddenWithVaryAndNoStoreHeaders() {
        var response = handler.handleAccessDenied(new AccessDeniedException("insufficient permission"), request);

        assertEquals(HttpStatus.FORBIDDEN, response.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals(403, body.status());
        assertEquals("Access is denied: insufficient permission", body.message());
        assertNoStoreHeaders(response);
        assertEquals(HttpHeaders.ACCEPT, response.getHeaders().getFirst(HttpHeaders.VARY));
    }

    @Test
    void oversizedUploadReturnsContentTooLarge() {
        var response = handler.handleMaxUploadSize(new MaxUploadSizeExceededException(4096), request);

        assertEquals(HttpStatus.CONTENT_TOO_LARGE, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(413, response.getBody().status());
        assertEquals("Uploaded file exceeds maximum allowed size limit.", response.getBody().message());
    }

    @Test
    void malformedJsonHandlesNewlineOnlyMessagesSafely() {
        var response = handler.handleMessageNotReadable(
                new HttpMessageNotReadableException("\r\n\n", (Throwable) null, null), request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(400, response.getBody().status());
        assertEquals("We couldn’t read those details. Please refresh and try again.", response.getBody().message());
    }

    @Test
    void typeMismatchReturnsGenericBadRequestMessage() {
        var ex = mock(MethodArgumentTypeMismatchException.class);
        when(ex.getName()).thenReturn("userId");
        when(ex.getValue()).thenReturn("not-a-number\r\nINJECTED");

        var response = handler.handleTypeMismatch(ex, request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals("Invalid parameter value.", response.getBody().message());
    }

    @Test
    void databaseCauseInsideAuthenticationExceptionIsMappedToServiceUnavailable() {
        var databaseFailure = new DataAccessResourceFailureException("database offline");
        var authFailure = new BadCredentialsException("Authentication failed", databaseFailure);

        var response = handler.handleAuthenticationException(authFailure, request);

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, response.getStatusCode());
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals(503, body.status());
        assertEquals("Unable to connect to the server. Please try again in a few moments.", body.message());
    }

    @Test
    void cyclicCauseChainDoesNotInfiniteLoop() {
        RuntimeException a = new RuntimeException("cycle-a");
        RuntimeException b = new RuntimeException("cycle-b", a);
        a.initCause(b);

        assertNull(DatabaseCauseInspector.findDatabaseUnavailableCause(a));
        var response = handler.handleGeneric(a, request);
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
    }

    @Test
    void transactionSystemExceptionDelegatesWrappedConstraintViolation() {
        @SuppressWarnings("unchecked")
        ConstraintViolation<Object> violation = mock(ConstraintViolation.class);
        Path propertyPath = mock(Path.class);
        when(propertyPath.toString()).thenReturn("amount");
        when(violation.getPropertyPath()).thenReturn(propertyPath);
        when(violation.getMessage()).thenReturn("must be positive");

        var cve = new ConstraintViolationException(Set.of(violation));
        var txEx = new TransactionSystemException("Could not commit JPA transaction", cve);

        var response = handler.handleTransactionSystemException(txEx, request);

        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        assertEquals("amount: must be positive", response.getBody().message());
    }

    @Test
    void optimisticLockMapsToConflict() {
        var response = handler.handleOptimisticLock(new OptimisticLockingFailureException("stale version"), request);

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertEquals("The resource was modified by another operation. Please reload and try again.",
                response.getBody().message());
    }

    @Test
    void logSanitizerStripsControlCharsAndTruncates() {
        assertEquals("cleanline", ExceptionLogSanitizer.sanitize("clean\r\n\t\0line", 64));
        assertEquals("abcde...", ExceptionLogSanitizer.sanitize("abcdefghij", 5));
        assertEquals("", ExceptionLogSanitizer.firstLine("\r\n\n"));
        assertEquals("first", ExceptionLogSanitizer.firstLine("  first  \nsecond"));
    }

    @Test
    void responseAlwaysIncludesRequestPath() {
        HttpServletRequest otherRequest = request("/api/auth/login");
        var response = handler.handleGeneric(new RuntimeException("boom"), otherRequest);

        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals("/api/auth/login", body.path());
    }

    private static void assertNoStoreHeaders(ResponseEntity<?> response) {
        assertEquals("no-store", response.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals("no-cache", response.getHeaders().getFirst(HttpHeaders.PRAGMA));
    }

    private static HttpServletRequest request(String uri) {
        HttpServletRequest req = mock(HttpServletRequest.class);
        when(req.getRequestURI()).thenReturn(uri);
        return req;
    }

    private static HttpServletRequest browserRequest(String uri) {
        HttpServletRequest req = request(uri);
        when(req.getHeader(HttpHeaders.ACCEPT)).thenReturn("text/html,application/xhtml+xml");
        return req;
    }
}
