package com.example.expensetracker.infrastructure.security.jwt;

import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;

import io.jsonwebtoken.MalformedJwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import java.io.IOException;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;




@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    @Mock
    private JwtService jwtService;
    @Mock
    private CustomUserDetailsService userDetailsService;
    @Mock
    private FilterChain filterChain;

    private JwtAuthenticationFilter filter;
    private MockHttpServletRequest request;
    private MockHttpServletResponse response;

    @BeforeEach
    void setUp() {
        filter = new JwtAuthenticationFilter(jwtService, userDetailsService);
        request = new MockHttpServletRequest();
        response = new MockHttpServletResponse();
        SecurityContextHolder.clearContext();
        MDC.clear();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        MDC.clear();
    }

    @Test
    @DisplayName("doFilterInternal skips authentication when Authorization header is absent")
    void doFilterInternal_noHeader_skipsAuth() throws ServletException, IOException {
        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
        verifyNoInteractions(jwtService, userDetailsService);
    }

    @Test
    @DisplayName("doFilterInternal skips authentication when Authorization header lacks Bearer prefix")
    void doFilterInternal_nonBearerHeader_skipsAuth() throws ServletException, IOException {
        request.addHeader("Authorization", "Basic dXNlcjpwYXNz");

        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
        verifyNoInteractions(jwtService, userDetailsService);
    }

    @Test
    @DisplayName("doFilterInternal gracefully handles MalformedJwtException and continues filter chain unauthenticated")
    void doFilterInternal_malformedJwt_continuesUnauthenticated() throws ServletException, IOException {
        request.addHeader("Authorization", "Bearer invalid-garbage-token");
        when(jwtService.extractUsername("invalid-garbage-token"))
                .thenThrow(new MalformedJwtException("Malformed token"));

        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
        verifyNoInteractions(userDetailsService);
    }

    @Test
    @DisplayName("doFilterInternal populates SecurityContext and MDC when JWT is valid")
    void doFilterInternal_validToken_authenticatesUser() throws ServletException, IOException {
        String token = "valid-token";
        String email = "john@example.com";
        request.addHeader("Authorization", "Bearer " + token);

        UserDetails userDetails = new User(email, "password", List.of(new SimpleGrantedAuthority("ROLE_USER")));

        when(jwtService.extractUsername(token)).thenReturn(email);
        when(userDetailsService.loadUserByUsername(email)).thenReturn(userDetails);
        when(jwtService.isTokenValid(token, userDetails)).thenReturn(true);

        filter.doFilterInternal(request, response, filterChain);

        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals(email, SecurityContextHolder.getContext().getAuthentication().getName());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("doFilterInternal leaves SecurityContext empty when isTokenValid returns false")
    void doFilterInternal_invalidToken_doesNotAuthenticate() throws ServletException, IOException {
        String token = "revoked-or-expired-token";
        String email = "john@example.com";
        request.addHeader("Authorization", "Bearer " + token);

        UserDetails userDetails = new User(email, "password", List.of(new SimpleGrantedAuthority("ROLE_USER")));

        when(jwtService.extractUsername(token)).thenReturn(email);
        when(userDetailsService.loadUserByUsername(email)).thenReturn(userDetails);
        when(jwtService.isTokenValid(token, userDetails)).thenReturn(false);

        filter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("doFilterInternal continues unauthenticated when the JWT subject no longer exists")
    void doFilterInternal_deletedUser_continuesUnauthenticated() throws ServletException, IOException {
        String token = "token-for-deleted-user";
        String email = "gone@example.com";
        request.addHeader("Authorization", "Bearer " + token);

        when(jwtService.extractUsername(token)).thenReturn(email);
        when(userDetailsService.loadUserByUsername(email))
                .thenThrow(new org.springframework.security.core.userdetails.UsernameNotFoundException(
                        "User not found with email or username: " + email));

        // Must NOT throw: a deleted account turns into anonymous access (401/403
        // downstream), never a 500 from the filter chain.
        assertDoesNotThrow(() -> filter.doFilterInternal(request, response, filterChain));

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("doFilterInternal clears stale browser session cookies when cookie JWT subject no longer exists")
    void doFilterInternal_deletedUserCookie_clearsCookies() throws ServletException, IOException {
        BrowserSessionCookieService cookieService = mock(BrowserSessionCookieService.class);
        JwtAuthenticationFilter cookieFilter = new JwtAuthenticationFilter(jwtService, userDetailsService, cookieService);
        String token = "stale-cookie-jwt";
        String email = "gone@example.com";
        request.setRequestURI("/api/expenses/user/99");
        request.setCookies(new jakarta.servlet.http.Cookie(BrowserSessionCookieService.SESSION_COOKIE, token));

        when(jwtService.extractUsername(token)).thenReturn(email);
        when(userDetailsService.loadUserByUsername(email))
                .thenThrow(new org.springframework.security.core.userdetails.UsernameNotFoundException("gone"));

        cookieFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(cookieService).clear(request, response);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("doFilterInternal clears stale lite cookie when /lite JWT subject no longer exists")
    void doFilterInternal_deletedUserLiteCookie_clearsLiteCookie() throws ServletException, IOException {
        BrowserSessionCookieService cookieService = mock(BrowserSessionCookieService.class);
        JwtAuthenticationFilter cookieFilter = new JwtAuthenticationFilter(jwtService, userDetailsService, cookieService);
        String token = "stale-lite-jwt";
        String email = "gone-lite@example.com";
        request.setRequestURI("/lite/dashboard");
        request.setCookies(new jakarta.servlet.http.Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, token));

        when(jwtService.extractUsername(token)).thenReturn(email);
        when(userDetailsService.loadUserByUsername(email))
                .thenThrow(new org.springframework.security.core.userdetails.UsernameNotFoundException("gone"));

        cookieFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(cookieService).clearLite(request, response);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("doFilterInternal uses ET_LITE_SESSION on /lite routes even when ET_SESSION is also present")
    void doFilterInternal_dualCookiesOnLiteRoute_prefersLiteSession() throws ServletException, IOException {
        String spaToken = "spa-user-a-jwt";
        String liteToken = "lite-user-b-jwt";
        String liteEmail = "userb@example.com";
        request.setServletPath("/lite/budgets");
        request.setCookies(
                new jakarta.servlet.http.Cookie(BrowserSessionCookieService.SESSION_COOKIE, spaToken),
                new jakarta.servlet.http.Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, liteToken));

        UserDetails liteUser = new User(liteEmail, "password", List.of(new SimpleGrantedAuthority("ROLE_USER")));
        when(jwtService.extractUsername(liteToken)).thenReturn(liteEmail);
        when(userDetailsService.loadUserByUsername(liteEmail)).thenReturn(liteUser);
        when(jwtService.isTokenValid(liteToken, liteUser)).thenReturn(true);

        filter.doFilterInternal(request, response, filterChain);

        assertNotNull(SecurityContextHolder.getContext().getAuthentication());
        assertEquals(liteEmail, SecurityContextHolder.getContext().getAuthentication().getName());
        verify(jwtService, never()).extractUsername(spaToken);
        verify(filterChain).doFilter(request, response);
    }

    @Test
    @DisplayName("doFilterInternal clears only ET_LITE_SESSION on /lite routes when stale alongside ET_SESSION")
    void doFilterInternal_staleLiteCookieWithSpaCookie_clearsOnlyLiteCookie() throws ServletException, IOException {
        BrowserSessionCookieService cookieService = mock(BrowserSessionCookieService.class);
        JwtAuthenticationFilter cookieFilter = new JwtAuthenticationFilter(jwtService, userDetailsService, cookieService);
        request.setServletPath("/lite/dashboard");
        request.setCookies(
                new jakarta.servlet.http.Cookie(BrowserSessionCookieService.SESSION_COOKIE, "valid-spa-jwt"),
                new jakarta.servlet.http.Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, "stale-lite-jwt"));

        when(jwtService.extractUsername("stale-lite-jwt")).thenThrow(new MalformedJwtException("stale"));

        cookieFilter.doFilterInternal(request, response, filterChain);

        assertNull(SecurityContextHolder.getContext().getAuthentication());
        verify(cookieService).clearLite(request, response);
        verify(cookieService, never()).clear(request, response);
        verify(filterChain).doFilter(request, response);
    }
}
