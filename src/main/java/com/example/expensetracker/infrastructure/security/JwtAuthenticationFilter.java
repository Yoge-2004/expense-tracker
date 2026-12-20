package com.example.expensetracker.infrastructure.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import io.jsonwebtoken.JwtException;
import org.jspecify.annotations.NonNull;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.slf4j.MDC;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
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
        final boolean bearerRequest = authHeader != null && authHeader.startsWith("Bearer ");
        String cookieJwt = cookieValue(request, BrowserSessionCookieService.SESSION_COOKIE);
        if (cookieJwt == null && request.getRequestURI() != null && request.getRequestURI().startsWith("/lite")) {
            cookieJwt = cookieValue(request, BrowserSessionCookieService.LITE_SESSION_COOKIE);
        }
        final String jwt = bearerRequest ? authHeader.substring(7).trim() : cookieJwt;
        final String userEmail;

        if (jwt == null || jwt.isBlank()) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            userEmail = jwtService.extractUsername(jwt);
        } catch (JwtException | IllegalArgumentException exception) {
            log.warn("JWT parsing/validation failed for URI '{}': {}", request.getRequestURI(), exception.getMessage());
            clearStaleCookiesIfPresent(bearerRequest, request, response);
            filterChain.doFilter(request, response);
            return;
        }

        boolean mdcUserSet = false;
        // Authenticate only if email was extracted and context is not already set
        if (userEmail != null &&
                SecurityContextHolder.getContext().getAuthentication() == null) {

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
                    MDC.put(CorrelationIdFilter.USER_MDC_KEY, userEmail);
                    mdcUserSet = true;
                    log.debug("Successfully authenticated user '{}' for path: {}",
                            LoggingUtils.maskEmail(userEmail), request.getRequestURI());
                } else {
                    log.warn("JWT token invalid for user '{}' on path: {}",
                            LoggingUtils.maskEmail(userEmail), request.getRequestURI());
                    clearStaleCookiesIfPresent(bearerRequest, request, response);
                }
            } catch (org.springframework.security.core.userdetails.UsernameNotFoundException exception) {
                // Token subject no longer resolves to a user (account deleted after
                // issuance). Clear stale browser cookies and continue unauthenticated.
                log.warn("JWT subject no longer exists; continuing unauthenticated for path '{}': {}",
                        request.getRequestURI(), exception.getMessage());
                clearStaleCookiesIfPresent(bearerRequest, request, response);
            }
        }

        try {
            filterChain.doFilter(request, response);
        } finally {
            if (mdcUserSet) {
                MDC.remove(CorrelationIdFilter.USER_MDC_KEY);
            }
        }
    }

    private void clearStaleCookiesIfPresent(boolean bearerRequest, HttpServletRequest request, HttpServletResponse response) {
        if (bearerRequest || browserSessionCookieService == null) {
            return;
        }
        if (cookieValue(request, BrowserSessionCookieService.SESSION_COOKIE) != null) {
            browserSessionCookieService.clear(request, response);
        }
        if (cookieValue(request, BrowserSessionCookieService.LITE_SESSION_COOKIE) != null) {
            browserSessionCookieService.clearLite(request, response);
        }
    }

    private String cookieValue(HttpServletRequest request, String name) {
        if (request.getCookies() == null) return null;
        for (jakarta.servlet.http.Cookie cookie : request.getCookies()) {
            if (name.equals(cookie.getName())) return cookie.getValue();
        }
        return null;
    }

}
