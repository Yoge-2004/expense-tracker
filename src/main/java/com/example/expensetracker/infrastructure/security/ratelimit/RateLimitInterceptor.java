package com.example.expensetracker.infrastructure.security.ratelimit;

import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.jwt.RevocableUserDetails;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.NonNull;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import java.time.Duration;
import java.util.IllegalFormatException;
import java.util.List;

import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;

/**
 * Spring MVC {@link HandlerInterceptor} that inspects incoming requests targeted at
 * {@link RateLimited} controller actions and enforces rate limits.
 *
 * <p>Resolves {@link RateLimited} via {@link AnnotatedElementUtils#findMergedAnnotation} to
 * support composed meta-annotations and proxies, enforces both user-scoped and IP+user buckets
 * for authenticated principals (preventing IP-rotation bypasses), acquires permission and
 * remaining/retry-after metadata atomically via {@link RateLimiterService#acquire}, sets
 * {@code X-RateLimit-Limit} and {@code X-RateLimit-Remaining} headers on both permitted and
 * rejected (HTTP 429) responses, and allows custom keying via an optional
 * {@link RateLimitKeyResolver} Spring bean.</p>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class RateLimitInterceptor implements HandlerInterceptor {

    private static final String DEFAULT_MESSAGE_TEMPLATE = "Too many requests. Please try again in %d seconds.";

    private final RateLimiterService rateLimiterService;
    private final ClientIpResolver clientIpResolver;
    private final RateLimitKeyResolver keyResolver;

    /**
     * Primary Spring constructor resolving optional {@link RateLimiterService},
     * {@link ClientIpResolver}, and {@link RateLimitKeyResolver} beans.
     *
     * @param rateLimiterServiceProvider optional rate limiter service bean
     * @param clientIpResolverProvider   optional client IP resolver bean
     * @param keyResolverProvider        optional custom key resolver strategy bean
     */
    @Autowired
    public RateLimitInterceptor(
            ObjectProvider<RateLimiterService> rateLimiterServiceProvider,
            ObjectProvider<ClientIpResolver> clientIpResolverProvider,
            ObjectProvider<RateLimitKeyResolver> keyResolverProvider) {
        this(
                rateLimiterServiceProvider != null ? rateLimiterServiceProvider.getIfAvailable() : null,
                clientIpResolverProvider != null ? clientIpResolverProvider.getIfAvailable() : null,
                keyResolverProvider != null ? keyResolverProvider.getIfAvailable() : null);
    }

    /**
     * Creates an interceptor with an explicit limiter and IP resolver using the default key strategy.
     *
     * @param rateLimiterService rate limiter service (rate limiting disabled when {@code null})
     * @param clientIpResolver   client IP resolver (defaults to TCP peer resolver when {@code null})
     */
    public RateLimitInterceptor(RateLimiterService rateLimiterService, ClientIpResolver clientIpResolver) {
        this(rateLimiterService, clientIpResolver, null);
    }

    /**
     * Creates an interceptor with an explicit limiter, IP resolver, and custom key strategy.
     *
     * @param rateLimiterService rate limiter service (rate limiting disabled when {@code null})
     * @param clientIpResolver   client IP resolver (defaults to TCP peer resolver when {@code null})
     * @param keyResolver        custom key resolver strategy (default strategy used when {@code null})
     */
    public RateLimitInterceptor(
            RateLimiterService rateLimiterService,
            ClientIpResolver clientIpResolver,
            RateLimitKeyResolver keyResolver) {
        this.rateLimiterService = rateLimiterService;
        // Web slice tests do not load the resolver; without it requests are keyed by the TCP peer.
        this.clientIpResolver = clientIpResolver != null ? clientIpResolver : new ClientIpResolver();
        this.keyResolver = keyResolver != null ? keyResolver : RateLimitInterceptor::defaultResolveKeys;
    }

    @Override
    public boolean preHandle(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull Object handler) {
        if (!(handler instanceof HandlerMethod handlerMethod)) {
            return true;
        }

        RateLimited rateLimited = resolveAnnotation(handlerMethod);
        if (rateLimited == null || rateLimiterService == null || !rateLimiterService.isEnabled()) {
            return true;
        }

        int maxRequests = rateLimited.maxRequests();
        int windowSeconds = rateLimited.windowSeconds();
        if (maxRequests <= 0 || windowSeconds <= 0) {
            log.warn("Ignoring misconfigured @RateLimited on {}.{} (maxRequests={}, windowSeconds={})",
                    handlerMethod.getBeanType().getSimpleName(),
                    handlerMethod.getMethod().getName(),
                    maxRequests,
                    windowSeconds);
            return true;
        }

        String clientIp = clientIpResolver.resolve(request);
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        List<String> keys = keyResolver.resolveKeys(request, handlerMethod, rateLimited, clientIp, auth);
        if (keys == null || keys.isEmpty()) {
            return true;
        }

        Duration window = Duration.ofSeconds(windowSeconds);
        int minRemaining = Integer.MAX_VALUE;
        boolean evaluatedAny = false;

        for (String key : keys) {
            if (key == null || key.isBlank()) {
                continue;
            }
            evaluatedAny = true;
            RateLimiterService.RateLimitDecision decision = evaluateBucket(key, maxRequests, window);
            if (!decision.allowed()) {
                long retryAfter = Math.max(1L, decision.retryAfterSeconds());
                response.setHeader("X-RateLimit-Limit", String.valueOf(maxRequests));
                response.setHeader("X-RateLimit-Remaining", "0");
                log.warn("Rate limit breached for key='{}'. Needs wait {}s", key, retryAfter);
                throw new RateLimitExceededException(
                        formatMessage(rateLimited.message(), retryAfter),
                        retryAfter);
            }
            minRemaining = Math.min(minRemaining, Math.max(0, decision.remaining()));
        }

        if (evaluatedAny) {
            response.setHeader("X-RateLimit-Limit", String.valueOf(maxRequests));
            response.setHeader("X-RateLimit-Remaining", String.valueOf(minRemaining));
        }

        return true;
    }

    /**
     * Prefers the single-pass atomic {@link RateLimiterService#acquire} API, with a fallback for
     * legacy Mockito mocks that stub only {@code tryAcquire} / {@code getRemainingAttempts}.
     */
    private RateLimiterService.RateLimitDecision evaluateBucket(String key, int maxRequests, Duration window) {
        RateLimiterService.RateLimitDecision decision = rateLimiterService.acquire(key, maxRequests, window);
        if (decision != null) {
            return decision;
        }
        boolean allowed = rateLimiterService.tryAcquire(key, maxRequests, window);
        if (allowed) {
            int remaining = Math.max(0, rateLimiterService.getRemainingAttempts(key, maxRequests, window));
            return new RateLimiterService.RateLimitDecision(true, remaining, 0L);
        }
        long retryAfter = Math.max(1L, rateLimiterService.getSecondsUntilReset(key, window));
        return new RateLimiterService.RateLimitDecision(false, 0, retryAfter);
    }

    private static RateLimited resolveAnnotation(HandlerMethod handlerMethod) {
        RateLimited methodAnnotation = AnnotatedElementUtils.findMergedAnnotation(
                handlerMethod.getMethod(), RateLimited.class);
        if (methodAnnotation != null) {
            return methodAnnotation;
        }
        return AnnotatedElementUtils.findMergedAnnotation(handlerMethod.getBeanType(), RateLimited.class);
    }

    private static List<String> defaultResolveKeys(
            HttpServletRequest request,
            HandlerMethod handlerMethod,
            RateLimited rateLimited,
            String clientIp,
            Authentication auth) {
        String actionKey = rateLimited.key().isBlank()
                ? handlerMethod.getBeanType().getSimpleName() + "." + handlerMethod.getMethod().getName()
                : rateLimited.key();

        if (auth != null && auth.isAuthenticated()
                && auth.getPrincipal() instanceof RevocableUserDetails principal
                && principal.getUserId() != null) {
            Long userId = principal.getUserId();
            // Enforce the user-scoped bucket first so rotating IPs cannot bypass per-user limits
            // or pollute new IP buckets once the user is throttled.
            String userKey = "rate_limit:" + actionKey + ":user:" + userId;
            String ipAndUserKey = "rate_limit:" + actionKey + ":" + clientIp + ":user:" + userId;
            return List.of(userKey, ipAndUserKey);
        }

        return List.of("rate_limit:" + actionKey + ":" + clientIp);
    }

    private static String formatMessage(String template, long retryAfter) {
        if (template == null || template.isBlank()) {
            return String.format(DEFAULT_MESSAGE_TEMPLATE, retryAfter);
        }
        try {
            return String.format(template, retryAfter);
        } catch (IllegalFormatException _) {
            return template;
        }
    }
}
