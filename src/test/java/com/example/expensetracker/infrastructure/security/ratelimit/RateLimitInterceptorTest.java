package com.example.expensetracker.infrastructure.security.ratelimit;

import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ip.TrustedProxyProperties;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.method.HandlerMethod;
import java.lang.reflect.Method;
import java.time.Duration;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;

@ExtendWith(MockitoExtension.class)
class RateLimitInterceptorTest {

    @Mock
    private RateLimiterService rateLimiterService;

    private RateLimitInterceptor interceptor;

    private ClientIpResolver clientIpResolver;
    private MockHttpServletRequest request;
    private MockHttpServletResponse response;

    // Test helper controller classes
    static class SampleController {
        @RateLimited(key = "sample-action", maxRequests = 5, windowSeconds = 30)
        public void rateLimitedEndpoint() {}

        @RateLimited(maxRequests = 5, windowSeconds = 30, message = "100% quota used")
        public void malformedMessageEndpoint() {}

        public void unrestrictedEndpoint() {}
    }

    @RateLimited(maxRequests = 3, windowSeconds = 60)
    static class ClassLevelController {
        public void list() {}
    }

    private HandlerMethod rateLimitedHandler;
    private HandlerMethod unrestrictedHandler;
    private HandlerMethod malformedMessageHandler;
    private HandlerMethod classLevelHandler;

