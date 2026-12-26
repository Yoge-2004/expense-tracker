package com.example.expensetracker.infrastructure.security.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.Set;

/**
 * Validates unsafe browser-cookie requests using double-submit CSRF tokens and any
 * registered {@link CsrfChannelValidator} strategies (OCP).
 *
 * <p>Bearer-only API clients and unauthenticated login/registration/recovery endpoints are exempted
 * so a stale {@code ET_SESSION} cookie from an expired session does not block signing back in.</p>
 */
@Slf4j
@Component
public class BrowserCsrfFilter extends OncePerRequestFilter {

    private static final Set<String> CSRF_EXEMPT_EXACT_PATHS = Set.of(
            "/api/auth/login",
            "/api/auth/register",
            "/api/auth/oauth/google",
            "/api/auth/signup/send-otp",
            "/api/auth/forgot-password",
            "/api/auth/reset-password",
            "/api/webauthn/login/options",
            "/api/webauthn/login/finish",
            "/api/webauthn/recovery/options",
            "/api/webauthn/recovery/finish"
    );

    private final BrowserSessionCookieService browserSessionCookieService;
    private final RestAccessDeniedHandler accessDeniedHandler;
    private final List<CsrfChannelValidator> channelValidators;

    public BrowserCsrfFilter(BrowserSessionCookieService browserSessionCookieService) {
        this(browserSessionCookieService, null, List.of());
    }

    @Autowired
    public BrowserCsrfFilter(
            BrowserSessionCookieService browserSessionCookieService,
            @Autowired(required = false) RestAccessDeniedHandler accessDeniedHandler,
            @Autowired(required = false) List<CsrfChannelValidator> channelValidators) {
        this.browserSessionCookieService = browserSessionCookieService;
        this.accessDeniedHandler = accessDeniedHandler;
        this.channelValidators = channelValidators != null ? List.copyOf(channelValidators) : List.of();
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain) throws ServletException, IOException {
        boolean bearerRequest = BrowserSessionCookieService.isBearerAuthorization(request.getHeader("Authorization"));
        if (bearerRequest || !isUnsafeMethod(request.getMethod()) || isCsrfExemptAuthEntrypoint(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        String path = resolveNormalizedPath(request);
        if (!isLitePath(path)) {
            String sessionToken = BrowserSessionCookieService.extractCookie(
                    request, BrowserSessionCookieService.SESSION_COOKIE);

            if (sessionToken != null) {
                boolean valid = browserSessionCookieService.isCsrfTokenValid(
                        sessionToken,
                        request.getHeader(BrowserSessionCookieService.CSRF_HEADER),
                        BrowserSessionCookieService.extractCookie(request, BrowserSessionCookieService.CSRF_COOKIE));
                if (!valid) {
                    rejectCsrf(request, response);
                    return;
                }
            }
        }

        // OCP extension point: allow additional cookie-authenticated channels (e.g. /lite forms) to validate CSRF.
        for (CsrfChannelValidator validator : channelValidators) {
            if (validator.supports(request) && !validator.isValid(request)) {
                rejectCsrf(request, response);
                return;
            }
        }

        filterChain.doFilter(request, response);
    }

    private void rejectCsrf(HttpServletRequest request, HttpServletResponse response) throws IOException {
        log.warn("CSRF validation failed for {} {}", request.getMethod(), resolveNormalizedPath(request));
        if (accessDeniedHandler != null) {
            accessDeniedHandler.handle(request, response,
                    new AccessDeniedException("Browser request failed CSRF validation"));
        } else {
            response.sendError(HttpServletResponse.SC_FORBIDDEN, "Browser request failed CSRF validation");
        }
    }

    private boolean isCsrfExemptAuthEntrypoint(HttpServletRequest request) {
        String path = resolveNormalizedPath(request);
        return path != null && CSRF_EXEMPT_EXACT_PATHS.contains(path);
    }

    private String resolveNormalizedPath(HttpServletRequest request) {
        String servletPath = request.getServletPath();
        if (servletPath != null && !servletPath.isBlank()) {
            return servletPath;
        }
        return request.getRequestURI();
    }

    private static boolean isLitePath(String path) {
        return path != null && (path.equals("/lite") || path.startsWith("/lite/"));
    }

    private boolean isUnsafeMethod(String method) {
        return !"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)
                && !"OPTIONS".equalsIgnoreCase(method) && !"TRACE".equalsIgnoreCase(method);
    }
}
