package com.example.expensetracker.infrastructure.security.ratelimit;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Enforces sliding-window rate limiting on Spring MVC controller methods or classes.
 *
 * <p>Requests exceeding {@link #maxRequests()} within {@link #windowSeconds()} are rejected
 * with HTTP {@code 429 Too Many Requests} and a {@code Retry-After} response header.</p>
 *
 * <p>Example usage on an authentication endpoint:</p>
 * <pre>{@code
 * @PostMapping("/login")
 * @RateLimited(
 *     key = "auth-login",
 *     maxRequests = 10,
 *     windowSeconds = 60,
 *     message = "Too many login attempts. Please try again in %d seconds."
 * )
 * public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) { ... }
 * }</pre>
 *
 * @author Yogeshwaran
 */
@Target({ElementType.METHOD, ElementType.TYPE})
@Retention(RetentionPolicy.RUNTIME)
public @interface RateLimited {

    /**
     * Unique bucket identifier for the rate-limited action (for example {@code "auth-login"}).
     * Defaults to the handler method name when left blank.
     *
     * @return rate-limit bucket key
     */
    String key() default "";

    /**
     * Maximum number of allowed requests within {@link #windowSeconds()}.
     *
     * @return request cap per window (default {@code 10})
     */
    int maxRequests() default 10;

    /**
     * Sliding window duration in seconds.
     *
     * @return window length in seconds (default {@code 60})
     */
    int windowSeconds() default 60;

    /**
     * Error message template returned when the rate limit is exceeded.
     * Supports a {@code %d} placeholder for the remaining {@code Retry-After} seconds.
     *
     * @return formatted HTTP 429 message template
     */
    String message() default "Too many requests. Please try again in %d seconds.";
}
