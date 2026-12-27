package com.example.expensetracker.infrastructure.resilience.sync;

import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimiterService;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

/**
 * Package-private authentication, loopback verification, rate-limiting, and secure response
 * helpers for {@link SyncController}.
 */
@Slf4j
final class SyncAccessGuard {

    private static final String RETRY_AFTER_SECONDS = "60";
    private static final List<String> PROXY_HEADERS = List.of(
            "X-Forwarded-For", "X-Real-IP", "Forwarded",
            "CF-Connecting-IP", "True-Client-IP", "X-Forwarded-Host", "Via"
    );

    private SyncAccessGuard() {}

    static String clientIp(HttpServletRequest request, ClientIpResolver resolver) {
        if (request == null) {
            return "unknown";
        }
        return resolver != null ? resolver.resolve(request) : request.getRemoteAddr();
    }

    static boolean isUnproxiedLoopbackRequest(HttpServletRequest request, boolean loopbackBypassEnabled) {
        if (request == null || !loopbackBypassEnabled) {
            return false;
        }
        for (String header : PROXY_HEADERS) {
            if (request.getHeader(header) != null) {
                return false;
            }
        }
        String addr = request.getRemoteAddr();
        return "127.0.0.1".equals(addr) || "0:0:0:0:0:0:0:1".equals(addr) || "::1".equals(addr);
    }

    static boolean isAdministratorSession() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(a -> "ROLE_ADMIN".equals(a) || "ROLE_SUPER_ADMIN".equals(a));
    }

    static boolean isSuperAdminSession() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_SUPER_ADMIN"::equals);
    }

    static boolean hasValidSyncToken(String syncToken, String syncSecretKey) {
        if (syncSecretKey == null || syncSecretKey.isBlank() || syncToken == null || syncToken.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(sha256(syncToken.trim()), sha256(syncSecretKey.trim()));
    }

    private static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }

    static ResponseEntity<Map<String, Object>> validateLocalSyncAccess(
            String syncToken, String syncSecretKey, boolean loopbackBypassEnabled,
            HttpServletRequest request, ClientIpResolver resolver, RateLimiterService rateLimiterService) {
        String ip = clientIp(request, resolver);
        if (isUnproxiedLoopbackRequest(request, loopbackBypassEnabled)
                || hasValidSyncToken(syncToken, syncSecretKey)
                || isSuperAdminSession()) {
            if (!rateLimiterService.tryAcquire("sync:" + ip, 15, Duration.ofMinutes(1))) {
                log.warn("Rate limit exceeded for sync operations from IP={}", ip);
                return tooManyRequests("Too many sync requests. Please try again later.");
            }
            return null;
        }
        if (!rateLimiterService.tryAcquire("sync-fail:" + ip, 20, Duration.ofMinutes(1))) {
            return tooManyRequests("Too many sync requests. Please try again later.");
        }
        log.warn("Unauthorized sync attempt from IP={}", ip);
        return noStoreResponse(HttpStatus.UNAUTHORIZED, Map.of(
                "status", "error",
                "message", "Unauthorized: valid X-Sync-Token required for sync operations."));
    }

    static ResponseEntity<Map<String, Object>> validateHfSyncAccess(
            String syncToken, String syncSecretKey,
            HttpServletRequest request, ClientIpResolver resolver, RateLimiterService rateLimiterService) {
        String ip = clientIp(request, resolver);
        if (hasValidSyncToken(syncToken, syncSecretKey) || isSuperAdminSession()) {
            if (!rateLimiterService.tryAcquire("sync-hf:" + ip, 5, Duration.ofMinutes(1))) {
                log.warn("Rate limit exceeded for Hugging Face sync from IP={}", ip);
                return tooManyRequests("Too many Hugging Face sync requests. Please try again later.");
            }
            return null;
        }
        if (!rateLimiterService.tryAcquire("sync-fail:" + ip, 20, Duration.ofMinutes(1))) {
            return tooManyRequests("Too many Hugging Face sync requests. Please try again later.");
        }
        log.warn("Unauthorized HF sync attempt from IP={}", ip);
        return noStoreResponse(HttpStatus.UNAUTHORIZED, Map.of(
                "status", "error",
                "message", "Unauthorized: valid X-Sync-Token required for Hugging Face backup operations."));
    }

    static ResponseEntity<Map<String, Object>> validateHfStatusAccess(
            String syncToken, String syncSecretKey,
            HttpServletRequest request, ClientIpResolver resolver, RateLimiterService rateLimiterService) {
        String ip = clientIp(request, resolver);
        if (!hasValidSyncToken(syncToken, syncSecretKey) && !isAdministratorSession()) {
            if (!rateLimiterService.tryAcquire("sync-fail:" + ip, 20, Duration.ofMinutes(1))) {
                return tooManyRequests("Too many status requests. Please try again later.");
            }
            log.warn("Unauthorized HF status attempt from IP={}", ip);
            return noStoreResponse(HttpStatus.UNAUTHORIZED, Map.of(
                    "status", "error",
                    "message", "Unauthorized: valid X-Sync-Token or an administrator session is required."));
        }
        if (!rateLimiterService.tryAcquire("sync-status:" + ip, 30, Duration.ofMinutes(1))) {
            return tooManyRequests("Too many status requests. Please try again later.");
        }
        return null;
    }

    static ResponseEntity<Map<String, Object>> tooManyRequests(String message) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(Map.of("status", "error", "message", message));
    }

    static ResponseEntity<Map<String, Object>> noStoreResponse(HttpStatus status, Map<String, Object> body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(body);
    }
}
