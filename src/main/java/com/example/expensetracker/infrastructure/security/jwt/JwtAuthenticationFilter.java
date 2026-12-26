package com.example.expensetracker.infrastructure.security.jwt;

import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;

import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

import com.example.expensetracker.infrastructure.logging.CorrelationIdFilter;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * JWT-based authentication filter that intercepts every incoming HTTP request
 * exactly once per request lifecycle.
 *
 * @author Yogeshwaran
 * @version 1.0
 * @see JwtService
 * @see UserDetailsService
 */
@Slf4j
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    /** Service used to parse, validate, and extract claims from JWT tokens. */
    private final JwtService jwtService;

    /** Service used to load user details from the database by email or username. */
    private final UserDetailsService userDetailsService;

    /** Optional cookie service used to clear stale session cookies when a token is rejected. */
    private final BrowserSessionCookieService browserSessionCookieService;

    public JwtAuthenticationFilter(JwtService jwtService, UserDetailsService userDetailsService) {
        this(jwtService, userDetailsService, null);
    }

    @Autowired
    public JwtAuthenticationFilter(
            JwtService jwtService,
            UserDetailsService userDetailsService,
            BrowserSessionCookieService browserSessionCookieService) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.browserSessionCookieService = browserSessionCookieService;
    }

    /**
     * Performs JWT extraction, validation, and security context population
     * for each incoming HTTP request.
     */
    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain)
            throws ServletException, IOException {

        final String authHeader = request.getHeader("Authorization");
        final boolean bearerRequest = BrowserSessionCookieService.isBearerAuthorization(authHeader);
        String path = resolvePath(request);
        boolean litePath = isLitePath(path);
        String cookieJwt = litePath
                ? BrowserSessionCookieService.extractCookie(
                        request, BrowserSessionCookieService.LITE_SESSION_COOKIE)
                : BrowserSessionCookieService.extractCookie(
                        request, BrowserSessionCookieService.SESSION_COOKIE);
        final String jwt = bearerRequest ? authHeader.substring(7).trim() : cookieJwt;
        final String userEmail;

        if (jwt == null || jwt.isBlank()) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            userEmail = jwtService.extractUsername(jwt);
        } catch (JwtException | IllegalArgumentException exception) {
            log.warn("JWT parsing/validation failed for URI '{}': {}", path, exception.getMessage());
            clearStaleCookiesIfPresent(bearerRequest, litePath, request, response);
            filterChain.doFilter(request, response);
            return;
        }

        boolean mdcUserSet = false;
        // Authenticate only if email was extracted and context is not already set
        if (userEmail != null && SecurityContextHolder.getContext().getAuthentication() == null) {
            String maskedEmail = LoggingUtils.maskEmail(userEmail);
            try {
                UserDetails userDetails = userDetailsService.loadUserByUsername(userEmail);

                if (jwtService.isTokenValid(jwt, userDetails)) {
                    UsernamePasswordAuthenticationToken authToken =
                            new UsernamePasswordAuthenticationToken(
                                    userDetails,
                                    null,
                                    userDetails.getAuthorities()
                            );

                    authToken.setDetails(
                            new WebAuthenticationDetailsSource().buildDetails(request)
                    );

                    SecurityContextHolder.getContext().setAuthentication(authToken);
                    MDC.put(CorrelationIdFilter.USER_MDC_KEY, maskedEmail);
                    mdcUserSet = true;
                    log.debug("Successfully authenticated user '{}' for path: {}", maskedEmail, path);
                } else {
                    log.warn("JWT token invalid for user '{}' on path: {}", maskedEmail, path);
                    clearStaleCookiesIfPresent(bearerRequest, litePath, request, response);
                }
            } catch (UsernameNotFoundException _) {
                // Token subject no longer resolves to a user (account deleted after issuance).
                log.warn("JWT subject '{}' no longer exists; continuing unauthenticated for path '{}'",
                        maskedEmail, path);
                clearStaleCookiesIfPresent(bearerRequest, litePath, request, response);
            } catch (JwtException | IllegalArgumentException exception) {
                log.warn("JWT validation failed for user '{}' on path '{}': {}",
                        maskedEmail, path, exception.getMessage());
                clearStaleCookiesIfPresent(bearerRequest, litePath, request, response);
            }
        }

        try {
            filterChain.doFilter(request, response);
        } finally {
            // When CorrelationIdFilter is active, let its finally block clear MDC after logging completion summary.
            if (mdcUserSet && MDC.get(CorrelationIdFilter.TRACE_ID_MDC_KEY) == null) {
                MDC.remove(CorrelationIdFilter.USER_MDC_KEY);
            }
        }
    }

    private void clearStaleCookiesIfPresent(
            boolean bearerRequest, boolean litePath, HttpServletRequest request, HttpServletResponse response) {
        if (bearerRequest || browserSessionCookieService == null) {
            return;
        }
        if (litePath) {
            if (BrowserSessionCookieService.extractCookie(request, BrowserSessionCookieService.LITE_SESSION_COOKIE) != null) {
                browserSessionCookieService.clearLite(request, response);
            }
            return;
        }
        if (BrowserSessionCookieService.extractCookie(request, BrowserSessionCookieService.SESSION_COOKIE) != null) {
            browserSessionCookieService.clear(request, response);
        }
    }

    private static boolean isLitePath(String path) {
        return path != null && (path.equals("/lite") || path.startsWith("/lite/"));
    }

    private String resolvePath(HttpServletRequest request) {
        String servletPath = request.getServletPath();
        if (servletPath != null && !servletPath.isBlank()) {
            return servletPath;
        }
        return request.getRequestURI();
    }
}