    @BeforeEach
    void setUp() throws NoSuchMethodException {
        clientIpResolver = new ClientIpResolver();
        interceptor = new RateLimitInterceptor(rateLimiterService, clientIpResolver);
        request = new MockHttpServletRequest();
        response = new MockHttpServletResponse();
        request.setRemoteAddr("192.168.1.100");

        SampleController controller = new SampleController();
        Method rateLimitedMethod = SampleController.class.getMethod("rateLimitedEndpoint");
        rateLimitedHandler = new HandlerMethod(controller, rateLimitedMethod);

        Method unrestrictedMethod = SampleController.class.getMethod("unrestrictedEndpoint");
        unrestrictedHandler = new HandlerMethod(controller, unrestrictedMethod);

        Method malformedMethod = SampleController.class.getMethod("malformedMessageEndpoint");
        malformedMessageHandler = new HandlerMethod(controller, malformedMethod);

        ClassLevelController classLevelController = new ClassLevelController();
        Method listMethod = ClassLevelController.class.getMethod("list");
        classLevelHandler = new HandlerMethod(classLevelController, listMethod);

        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("preHandle returns true immediately for non-HandlerMethod handlers (e.g. static resources)")
    void preHandle_nonHandlerMethod_returnsTrue() {
        boolean result = interceptor.preHandle(request, response, new Object());

        assertTrue(result);
        verifyNoInteractions(rateLimiterService);
    }

    @Test
    @DisplayName("preHandle returns true without rate check when handler has no RateLimited annotation")
    void preHandle_unrestrictedEndpoint_bypassesRateLimit() {
        boolean result = interceptor.preHandle(request, response, unrestrictedHandler);

        assertTrue(result);
        verifyNoInteractions(rateLimiterService);
    }

    @Test
    @DisplayName("preHandle returns true and sets rate-limit headers when acquire succeeds")
    void preHandle_permittedRequest_setsHeadersAndReturnsTrue() {
        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), any(Duration.class))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(5), any(Duration.class))).thenReturn(4);

        boolean result = interceptor.preHandle(request, response, rateLimitedHandler);

        assertTrue(result);
        assertEquals("5", response.getHeader("X-RateLimit-Limit"));
        assertEquals("4", response.getHeader("X-RateLimit-Remaining"));
        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:192.168.1.100"), eq(5), eq(Duration.ofSeconds(30)));
    }

    @Test
    @DisplayName("preHandle enforces both user-scoped and IP+user keys for authenticated requests")
    void preHandle_authenticatedUser_appendsUserIdToKey() {
        User user = new User();
        user.setId(88L);
        user.setEmail("user@example.com");
        CustomUserDetails cud = new CustomUserDetails(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(cud, null, cud.getAuthorities())
        );

        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), any(Duration.class))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(5), any(Duration.class))).thenReturn(4);

        boolean result = interceptor.preHandle(request, response, rateLimitedHandler);

        assertTrue(result);
        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:user:88"), eq(5), eq(Duration.ofSeconds(30)));
        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:192.168.1.100:user:88"), eq(5), eq(Duration.ofSeconds(30)));
    }

    @Test
    @DisplayName("preHandle blocks authenticated user rotating IPs via the user-scoped bucket")
    void preHandle_authenticatedUserRotatingIp_blockedByUserBucket() {
        User user = new User();
        user.setId(88L);
        user.setEmail("user@example.com");
        CustomUserDetails cud = new CustomUserDetails(user);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(cud, null, cud.getAuthorities())
        );

        request.setRemoteAddr("198.51.100.42");
        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(eq("rate_limit:sample-action:user:88"), eq(5), eq(Duration.ofSeconds(30))))
                .thenReturn(false);
        when(rateLimiterService.getSecondsUntilReset(eq("rate_limit:sample-action:user:88"), eq(Duration.ofSeconds(30))))
                .thenReturn(12L);

        RateLimitExceededException ex = assertThrows(RateLimitExceededException.class,
                () -> interceptor.preHandle(request, response, rateLimitedHandler));

        assertEquals(12L, ex.getRetryAfterSeconds());
        assertEquals("5", response.getHeader("X-RateLimit-Limit"));
        assertEquals("0", response.getHeader("X-RateLimit-Remaining"));
        verify(rateLimiterService, never()).tryAcquire(
                eq("rate_limit:sample-action:198.51.100.42:user:88"), anyInt(), any());
    }

    @Test
    @DisplayName("preHandle ignores X-Forwarded-For by default, even from a proxy-shaped remoteAddr " +
                 "(trusted-proxy disabled is the safe default)")
    void preHandle_trustedProxyDisabled_ignoresForwardedHeader() {
        request.setRemoteAddr("127.0.0.1");
        request.addHeader("X-Forwarded-For", "203.0.113.7");

        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), any(Duration.class))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(5), any(Duration.class))).thenReturn(4);

        interceptor.preHandle(request, response, rateLimitedHandler);

        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:127.0.0.1"), eq(5), eq(Duration.ofSeconds(30)));
    }

    @Test
    @DisplayName("preHandle uses the client entry of X-Forwarded-For when trusted-proxy is enabled and " +
                 "remoteAddr is inside the configured CIDR range")
    void preHandle_trustedProxyEnabledFromTrustedAddress_usesForwardedFor() {
        clientIpResolver = new ClientIpResolver(new TrustedProxyProperties(true, "127.0.0.1/32,::1/128", 0));
        interceptor = new RateLimitInterceptor(rateLimiterService, clientIpResolver);

        request.setRemoteAddr("127.0.0.1");
        request.addHeader("X-Forwarded-For", "203.0.113.7, 127.0.0.1");

        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), any(Duration.class))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(5), any(Duration.class))).thenReturn(4);

        interceptor.preHandle(request, response, rateLimitedHandler);

        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:203.0.113.7"), eq(5), eq(Duration.ofSeconds(30)));
    }

    @Test
    @DisplayName("preHandle still ignores X-Forwarded-For when trusted-proxy is enabled but remoteAddr " +
                 "is outside the configured CIDR range (spoofing from an untrusted source stays blocked)")
    void preHandle_trustedProxyEnabledFromUntrustedAddress_ignoresForwardedFor() {
        clientIpResolver = new ClientIpResolver(new TrustedProxyProperties(true, "127.0.0.1/32,::1/128", 0));
        interceptor = new RateLimitInterceptor(rateLimiterService, clientIpResolver);

        request.setRemoteAddr("198.51.100.23");
        request.addHeader("X-Forwarded-For", "203.0.113.7");

        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), any(Duration.class))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(5), any(Duration.class))).thenReturn(4);

        interceptor.preHandle(request, response, rateLimitedHandler);

        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:198.51.100.23"), eq(5), eq(Duration.ofSeconds(30)));
    }

    @Test
    @DisplayName("preHandle ignores entries a client prepends to X-Forwarded-For: the key is the first "
            + "address outside our own proxies, read from the right")
    void preHandle_spoofedLeftmostEntry_isIgnored() {
        clientIpResolver = new ClientIpResolver(new TrustedProxyProperties(true, "127.0.0.1/32,::1/128", 0));
        interceptor = new RateLimitInterceptor(rateLimiterService, clientIpResolver);

        request.setRemoteAddr("127.0.0.1");
        request.addHeader("X-Forwarded-For", "9.9.9.9, 203.0.113.7, 10.1.2.3");

        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), any(Duration.class))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(5), any(Duration.class))).thenReturn(4);

        interceptor.preHandle(request, response, rateLimitedHandler);

        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:sample-action:203.0.113.7"), eq(5), eq(Duration.ofSeconds(30)));
    }

    @Test
    @DisplayName("preHandle sets 429 headers, clamps retryAfter to >= 1, and handles malformed % message safely")
    void preHandle_rateLimitExceededWithMalformedMessage_clampsRetryAfterAndThrows429() {
        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(5), eq(Duration.ofSeconds(30)))).thenReturn(false);
        when(rateLimiterService.getSecondsUntilReset(anyString(), eq(Duration.ofSeconds(30)))).thenReturn(0L);

        RateLimitExceededException ex = assertThrows(RateLimitExceededException.class,
                () -> interceptor.preHandle(request, response, malformedMessageHandler));

        assertEquals("100% quota used", ex.getMessage());
        assertEquals(1L, ex.getRetryAfterSeconds());
        assertEquals("5", response.getHeader("X-RateLimit-Limit"));
        assertEquals("0", response.getHeader("X-RateLimit-Remaining"));
    }

    @Test
    @DisplayName("preHandle resolves class-level @RateLimited and qualifies blank keys with controller name")
    void preHandle_classLevelBlankKey_usesQualifiedClassName() {
        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(anyString(), eq(3), eq(Duration.ofSeconds(60)))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(anyString(), eq(3), eq(Duration.ofSeconds(60)))).thenReturn(2);

        boolean result = interceptor.preHandle(request, response, classLevelHandler);

        assertTrue(result);
        verify(rateLimiterService).tryAcquire(
                eq("rate_limit:ClassLevelController.list:192.168.1.100"), eq(3), eq(Duration.ofSeconds(60)));
    }

    @Test
    @DisplayName("preHandle bypasses checks when rate limiter is null or disabled")
    void preHandle_nullOrDisabledLimiter_bypassesChecks() {
        RateLimitInterceptor nullLimiterInterceptor = new RateLimitInterceptor(null, clientIpResolver);
        assertTrue(nullLimiterInterceptor.preHandle(request, response, rateLimitedHandler));

        when(rateLimiterService.isEnabled()).thenReturn(false);
        assertTrue(interceptor.preHandle(request, response, rateLimitedHandler));
        verify(rateLimiterService, never()).tryAcquire(anyString(), anyInt(), any());
    }

    @Test
    @DisplayName("preHandle delegates bucket keying to custom RateLimitKeyResolver strategy")
    void preHandle_customKeyResolver_overridesDefaultKeying() {
        RateLimitKeyResolver customResolver = (_, _, _, _, _) -> List.of("tenant:acme:custom");
        RateLimitInterceptor customInterceptor = new RateLimitInterceptor(rateLimiterService, clientIpResolver, customResolver);

        when(rateLimiterService.isEnabled()).thenReturn(true);
        when(rateLimiterService.tryAcquire(eq("tenant:acme:custom"), eq(5), eq(Duration.ofSeconds(30)))).thenReturn(true);
        when(rateLimiterService.getRemainingAttempts(eq("tenant:acme:custom"), eq(5), eq(Duration.ofSeconds(30)))).thenReturn(3);

        assertTrue(customInterceptor.preHandle(request, response, rateLimitedHandler));
        assertEquals("3", response.getHeader("X-RateLimit-Remaining"));
        verify(rateLimiterService).tryAcquire(eq("tenant:acme:custom"), eq(5), eq(Duration.ofSeconds(30)));
    }
}
