package com.example.expensetracker.infrastructure.lite.web;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Set;

import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.web.CsrfChannelValidator;

/**
 * {@link CsrfChannelValidator} implementation protecting cookie-authenticated zero-JS
 * {@code /lite} HTML form submissions with HKDF-signed hidden {@code _csrf} tokens.
 *
 * <p>Unauthenticated entrypoints ({@code /lite/login}, {@code /lite/register},
 * {@code /lite/forgot-password}) are exempted so a stale {@code ET_LITE_SESSION} cookie
 * cannot block signing back in.</p>
 */
@Component
@RequiredArgsConstructor
public class LiteFormCsrfValidator implements CsrfChannelValidator {

    private static final Set<String> CSRF_EXEMPT_EXACT_PATHS = Set.of(
            "/lite/login",
            "/lite/register",
            "/lite/forgot-password"
    );

    private final BrowserSessionCookieService browserSessionCookieService;

    @Override
    public boolean supports(HttpServletRequest request) {
        String path = resolveNormalizedPath(request);
        if (path == null || (!path.equals("/lite") && !path.startsWith("/lite/"))) {
            return false;
        }
        if (CSRF_EXEMPT_EXACT_PATHS.contains(path)) {
            return false;
        }
        return BrowserSessionCookieService.extractCookie(
                request, BrowserSessionCookieService.LITE_SESSION_COOKIE) != null;
    }

    @Override
    public boolean isValid(HttpServletRequest request) {
        String liteSessionToken = BrowserSessionCookieService.extractCookie(
                request, BrowserSessionCookieService.LITE_SESSION_COOKIE);
        String submittedToken = request.getParameter(BrowserSessionCookieService.CSRF_FORM_PARAM);
        return browserSessionCookieService.isSignedCsrfTokenValid(liteSessionToken, submittedToken);
    }

    private static String resolveNormalizedPath(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        String servletPath = request.getServletPath();
        if (servletPath != null && !servletPath.isBlank()) {
            return servletPath;
        }
        return request.getRequestURI();
    }
}
