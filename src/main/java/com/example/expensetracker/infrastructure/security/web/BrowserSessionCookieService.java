package com.example.expensetracker.infrastructure.security.web;

import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * Issues and clears same-site, HttpOnly browser session cookies and delegates
 * HKDF-keyed double-submit and form-bound CSRF tokens to {@link CsrfTokenSigner}.
 */
@Component
public class BrowserSessionCookieService {
    public static final String SESSION_COOKIE = "ET_SESSION";
    public static final String LITE_SESSION_COOKIE = "ET_LITE_SESSION";
    public static final String CSRF_COOKIE = "ET_CSRF";
    public static final String BROWSER_HEADER = "X-Browser-Session";
    public static final String CSRF_HEADER = "X-XSRF-TOKEN";
    public static final String CSRF_FORM_PARAM = "_csrf";

    private final CsrfTokenSigner csrfTokenSigner = new CsrfTokenSigner();

    @Value("${jwt.expiration:2592000000}")
    private long jwtExpirationMillis;

    @Value("${app.auth.cookie-secure:true}")
    private boolean secureCookies;

    @Value("${jwt.secret:}")
    private String jwtSecret;

    @PostConstruct
    void initCsrfKey() {
        csrfTokenSigner.initializeKey(jwtSecret);
    }

    /**
     * Extracts a non-blank cookie value from the request, or {@code null} if absent or blank.
     *
     * @param request the HTTP servlet request
     * @param name    the cookie name
     * @return non-blank cookie value, or {@code null}
     */
    public static String extractCookie(HttpServletRequest request, String name) {
        if (request == null || name == null) {
            return null;
        }
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                String value = cookie.getValue();
                if (value != null && !value.isBlank()) {
                    return value;
                }
            }
        }
        return null;
    }

    /**
     * Checks whether an {@code Authorization} header uses the RFC 9110 case-insensitive {@code Bearer} scheme.
     *
     * @param authorizationHeader raw {@code Authorization} header value
     * @return {@code true} if the header starts with {@code Bearer } (any case)
     */
    public static boolean isBearerAuthorization(String authorizationHeader) {
        return authorizationHeader != null
                && authorizationHeader.length() > 7
                && authorizationHeader.regionMatches(true, 0, "Bearer ", 0, 7);
    }

    /** Checks whether browser request. */
    public boolean isBrowserRequest(HttpServletRequest request) {
        return "1".equals(request.getHeader(BROWSER_HEADER));
    }

    /** Executes {@code issueIfBrowser} (issue if browser). */
    public boolean issueIfBrowser(HttpServletRequest request, HttpServletResponse response, String token) {
        return issueIfBrowser(request, response, token, true);
    }

    public boolean issueIfBrowser(
            HttpServletRequest request,
            HttpServletResponse response,
            String token,
            boolean persistent) {
        if (!isBrowserRequest(request)) {
            return false;
        }
        issue(request, response, token, persistent);
        return true;
    }

    /** Executes {@code issue} (issue). */
    public void issue(HttpServletRequest request, HttpServletResponse response, String token) {
        issue(request, response, token, true);
    }

    // CSRF_COOKIE intentionally omits HttpOnly for the double-submit XSRF token read by browser JavaScript.
    @SuppressWarnings("java:S3330")
    public void issue(
            HttpServletRequest request,
            HttpServletResponse response,
            String token,
            boolean persistent) {
        boolean secure = resolveSecureFlag(request);
        long effectiveMillis = jwtExpirationMillis > 0 ? jwtExpirationMillis : 2592000000L;
        Duration maxAge = persistent
                ? Duration.ofMillis(effectiveMillis)
                : Duration.ofSeconds(-1);
        response.addHeader("Set-Cookie", ResponseCookie.from(SESSION_COOKIE, token)
                .httpOnly(true).secure(secure).sameSite("Lax").path("/api").maxAge(maxAge).build().toString());
        response.addHeader("Set-Cookie", ResponseCookie.from(CSRF_COOKIE, createSignedCsrfToken(token))
                .httpOnly(false).secure(secure).sameSite("Lax").path("/").maxAge(maxAge).build().toString());
    }

    // CSRF_COOKIE intentionally omits HttpOnly to match issue() when clearing the double-submit XSRF token.
    /** Removes clear. */
    @SuppressWarnings("java:S3330")
    public void clear(HttpServletRequest request, HttpServletResponse response) {
        boolean secure = resolveSecureFlag(request);
        response.addHeader("Set-Cookie", ResponseCookie.from(SESSION_COOKIE, "")
                .httpOnly(true).secure(secure).sameSite("Lax").path("/api").maxAge(Duration.ZERO).build().toString());
        response.addHeader("Set-Cookie", ResponseCookie.from(CSRF_COOKIE, "")
                .httpOnly(false).secure(secure).sameSite("Lax").path("/").maxAge(Duration.ZERO).build().toString());
    }

    /** Removes the {@code /lite} session cookie using the same {@code Secure} decision it was issued with. */
    public void clearLite(HttpServletRequest request, HttpServletResponse response) {
        boolean secure = resolveSecureFlag(request);
        response.addHeader("Set-Cookie", ResponseCookie.from(LITE_SESSION_COOKIE, "")
                .httpOnly(true).secure(secure).sameSite("Lax").path("/lite").maxAge(Duration.ZERO).build().toString());
    }

    /**
     * Generates an HKDF-keyed CSRF token cryptographically bound to {@code sessionToken}
     * for embedding in zero-JS server-rendered HTML forms (e.g., {@code /lite}).
     *
     * @param sessionToken the active session JWT
     * @return signed {@code nonce.mac} token
     */
    public String createSignedCsrfToken(String sessionToken) {
        return csrfTokenSigner.createToken(sessionToken, jwtSecret);
    }

    /**
     * Validates a signed {@code nonce.mac} CSRF token bound to {@code sessionToken} without requiring
     * a mirrored CSRF cookie (used by server-rendered {@code /lite} HTML forms).
     *
     * @param sessionToken   the active session JWT from the HttpOnly cookie
     * @param submittedToken the {@code _csrf} form parameter value
     * @return {@code true} if the token has the expected structure and a valid HMAC for {@code sessionToken}
     */
    public boolean isSignedCsrfTokenValid(String sessionToken, String submittedToken) {
        return csrfTokenSigner.isSignedTokenValid(sessionToken, submittedToken, jwtSecret);
    }

    /** Checks whether csrf token valid. */
    public boolean isCsrfTokenValid(String sessionToken, String submittedToken, String cookieToken) {
        return csrfTokenSigner.isDoubleSubmitValid(sessionToken, submittedToken, cookieToken, jwtSecret);
    }

    /**
     * Single source of truth for the {@code Secure} attribute of every session cookie:
     * {@code true} when {@code app.auth.cookie-secure} is enabled (the default) or the request is HTTPS.
     *
     * @param request the current request (may be {@code null})
     * @return whether session cookies must carry {@code Secure}
     */
    public boolean resolveSecureFlag(HttpServletRequest request) {
        return secureCookies || isHttpsRequest(request);
    }

    private boolean isHttpsRequest(HttpServletRequest request) {
        if (request == null) {
            return false;
        }
        if (request.isSecure()) {
            return true;
        }
        String forwardedProto = request.getHeader("X-Forwarded-Proto");
        if (forwardedProto == null || forwardedProto.isBlank()) {
            return false;
        }
        String firstHop = forwardedProto.split(",", 2)[0].trim();
        return "https".equalsIgnoreCase(firstHop);
    }
}
