package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.common.ErrorResponse;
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
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.OptimisticLockException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.hibernate.exception.JDBCConnectionException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.dao.TransientDataAccessException;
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
import java.util.List;
import java.util.NoSuchElementException;

/**
 * Global exception handler for the Expense Tracker REST API and browser error pages.
 * Delegates domain/infrastructure exceptions to {@link DomainAndInfraExceptionDelegate}
 * and Spring MVC/validation exceptions to {@link WebAndValidationExceptionDelegate}.
 *
 * @author Yogeshwaran
 * @version 2.0
 * @see ErrorResponse
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private final DomainAndInfraExceptionDelegate domainDelegate;
    private final WebAndValidationExceptionDelegate webDelegate;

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
        List<DataIntegrityMessageResolver> resolvers = constraintResolvers != null ? List.copyOf(constraintResolvers) : List.of();
        ErrorResponseFactory responses = new ErrorResponseFactory(clock);
        this.domainDelegate = new DomainAndInfraExceptionDelegate(resolvers, responses);
        this.webDelegate = new WebAndValidationExceptionDelegate(responses);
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

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) { return domainDelegate.handleIllegalArgument(ex, request); }

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<ErrorResponse> handleBadRequest(BadRequestException ex, HttpServletRequest request) { return domainDelegate.handleBadRequest(ex, request); }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ErrorResponse> handleIllegalState(IllegalStateException ex, HttpServletRequest request) { return domainDelegate.handleIllegalState(ex, request); }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ErrorResponse> handleConflict(ConflictException ex, HttpServletRequest request) { return domainDelegate.handleConflict(ex, request); }

    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(NoSuchElementException ex, HttpServletRequest request) { return domainDelegate.handleNotFound(ex, request); }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleResourceNotFound(ResourceNotFoundException ex, HttpServletRequest request) { return domainDelegate.handleResourceNotFound(ex, request); }

    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleEntityNotFound(EntityNotFoundException ex, HttpServletRequest request) { return domainDelegate.handleEntityNotFound(ex, request); }

    @ExceptionHandler(EmptyResultDataAccessException.class)
    public ResponseEntity<ErrorResponse> handleEmptyResultDataAccess(EmptyResultDataAccessException ex, HttpServletRequest request) { return domainDelegate.handleEmptyResultDataAccess(ex, request); }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrityViolation(DataIntegrityViolationException ex, HttpServletRequest request) { return domainDelegate.handleDataIntegrityViolation(ex, request); }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ErrorResponse> handleResponseStatus(ResponseStatusException ex, HttpServletRequest request) { return webDelegate.handleResponseStatus(ex, request); }

    @ExceptionHandler({DataAccessResourceFailureException.class, TransientDataAccessException.class, CannotCreateTransactionException.class, JDBCConnectionException.class, DatabaseUnavailableException.class})
    public ResponseEntity<?> handleDatabaseUnavailable(Exception ex, HttpServletRequest request) { return domainDelegate.handleDatabaseUnavailable(ex, request); }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<?> handleDataAccessError(DataAccessException ex, HttpServletRequest request) { return domainDelegate.handleDataAccessError(ex, request); }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<?> handleAuthenticationException(AuthenticationException ex, HttpServletRequest request) { return domainDelegate.handleAuthenticationException(ex, request); }

    @ExceptionHandler(RateLimitExceededException.class)
    public ResponseEntity<ErrorResponse> handleRateLimitExceeded(RateLimitExceededException ex, HttpServletRequest request) { return domainDelegate.handleRateLimitExceeded(ex, request); }

    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ErrorResponse> handleMissingMultipartPart(MissingServletRequestPartException ex, HttpServletRequest request) { return webDelegate.handleMissingMultipartPart(ex, request); }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ErrorResponse> handleMissingRequestParameter(MissingServletRequestParameterException ex, HttpServletRequest request) { return webDelegate.handleMissingRequestParameter(ex, request); }

    @ExceptionHandler(MissingPathVariableException.class)
    public ResponseEntity<ErrorResponse> handleMissingPathVariable(MissingPathVariableException ex, HttpServletRequest request) { return webDelegate.handleMissingPathVariable(ex, request); }

    @ExceptionHandler(MissingRequestHeaderException.class)
    public ResponseEntity<ErrorResponse> handleMissingRequestHeader(MissingRequestHeaderException ex, HttpServletRequest request) { return webDelegate.handleMissingRequestHeader(ex, request); }

    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ErrorResponse> handleMultipartException(MultipartException ex, HttpServletRequest request) { return webDelegate.handleMultipartException(ex, request); }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex, HttpServletRequest request) { return webDelegate.handleMethodNotSupported(ex, request); }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleMediaTypeNotSupported(HttpMediaTypeNotSupportedException ex, HttpServletRequest request) { return webDelegate.handleMediaTypeNotSupported(ex, request); }

    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<ErrorResponse> handleMediaTypeNotAcceptable(HttpMediaTypeNotAcceptableException ex, HttpServletRequest request) { return webDelegate.handleMediaTypeNotAcceptable(ex, request); }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<?> handleNoResourceFound(NoResourceFoundException ex, HttpServletRequest request) { return webDelegate.handleNoResourceFound(ex, request); }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationErrors(MethodArgumentNotValidException ex, HttpServletRequest request) { return webDelegate.handleValidationErrors(ex, request); }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ErrorResponse> handleConstraintViolation(ConstraintViolationException ex, HttpServletRequest request) { return webDelegate.handleConstraintViolation(ex, request); }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> handleMessageNotReadable(HttpMessageNotReadableException ex, HttpServletRequest request) { return webDelegate.handleMessageNotReadable(ex, request); }

    @ExceptionHandler(TransactionSystemException.class)
    public ResponseEntity<ErrorResponse> handleTransactionSystemException(TransactionSystemException ex, HttpServletRequest request) { return domainDelegate.handleTransactionSystemException(ex, request, webDelegate); }

    @ExceptionHandler({OptimisticLockingFailureException.class, OptimisticLockException.class})
    public ResponseEntity<ErrorResponse> handleOptimisticLock(Exception ex, HttpServletRequest request) { return domainDelegate.handleOptimisticLock(ex, request); }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ErrorResponse> handleTypeMismatch(MethodArgumentTypeMismatchException ex, HttpServletRequest request) { return webDelegate.handleTypeMismatch(ex, request); }

    @ExceptionHandler(DateTimeParseException.class)
    public ResponseEntity<ErrorResponse> handleDateTimeParseException(DateTimeParseException ex, HttpServletRequest request) { return webDelegate.handleDateTimeParseException(ex, request); }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ErrorResponse> handleForbidden(ForbiddenException ex, HttpServletRequest request) { return domainDelegate.handleForbidden(ex, request); }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<?> handleAccessDenied(AccessDeniedException ex, HttpServletRequest request) { return domainDelegate.handleAccessDenied(ex, request); }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ErrorResponse> handleMaxUploadSize(MaxUploadSizeExceededException ex, HttpServletRequest request) { return webDelegate.handleMaxUploadSize(ex, request); }

    @ExceptionHandler(EmailDeliveryException.class)
    public ResponseEntity<ErrorResponse> handleEmailDeliveryException(EmailDeliveryException ex, HttpServletRequest request) { return domainDelegate.handleEmailDeliveryException(ex, request); }

    @ExceptionHandler(MailException.class)
    public ResponseEntity<ErrorResponse> handleMailException(MailException ex, HttpServletRequest request) { return domainDelegate.handleMailException(ex, request); }

    @ExceptionHandler(AsyncRequestTimeoutException.class)
    public ResponseEntity<ErrorResponse> handleAsyncTimeout(AsyncRequestTimeoutException ex, HttpServletRequest request) { return webDelegate.handleAsyncTimeout(ex, request); }

    @ExceptionHandler(ImportException.class)
    public ResponseEntity<ErrorResponse> handleImportException(ImportException ex, HttpServletRequest request) { return domainDelegate.handleImportException(ex, request); }

    @ExceptionHandler(ExportException.class)
    public ResponseEntity<ErrorResponse> handleExportException(ExportException ex, HttpServletRequest request) { return domainDelegate.handleExportException(ex, request); }

    @ExceptionHandler(FileStorageException.class)
    public ResponseEntity<ErrorResponse> handleFileStorageException(FileStorageException ex, HttpServletRequest request) { return domainDelegate.handleFileStorageException(ex, request); }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<?> handleGeneric(Exception ex, HttpServletRequest request) { return domainDelegate.handleGeneric(ex, request); }
}
