package com.example.expensetracker.infrastructure.security.web;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * Unit tests for {@link BrowserSessionCookieService} covering cookie attributes,
 * RFC 9110 bearer detection, forwarded HTTPS handling, and CSRF round-trips.
 */
class BrowserSessionCookieServiceTest {

    private BrowserSessionCookieService service;

    @BeforeEach
    void setUp() {
        service = new BrowserSessionCookieService();
        ReflectionTestUtils.setField(service, "jwtExpirationMillis", 3_600_000L);
        ReflectionTestUtils.setField(service, "secureCookies", false);
        ReflectionTestUtils.setField(service, "jwtSecret", "test-jwt-secret-key-at-least-32-chars");
        service.initCsrfKey();
    }

    @Test
    void extractCookieSkipsBlankValuesAndHandlesNulls() {
        assertNull(BrowserSessionCookieService.extractCookie(null, "ET_SESSION"));
        MockHttpServletRequest emptyReq = new MockHttpServletRequest();
        assertNull(BrowserSessionCookieService.extractCookie(emptyReq, null));
        assertNull(BrowserSessionCookieService.extractCookie(emptyReq, "ET_SESSION"));

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setCookies(new Cookie("ET_SESSION", "   "), new Cookie("ET_SESSION", "valid-jwt"));
        assertEquals("valid-jwt", BrowserSessionCookieService.extractCookie(req, "ET_SESSION"));
    }

    @Test
    void isBearerAuthorizationMatchesCaseInsensitivelyAndRejectsEmptyToken() {
        assertTrue(BrowserSessionCookieService.isBearerAuthorization("Bearer abc.def"));
        assertTrue(BrowserSessionCookieService.isBearerAuthorization("bearer x"));
        assertFalse(BrowserSessionCookieService.isBearerAuthorization("Bearer "));
        assertFalse(BrowserSessionCookieService.isBearerAuthorization("Basic abc"));
        assertFalse(BrowserSessionCookieService.isBearerAuthorization(null));
    }

    @Test
    void issueIfBrowserRespectsHeaderAndSetsExpectedCookieAttributes() {
        MockHttpServletRequest apiReq = new MockHttpServletRequest();
        MockHttpServletResponse apiResp = new MockHttpServletResponse();
        assertFalse(service.issueIfBrowser(apiReq, apiResp, "jwt-1"));
        assertTrue(apiResp.getHeaders("Set-Cookie").isEmpty());

        MockHttpServletRequest browserReq = new MockHttpServletRequest();
        browserReq.addHeader(BrowserSessionCookieService.BROWSER_HEADER, "1");
        browserReq.addHeader("X-Forwarded-Proto", "https, http");
        MockHttpServletResponse browserResp = new MockHttpServletResponse();

        assertTrue(service.issueIfBrowser(browserReq, browserResp, "jwt-1", true));
        List<String> setCookies = browserResp.getHeaders("Set-Cookie");
        assertEquals(2, setCookies.size());

        String sessionCookie = setCookies.get(0);
        String csrfCookie = setCookies.get(1);
        assertTrue(sessionCookie.contains("ET_SESSION=jwt-1"));
        assertTrue(sessionCookie.contains("HttpOnly"));
        assertTrue(sessionCookie.contains("Secure"));
        assertTrue(sessionCookie.contains("SameSite=Lax"));
        assertTrue(sessionCookie.contains("Path=/api"));
        assertTrue(sessionCookie.contains("Max-Age=3600"));

        assertTrue(csrfCookie.contains("ET_CSRF="));
        assertFalse(csrfCookie.contains("HttpOnly"));
        assertTrue(csrfCookie.contains("Secure"));
        assertTrue(csrfCookie.contains("Path=/"));

        String csrfValue = csrfCookie.substring("ET_CSRF=".length(), csrfCookie.indexOf(';'));
        assertTrue(service.isSignedCsrfTokenValid("jwt-1", csrfValue));
        assertTrue(service.isCsrfTokenValid("jwt-1", csrfValue, csrfValue));
        assertFalse(service.isCsrfTokenValid("jwt-2", csrfValue, csrfValue));
    }

    @Test
    void nonPersistentIssueOmitsMaxAgeAndClearExpiresAllCookies() {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setSecure(false);
        MockHttpServletResponse issueResp = new MockHttpServletResponse();
        service.issue(req, issueResp, "jwt-session", false);
        assertFalse(issueResp.getHeaders("Set-Cookie").get(0).contains("Max-Age="));
        assertFalse(issueResp.getHeaders("Set-Cookie").get(0).contains("Secure"));

        MockHttpServletResponse clearResp = new MockHttpServletResponse();
        service.clear(req, clearResp);
        List<String> cleared = clearResp.getHeaders("Set-Cookie");
        assertEquals(2, cleared.size());
        assertTrue(cleared.get(0).contains("Max-Age=0"));
        assertTrue(cleared.get(0).contains("Path=/api"));
        assertTrue(cleared.get(1).contains("Max-Age=0"));
        assertTrue(cleared.get(1).contains("Path=/"));

        MockHttpServletResponse clearLiteResp = new MockHttpServletResponse();
        service.clearLite(req, clearLiteResp);
        String liteCookie = clearLiteResp.getHeader("Set-Cookie");
        assertTrue(liteCookie != null && liteCookie.contains("ET_LITE_SESSION="));
        assertTrue(liteCookie.contains("Path=/lite"));
        assertTrue(liteCookie.contains("Max-Age=0"));
    }
}
