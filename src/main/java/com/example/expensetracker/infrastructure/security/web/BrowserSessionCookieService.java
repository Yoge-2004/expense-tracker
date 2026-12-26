package com.example.expensetracker.infrastructure.security.web;

import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import javax.crypto.KDF;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.HKDFParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;

/**
 * Issues and clears same-site, HttpOnly browser session cookies and signs/validates
 * HKDF-keyed double-submit and form-bound CSRF tokens without changing mobile bearer-token clients.
 */
@Component
public class BrowserSessionCookieService {
    public static final String SESSION_COOKIE = "ET_SESSION";
    public static final String LITE_SESSION_COOKIE = "ET_LITE_SESSION";
    public static final String CSRF_COOKIE = "ET_CSRF";
    public static final String BROWSER_HEADER = "X-Browser-Session";
    public static final String CSRF_HEADER = "X-XSRF-TOKEN";
    public static final String CSRF_FORM_PARAM = "_csrf";

    private static final int NONCE_BYTES = 32;
    private static final int BASE64URL_32_BYTES_LEN = 43;
    private static final int EXPECTED_CSRF_TOKEN_LEN = BASE64URL_32_BYTES_LEN + 1 + BASE64URL_32_BYTES_LEN;
    private static final byte[] HKDF_SALT = "expense-tracker-csrf-salt-v1".getBytes(StandardCharsets.UTF_8);
    private static final byte[] HKDF_INFO = "expense-tracker-csrf-hmac-key-v1".getBytes(StandardCharsets.UTF_8);

    private final SecureRandom secureRandom = new SecureRandom();
    private volatile SecretKey csrfSigningKey;

    @Value("${jwt.expiration:2592000000}")
    private long jwtExpirationMillis;

    @Value("${app.auth.cookie-secure:true}")
    private boolean secureCookies;

    @Value("${jwt.secret:}")
    private String jwtSecret;

    @PostConstruct
    void initCsrfKey() {
        this.csrfSigningKey = deriveCsrfSigningKey(jwtSecret);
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
        response.addHeader("Set-Cookie", ResponseCookie.from(CSRF_COOKIE, createCsrfToken(token))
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

    /** Removes lite. */
    public void clearLite(HttpServletRequest request, HttpServletResponse response) {
        boolean secure = isHttpsRequest(request);
        response.addHeader("Set-Cookie", ResponseCookie.from(LITE_SESSION_COOKIE, "")
                .httpOnly(true).secure(secure).sameSite("Lax").path("/lite").maxAge(Duration.ZERO).build().toString());
    }

    private boolean resolveSecureFlag(HttpServletRequest request) {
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

    /**
     * Generates an HKDF-keyed CSRF token cryptographically bound to {@code sessionToken}
     * for embedding in zero-JS server-rendered HTML forms (e.g., {@code /lite}).
     *
     * @param sessionToken the active session JWT
     * @return signed {@code nonce.mac} token
     */
    public String createSignedCsrfToken(String sessionToken) {
        return createCsrfToken(sessionToken);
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
        if (sessionToken == null || sessionToken.isBlank()
                || submittedToken == null
                || submittedToken.length() != EXPECTED_CSRF_TOKEN_LEN) {
            return false;
        }
        int separator = submittedToken.indexOf('.');
        if (separator != BASE64URL_32_BYTES_LEN || submittedToken.lastIndexOf('.') != BASE64URL_32_BYTES_LEN) {
            return false;
        }
        String nonce = submittedToken.substring(0, separator);
        String suppliedMac = submittedToken.substring(separator + 1);
        return constantTimeEquals(suppliedMac, csrfMac(sessionToken, nonce));
    }

    /** Checks whether csrf token valid. */
    public boolean isCsrfTokenValid(String sessionToken, String submittedToken, String cookieToken) {
        if (submittedToken == null || cookieToken == null
                || !constantTimeEquals(submittedToken, cookieToken)) {
            return false;
        }
        return isSignedCsrfTokenValid(sessionToken, cookieToken);
    }

    private String createCsrfToken(String sessionToken) {
        if (sessionToken == null || sessionToken.isBlank()) {
            throw new IllegalArgumentException("Session token must not be blank when issuing a CSRF token");
        }
        byte[] bytes = new byte[NONCE_BYTES];
        secureRandom.nextBytes(bytes);
        String nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        return nonce + "." + csrfMac(sessionToken, nonce);
    }

    private String csrfMac(String sessionToken, String nonce) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(getOrInitCsrfSigningKey());
            mac.update(sessionToken.getBytes(StandardCharsets.UTF_8));
            mac.update((byte) ':');
            mac.update(nonce.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal());
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Unable to generate browser CSRF token", exception);
        }
    }

    private SecretKey getOrInitCsrfSigningKey() {
        SecretKey key = this.csrfSigningKey;
        if (key == null) {
            key = deriveCsrfSigningKey(jwtSecret);
            this.csrfSigningKey = key;
        }
        return key;
    }

    private SecretKey deriveCsrfSigningKey(String configuredSecret) {
        byte[] ikm;
        if (configuredSecret != null && !configuredSecret.isBlank()) {
            ikm = configuredSecret.trim().getBytes(StandardCharsets.UTF_8);
        } else {
            ikm = new byte[32];
            secureRandom.nextBytes(ikm);
        }
        try {
            KDF hkdf = KDF.getInstance("HKDF-SHA256");
            HKDFParameterSpec spec = HKDFParameterSpec.ofExtract()
                    .addIKM(ikm)
                    .addSalt(HKDF_SALT)
                    .thenExpand(HKDF_INFO, 32);
            return hkdf.deriveKey("HmacSHA256", spec);
        } catch (GeneralSecurityException exception) {
            return new SecretKeySpec(ikm, "HmacSHA256");
        }
    }

    private boolean constantTimeEquals(String left, String right) {
        return MessageDigest.isEqual(
                left.getBytes(StandardCharsets.UTF_8), right.getBytes(StandardCharsets.UTF_8));
    }
}
