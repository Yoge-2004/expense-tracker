package com.example.expensetracker.infrastructure.security.web;


import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import static org.junit.jupiter.api.Assertions.*;

import com.example.expensetracker.common.ErrorResponse;

class RestSecurityHandlersTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-20T08:15:30Z"), ZoneOffset.UTC);

    private RestAuthenticationEntryPoint entryPoint;
    private RestAccessDeniedHandler accessDeniedHandler;
    private ObjectMapper objectMapper;
    private MockHttpServletRequest request;
    private MockHttpServletResponse response;

    @BeforeEach
    void setUp() {
        entryPoint = new RestAuthenticationEntryPoint(null, FIXED_CLOCK);
        accessDeniedHandler = new RestAccessDeniedHandler(null, FIXED_CLOCK);
        objectMapper = JsonMapper.builder().build();
        request = new MockHttpServletRequest();
        response = new MockHttpServletResponse();
    }

    @Test
    @DisplayName("RestAuthenticationEntryPoint writes 401 JSON ErrorResponse with RFC 9110 and no-store headers")
    void commence_returns401JsonErrorResponse() throws IOException {
        request.setRequestURI("/api/expenses/user/1");
        BadCredentialsException authEx = new BadCredentialsException("Bad credentials");

        entryPoint.commence(request, response, authEx);

        assertEquals(401, response.getStatus());
        assertNotNull(response.getContentType());
        assertTrue(response.getContentType().startsWith(MediaType.APPLICATION_JSON_VALUE));
        assertEquals("UTF-8", response.getCharacterEncoding());
        assertEquals(RestAuthenticationEntryPoint.WWW_AUTHENTICATE_BEARER, response.getHeader("WWW-Authenticate"));
        assertEquals("no-store", response.getHeader("Cache-Control"));
        assertEquals("no-cache", response.getHeader("Pragma"));
        assertEquals("Accept", response.getHeader("Vary"));

        String rawJson = response.getContentAsString();
        assertTrue(rawJson.contains("\"timestamp\":\"2026-12-20T08:15:30\""),
                "Fallback mapper must serialize timestamp as ISO-8601 string, got: " + rawJson);

        ErrorResponse errorResponse = objectMapper.readValue(rawJson, ErrorResponse.class);
        assertEquals(401, errorResponse.status());
        assertEquals("Unauthorized", errorResponse.error());
        assertEquals("/api/expenses/user/1", errorResponse.path());
        assertNotNull(errorResponse.timestamp());
    }

    @Test
    @DisplayName("RestAccessDeniedHandler writes 403 JSON ErrorResponse with no-store and Vary headers")
    void handle_returns403JsonErrorResponse() throws IOException {
        request.setRequestURI("/api/users/99/profile");
        AccessDeniedException accessDenied = new AccessDeniedException("Access denied.");

        accessDeniedHandler.handle(request, response, accessDenied);

        assertEquals(403, response.getStatus());
        assertNotNull(response.getContentType());
        assertTrue(response.getContentType().startsWith(MediaType.APPLICATION_JSON_VALUE));
        assertEquals("UTF-8", response.getCharacterEncoding());
        assertNull(response.getHeader("WWW-Authenticate"));
        assertEquals("no-store", response.getHeader("Cache-Control"));
        assertEquals("Accept", response.getHeader("Vary"));

        String rawJson = response.getContentAsString();
        assertTrue(rawJson.contains("\"timestamp\":\"2026-12-20T08:15:30\""));

        ErrorResponse errorResponse = objectMapper.readValue(rawJson, ErrorResponse.class);
        assertEquals(403, errorResponse.status());
        assertEquals("Forbidden", errorResponse.error());
        assertEquals("/api/users/99/profile", errorResponse.path());
        assertNotNull(errorResponse.timestamp());
    }

    @Test
    @DisplayName("RestAuthenticationEntryPoint writes 404 HTML for browser navigation requests")
    void commence_browserHtmlRequest_returns404Html() throws IOException {
        request.setRequestURI("/secret-admin");
        request.addHeader("Accept", "text/html,application/xhtml+xml");

        entryPoint.commence(request, response, new BadCredentialsException("No token"));

        assertEquals(404, response.getStatus());
        assertTrue(response.getContentType().startsWith(MediaType.TEXT_HTML_VALUE));
        assertEquals("UTF-8", response.getCharacterEncoding());
        assertEquals("no-store", response.getHeader("Cache-Control"));
        assertEquals("Accept", response.getHeader("Vary"));
        assertNull(response.getHeader("WWW-Authenticate"));
        assertFalse(response.getContentAsString().isBlank());
    }

    @Test
    @DisplayName("RestAccessDeniedHandler writes 403 HTML for browser navigation requests")
    void handle_browserHtmlRequest_returns403Html() throws IOException {
        request.setRequestURI("/admin");
        request.addHeader("Accept", "text/html");

        accessDeniedHandler.handle(request, response, new AccessDeniedException("Forbidden"));

        assertEquals(403, response.getStatus());
        assertTrue(response.getContentType().startsWith(MediaType.TEXT_HTML_VALUE));
        assertEquals("UTF-8", response.getCharacterEncoding());
        assertEquals("no-store", response.getHeader("Cache-Control"));
        assertEquals("Accept", response.getHeader("Vary"));
        assertFalse(response.getContentAsString().isBlank());
    }

    @Test
    @DisplayName("Handlers short-circuit cleanly when response is already committed")
    void handlers_alreadyCommittedResponse_doNotOverwrite() throws IOException {
        response.setStatus(200);
        response.setCommitted(true);

        entryPoint.commence(request, response, new BadCredentialsException("late"));
        accessDeniedHandler.handle(request, response, new AccessDeniedException("late"));

        assertEquals(200, response.getStatus());
        assertEquals("", response.getContentAsString());
    }

    @Test
    @DisplayName("Handlers handle null exceptions safely without NullPointerException")
    void handlers_nullException_doNotThrow() throws IOException {
        request.setRequestURI("/api/protected");
        assertDoesNotThrow(() -> entryPoint.commence(request, response, null));
        assertEquals(401, response.getStatus());

        MockHttpServletResponse secondResponse = new MockHttpServletResponse();
        assertDoesNotThrow(() -> accessDeniedHandler.handle(request, secondResponse, null));
        assertEquals(403, secondResponse.getStatus());
    }

    @Test
    @DisplayName("sanitizeForLog strips CR, LF, tab, and control characters to prevent log forging")
    void sanitizeForLog_stripsControlCharacters() {
        assertEquals("", SecurityErrorResponseWriter.sanitizeForLog(null));
        assertEquals("/api/test", SecurityErrorResponseWriter.sanitizeForLog("/api/test"));
        assertEquals("/api/a  FAKE LOG b",
                SecurityErrorResponseWriter.sanitizeForLog("/api/a\r\nFAKE LOG\tb"));
    }
}
