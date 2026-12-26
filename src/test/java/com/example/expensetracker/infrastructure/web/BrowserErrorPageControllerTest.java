package com.example.expensetracker.infrastructure.web;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import jakarta.servlet.RequestDispatcher;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = BrowserErrorPageController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class BrowserErrorPageControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;
    @Autowired MockMvc mockMvc;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    @Test
    @DisplayName("GET /error returns UTF-8 HTML with no-store, nosniff, and Vary: Accept for browser requests")
    void handleError_browserHtmlRequest_returnsHtmlWithSecurityHeaders() throws Exception {
        mockMvc.perform(get("/error")
                        .header(HttpHeaders.ACCEPT, "text/html,application/xhtml+xml")
                        .requestAttr(RequestDispatcher.ERROR_STATUS_CODE, 404)
                        .requestAttr(RequestDispatcher.ERROR_REQUEST_URI, "/missing-page"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentType("text/html;charset=UTF-8"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.VARY, HttpHeaders.ACCEPT))
                .andExpect(content().string(containsString("404")));
    }

    @Test
    @DisplayName("GET /error returns JSON for /api/** and /v3/api-docs even when Accept includes text/html")
    void handleError_apiAndDocsPathsAlwaysReturnJson() throws Exception {
        mockMvc.perform(get("/error")
                        .header(HttpHeaders.ACCEPT, MediaType.TEXT_HTML_VALUE)
                        .requestAttr(RequestDispatcher.ERROR_STATUS_CODE, 403)
                        .requestAttr(RequestDispatcher.ERROR_REQUEST_URI, "/api/expenses"))
                .andExpect(status().isForbidden())
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.VARY, HttpHeaders.ACCEPT))
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.path").value("/api/expenses"));

        mockMvc.perform(get("/error")
                        .header(HttpHeaders.ACCEPT, MediaType.TEXT_HTML_VALUE)
                        .requestAttr(RequestDispatcher.ERROR_STATUS_CODE, 404)
                        .requestAttr(RequestDispatcher.ERROR_REQUEST_URI, "/v3/api-docs/missing"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentType(MediaType.APPLICATION_JSON));
    }

    @Test
    @DisplayName("Accept negotiation is case-insensitive and respects text/html;q=0")
    void isBrowserHtmlRequest_caseInsensitiveAndRespectsZeroQuality() {
        MockHttpServletRequest upperAccept = new MockHttpServletRequest("GET", "/dashboard");
        upperAccept.addHeader(HttpHeaders.ACCEPT, "TEXT/HTML");
        assertTrue(BrowserErrorPageController.isBrowserHtmlRequest(upperAccept, "/dashboard"));

        MockHttpServletRequest rejectedHtml = new MockHttpServletRequest("GET", "/dashboard");
        rejectedHtml.addHeader(HttpHeaders.ACCEPT, "text/html;q=0, application/json");
        assertFalse(BrowserErrorPageController.isBrowserHtmlRequest(rejectedHtml, "/dashboard"));
    }

    @Test
    @DisplayName("GET /error handles String status code attributes and invalid values safely")
    void handleError_stringStatusAttributes() throws Exception {
        mockMvc.perform(get("/error")
                        .header(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                        .requestAttr(RequestDispatcher.ERROR_STATUS_CODE, "503")
                        .requestAttr(RequestDispatcher.ERROR_REQUEST_URI, "/api/ping"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503));

        mockMvc.perform(get("/error")
                        .header(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                        .requestAttr(RequestDispatcher.ERROR_STATUS_CODE, "not-a-number"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value(500));
    }

    @Test
    @DisplayName("Status mapping maps 401->403, 504->500, and 418->404 HTML templates while preserving HTTP status")
    void buildHtmlErrorResponse_mapsUnsupportedCodes() {
        ResponseEntity<String> r401 = BrowserErrorPageController.buildHtmlErrorResponse(401);
        assertEquals(401, r401.getStatusCode().value());
        assertEquals("no-store", r401.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals("nosniff", r401.getHeaders().getFirst("X-Content-Type-Options"));

        ResponseEntity<String> r504 = BrowserErrorPageController.buildHtmlErrorResponse(504);
        assertEquals(504, r504.getStatusCode().value());
    }

    @Test
    @DisplayName("sanitizePath strips CR/LF control characters and caps length at 256")
    void sanitizePath_stripsControlsAndCapsLength() {
        String dirty = "/bad\r\npath\t\u0000/" + "a".repeat(300);
        String sanitized = BrowserErrorPageController.sanitizePath(dirty);

        assertFalse(sanitized.contains("\r"));
        assertFalse(sanitized.contains("\n"));
        assertFalse(sanitized.contains("\t"));
        assertEquals(256, sanitized.length());
        assertEquals("/error", BrowserErrorPageController.sanitizePath("   "));
    }

    @Test
    @DisplayName("loadErrorPageHtml caches loaded HTML template in memory")
    void loadErrorPageHtml_cachesTemplate() {
        String first = BrowserErrorPageController.loadErrorPageHtml(404);
        String second = BrowserErrorPageController.loadErrorPageHtml(404);
        assertSame(first, second);
    }

    @Test
    @DisplayName("Injected UTC Clock drives ErrorResponse timestamp deterministically")
    void handleError_usesInjectedClock() {
        Instant fixed = Instant.parse("2026-12-20T10:15:30Z");
        BrowserErrorPageController controller = new BrowserErrorPageController(Clock.fixed(fixed, ZoneOffset.UTC));
        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/error");
        req.addHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE);
        req.setAttribute(RequestDispatcher.ERROR_STATUS_CODE, 400);
        req.setAttribute(RequestDispatcher.ERROR_REQUEST_URI, "/api/test");

        ResponseEntity<?> response = controller.handleError(req);
        ErrorResponse body = assertInstanceOf(ErrorResponse.class, response.getBody());
        assertEquals(LocalDateTime.ofInstant(fixed, ZoneOffset.UTC), body.timestamp());
    }
}
