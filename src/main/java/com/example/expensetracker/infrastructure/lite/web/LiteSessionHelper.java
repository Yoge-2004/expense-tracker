package com.example.expensetracker.infrastructure.lite.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Optional;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;

/**
 * Single-responsibility helper managing the HTTP-only JWT session cookie and
 * session-bound CSRF form tokens for the zero-JS {@code /lite} web mode.
 */
@Component
@RequiredArgsConstructor
public class LiteSessionHelper {

    public static final String LITE_COOKIE = BrowserSessionCookieService.LITE_SESSION_COOKIE;

    private final JwtService jwtService;
    private final UserProfileService userProfileService;
    private final BrowserSessionCookieService browserSessionCookieService;

    /** Executes {@code resolveUser} (resolve user). */
    public Optional<User> resolveUser(HttpServletRequest request) {
        String liteToken = BrowserSessionCookieService.extractCookie(request, LITE_COOKIE);
        if (liteToken == null) {
            return Optional.empty();
        }
        try {
            String email = jwtService.extractUsername(liteToken);
            if (email != null) {
                Optional<User> optUser = userProfileService.findByEmail(email);
                if (optUser.isPresent() && jwtService.isTokenValid(liteToken, new CustomUserDetails(optUser.get()))) {
                    return optUser;
                }
            }
        } catch (Exception _) {
            return Optional.empty();
        }
        return Optional.empty();
    }

    /**
     * Creates an HKDF-signed CSRF token bound to the caller's {@code ET_LITE_SESSION} cookie
     * for embedding in hidden {@code _csrf} form inputs.
     *
     * @param request the HTTP servlet request carrying the lite session cookie
     * @return signed CSRF token, or an empty string if no lite session cookie is present
     */
    public String createCsrfToken(HttpServletRequest request) {
        String liteToken = BrowserSessionCookieService.extractCookie(request, LITE_COOKIE);
        if (liteToken == null) {
            return "";
        }
        return browserSessionCookieService.createSignedCsrfToken(liteToken);
    }

    /**
     * Issues the {@code ET_LITE_SESSION} cookie. The {@code Secure} flag follows
     * {@code app.auth.cookie-secure} (or an HTTPS request), exactly like {@code ET_SESSION}, so a
     * TLS-terminating proxy that forwards {@code X-Forwarded-Proto: http} cannot downgrade it.
     */
    public void issueCookie(User user, HttpServletRequest request, HttpServletResponse response) {
        String jwt = jwtService.generateToken(user.getId(), user.getEmail());
        boolean secure = browserSessionCookieService.resolveSecureFlag(request);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(LITE_COOKIE, jwt)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/lite")
                .maxAge(Duration.ofDays(14))
                .build()
                .toString());
    }

    /** Removes cookie, using the same {@code Secure} decision as {@link #issueCookie}. */
    public void clearCookie(HttpServletRequest request, HttpServletResponse response) {
        boolean secure = browserSessionCookieService.resolveSecureFlag(request);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(LITE_COOKIE, "")
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/lite")
                .maxAge(Duration.ZERO)
                .build()
                .toString());
    }
}
