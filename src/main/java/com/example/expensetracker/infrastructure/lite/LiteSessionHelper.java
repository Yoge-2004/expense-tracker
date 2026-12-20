package com.example.expensetracker.infrastructure.lite;

import jakarta.servlet.http.Cookie;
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
import com.example.expensetracker.infrastructure.security.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.JwtService;

/**
 * Single-responsibility helper managing the HTTP-only JWT session cookie
 * for the zero-JS {@code /lite} web mode.
 */
@Component
@RequiredArgsConstructor
public class LiteSessionHelper {

    public static final String LITE_COOKIE = BrowserSessionCookieService.LITE_SESSION_COOKIE;

    private final JwtService jwtService;
    private final UserProfileService userProfileService;

    public Optional<User> resolveUser(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        for (Cookie cookie : cookies) {
            if (LITE_COOKIE.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                try {
                    String email = jwtService.extractUsername(cookie.getValue());
                    if (email != null) {
                        Optional<User> optUser = userProfileService.findByEmail(email);
                        if (optUser.isPresent() && jwtService.isTokenValid(cookie.getValue(), new CustomUserDetails(optUser.get()))) {
                            return optUser;
                        }
                    }
                } catch (Exception _) {
                    return Optional.empty();
                }
            }
        }
        return Optional.empty();
    }

    public void issueCookie(User user, HttpServletRequest request, HttpServletResponse response) {
        String jwt = jwtService.generateToken(user.getId(), user.getEmail());
        boolean secure = isSecureRequest(request);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(LITE_COOKIE, jwt)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/lite")
                .maxAge(Duration.ofDays(14))
                .build()
                .toString());
    }

    public void clearCookie(HttpServletRequest request, HttpServletResponse response) {
        boolean secure = isSecureRequest(request);
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(LITE_COOKIE, "")
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/lite")
                .maxAge(Duration.ZERO)
                .build()
                .toString());
    }

    private static boolean isSecureRequest(HttpServletRequest request) {
        if (request.isSecure()) return true;
        String forwardedProto = request.getHeader("X-Forwarded-Proto");
        if (forwardedProto == null || forwardedProto.isBlank()) return false;
        String firstHop = forwardedProto.split(",", 2)[0].trim();
        return "https".equalsIgnoreCase(firstHop);
    }
}
