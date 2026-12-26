package com.example.expensetracker.infrastructure.security.ratelimit;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.web.method.HandlerMethod;
import java.util.List;

/**
 * Strategy interface for resolving one or more rate-limit bucket keys for an incoming
 * {@link RateLimited} controller invocation.
 *
 * <p>Registering a custom {@code RateLimitKeyResolver} Spring bean overrides the default
 * IP + authenticated-user scoping in {@link RateLimitInterceptor} without modifying the
 * interceptor itself (for example, to key by API key, tenant ID, or custom headers).</p>
 *
 * @author Yogeshwaran
 */
@FunctionalInterface
public interface RateLimitKeyResolver {

    /**
     * Resolves the ordered list of rate-limit bucket keys to enforce for the given request.
     *
     * @param request        current HTTP servlet request
     * @param handlerMethod  target Spring MVC handler method
     * @param rateLimited    resolved {@link RateLimited} annotation metadata
     * @param clientIp       resolved canonical client IP address
     * @param authentication current Spring Security authentication, or {@code null}
     * @return non-null list of bucket keys to enforce (blank entries are ignored)
     */
    List<String> resolveKeys(
            HttpServletRequest request,
            HandlerMethod handlerMethod,
            RateLimited rateLimited,
            String clientIp,
            Authentication authentication);
}
