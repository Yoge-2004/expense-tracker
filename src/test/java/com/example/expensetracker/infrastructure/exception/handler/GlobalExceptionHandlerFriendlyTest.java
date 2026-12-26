package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.common.ErrorResponse;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;

import java.nio.charset.StandardCharsets;
import java.util.NoSuchElementException;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("GlobalExceptionHandler — user-friendly error messages without leaks")
class GlobalExceptionHandlerFriendlyTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();
    private final MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/expenses");

    @Test
    @DisplayName("masks blank or Java-leaking messages behind friendly fallbacks")
    void masksLeakedOrBlankMessages() {
        ResponseEntity<ErrorResponse> blank = handler.handleIllegalArgument(new IllegalArgumentException("   "), request);
        assertEquals(HttpStatus.BAD_REQUEST, blank.getStatusCode());
        assertNotNull(blank.getBody());
        assertTrue(blank.getBody().message().contains("double-check"));

        ResponseEntity<ErrorResponse> leaked = handler.handleIllegalState(
                new IllegalStateException("java.lang.NullPointerException: boom"), request);
        assertEquals(HttpStatus.CONFLICT, leaked.getStatusCode());
        assertNotNull(leaked.getBody());
        assertFalse(leaked.getBody().message().contains("NullPointerException"));

        ResponseEntity<ErrorResponse> missing = handler.handleNotFound(new NoSuchElementException(), request);
        assertEquals(HttpStatus.NOT_FOUND, missing.getStatusCode());
        assertNotNull(missing.getBody());
        assertTrue(missing.getBody().message().contains("couldn"));
    }

    @Test
    @DisplayName("translates username, email, and foreign-key constraints into plain English")
    void translatesDataIntegrityConstraints() {
        ResponseEntity<ErrorResponse> username = handler.handleDataIntegrityViolation(
                new DataIntegrityViolationException("duplicate key value violates unique constraint uk_users_username"),
                request);
        assertTrue(username.getBody().message().toLowerCase().contains("username"));

        ResponseEntity<ErrorResponse> email = handler.handleDataIntegrityViolation(
                new DataIntegrityViolationException("unique constraint on email"),
                request);
        assertTrue(email.getBody().message().toLowerCase().contains("signing in"));

        ResponseEntity<ErrorResponse> fk = handler.handleDataIntegrityViolation(
                new DataIntegrityViolationException("foreign key constraint fk_expense_category"),
                request);
        assertTrue(fk.getBody().message().toLowerCase().contains("linked"));
    }

    @Test
    @DisplayName("returns calm copy on unreadable JSON payloads")
    void friendlyUnreadableJson() {
        HttpMessageNotReadableException ex = new HttpMessageNotReadableException(
                "JSON parse error: Unexpected character",
                new MockHttpInputMessage("{bad".getBytes(StandardCharsets.UTF_8)));
        ResponseEntity<ErrorResponse> res = handler.handleMessageNotReadable(ex, request);
        assertEquals(HttpStatus.BAD_REQUEST, res.getStatusCode());
        assertNotNull(res.getBody());
        assertFalse(res.getBody().message().toLowerCase().contains("json"));
    }
}
