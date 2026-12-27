package com.example.expensetracker.domain.user.api.webauthn;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Session resolution, browser cookie issuance, and log-sanitization helpers for {@link WebAuthnController}.
 */
@Slf4j
final class WebAuthnSessionResponder {

    private static final int MAX_LOG_FIELD_LENGTH = 100;

    private WebAuthnSessionResponder() {
    }

    static User currentUser(Authentication authentication, UserProfileService users) {
        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken
                || authentication.getName() == null
                || authentication.getName().isBlank()) {
            log.warn("WebAuthn endpoint accessed without valid authentication");
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required.");
        }
        return users.findByIdentifier(authentication.getName())
                .orElseThrow(() -> {
                    log.warn("WebAuthn principal '{}' not found in database",
                            LoggingUtils.maskEmail(authentication.getName()));
                    return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User account not found.");
                });
    }

    static Map<String, Object> finalizeLoginResponse(
            Map<String, Object> rawResult,
            boolean rememberMe,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse,
            BrowserSessionCookieService browserSessionCookieService) {
        Map<String, Object> result = rawResult != null ? new LinkedHashMap<>(rawResult) : new LinkedHashMap<>();
        if (result.get("token") instanceof String token && !token.isBlank()) {
            boolean issued = rememberMe
                    ? browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token)
                    : browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token, false);
            if (issued) {
                result.remove("token");
            }
        }
        return result;
    }

    static String sanitizeForLog(String value) {
        if (value == null) {
            return "null";
        }
        int limit = Math.min(value.length(), MAX_LOG_FIELD_LENGTH);
        StringBuilder sb = new StringBuilder(limit);
        for (int i = 0; i < limit; i++) {
            char c = value.charAt(i);
            sb.append(Character.isISOControl(c) ? '_' : c);
        }
        return sb.toString();
    }
}
