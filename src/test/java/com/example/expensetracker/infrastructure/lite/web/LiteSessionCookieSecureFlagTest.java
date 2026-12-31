package com.example.expensetracker.infrastructure.lite.web;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * Regression tests for F7: the {@code ET_LITE_SESSION} cookie must honor {@code app.auth.cookie-secure}
 * instead of trusting {@code X-Forwarded-Proto}, which nginx sets to {@code $scheme} ({@code http}) behind
 * a TLS-terminating proxy.
 */
class LiteSessionCookieSecureFlagTest {

    private static BrowserSessionCookieService cookieService(boolean secureCookies) {
        BrowserSessionCookieService service = new BrowserSessionCookieService();
        ReflectionTestUtils.setField(service, "secureCookies", secureCookies);
        return service;
    }

    private static LiteSessionHelper helper(BrowserSessionCookieService cookies) {
        JwtService jwtService = mock(JwtService.class);
        when(jwtService.generateToken(any(Long.class), anyString())).thenReturn("signed.jwt.token");
        return new LiteSessionHelper(jwtService, mock(UserProfileService.class), cookies);
    }

    private static User user() {
        User user = new User();
        user.setId(7L);
        user.setEmail("lite@example.com");
        return user;
    }

    private static MockHttpServletRequest proxiedHttpRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/lite/login");
        request.setSecure(false);
        request.addHeader("X-Forwarded-Proto", "http");
        return request;
    }

    @Test
    @DisplayName("issueCookie sets Secure when cookie-secure=true even if the proxy forwards http")
    void issueCookieHonorsCookieSecure() {
        MockHttpServletResponse response = new MockHttpServletResponse();
        helper(cookieService(true)).issueCookie(user(), proxiedHttpRequest(), response);
        String header = response.getHeader("Set-Cookie");
        assertNotNull(header);
        assertTrue(header.startsWith("ET_LITE_SESSION=signed.jwt.token"), header);
        assertTrue(header.contains("Secure"), header);
        assertTrue(header.contains("HttpOnly"), header);
    }

    @Test
    @DisplayName("clearCookie and clearLite also set Secure when cookie-secure=true")
    void clearPathsHonorCookieSecure() {
        BrowserSessionCookieService cookies = cookieService(true);

        MockHttpServletResponse helperClear = new MockHttpServletResponse();
        helper(cookies).clearCookie(proxiedHttpRequest(), helperClear);
        assertTrue(helperClear.getHeader("Set-Cookie").contains("Secure"));

        MockHttpServletResponse serviceClear = new MockHttpServletResponse();
        cookies.clearLite(proxiedHttpRequest(), serviceClear);
        assertTrue(serviceClear.getHeader("Set-Cookie").contains("Secure"));
    }

    @Test
    @DisplayName("with cookie-secure=false, Secure follows the request scheme (local HTTP dev)")
    void cookieSecureFalseFollowsScheme() {
        LiteSessionHelper helper = helper(cookieService(false));

        MockHttpServletResponse plain = new MockHttpServletResponse();
        helper.issueCookie(user(), proxiedHttpRequest(), plain);
        assertFalse(plain.getHeader("Set-Cookie").contains("Secure"));

        MockHttpServletRequest https = new MockHttpServletRequest("POST", "/lite/login");
        https.addHeader("X-Forwarded-Proto", "https");
        MockHttpServletResponse secure = new MockHttpServletResponse();
        helper.issueCookie(user(), https, secure);
        assertTrue(secure.getHeader("Set-Cookie").contains("Secure"));
    }
}
