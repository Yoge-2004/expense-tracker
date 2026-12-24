package com.example.expensetracker.infrastructure.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.net.URI;
import java.time.Duration;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Externalized configuration for Google OIDC ID token verification.
 *
 * <p>Supports both the legacy single {@code google.oauth.client-id} property (including
 * comma-separated values) and the multi-platform {@code google.oauth.allowed-client-ids}
 * list so Web, iOS, and Android OAuth clients can share the same backend.</p>
 *
 * @param clientId               primary (or comma-separated) Google OAuth 2.0 Client ID(s)
 * @param allowedClientIds       additional allowed OAuth 2.0 Client IDs
 * @param jwksUri                Google OIDC JWKS endpoint URI
 * @param connectTimeout         HTTP connect timeout when fetching JWKS
 * @param requestTimeout         HTTP request timeout when fetching JWKS
 * @param defaultJwksCacheTtl    fallback JWKS cache TTL when {@code Cache-Control: max-age} is absent
 * @param minJwksRefreshInterval minimum interval between forced unknown-{@code kid} JWKS refreshes
 * @param clockSkew              allowed clock skew when validating {@code exp} and {@code nbf}
 */
@ConfigurationProperties(prefix = "google.oauth")
public record GoogleOAuthProperties(
        String clientId,
        List<String> allowedClientIds,
        URI jwksUri,
        Duration connectTimeout,
        Duration requestTimeout,
        Duration defaultJwksCacheTtl,
        Duration minJwksRefreshInterval,
        Duration clockSkew
) {

    /** Default Google OIDC JWKS discovery certificates endpoint. */
    public static final URI DEFAULT_JWKS_URI = URI.create("https://www.googleapis.com/oauth2/v3/certs");

    /** Default HTTP connect timeout. */
    public static final Duration DEFAULT_CONNECT_TIMEOUT = Duration.ofSeconds(5);

    /** Default HTTP request timeout. */
    public static final Duration DEFAULT_REQUEST_TIMEOUT = Duration.ofSeconds(5);

    /** Default JWKS cache TTL when {@code Cache-Control} lacks {@code max-age}. */
    public static final Duration DEFAULT_JWKS_CACHE_TTL = Duration.ofHours(1);

    /** Minimum cooldown between unknown-{@code kid} refreshes to prevent DoS amplification. */
    public static final Duration DEFAULT_MIN_REFRESH_INTERVAL = Duration.ofSeconds(30);

    /** Default allowed clock skew for JWT {@code exp}/{@code nbf} checks. */
    public static final Duration DEFAULT_CLOCK_SKEW = Duration.ofSeconds(60);

    /**
     * Returns default properties with no configured client IDs (fails closed).
     *
     * @return default {@link GoogleOAuthProperties}
     */
    public static GoogleOAuthProperties defaults() {
        return new GoogleOAuthProperties(
                null,
                List.of(),
                DEFAULT_JWKS_URI,
                DEFAULT_CONNECT_TIMEOUT,
                DEFAULT_REQUEST_TIMEOUT,
                DEFAULT_JWKS_CACHE_TTL,
                DEFAULT_MIN_REFRESH_INTERVAL,
                DEFAULT_CLOCK_SKEW
        );
    }

    /**
     * Merges {@code clientId} (splitting commas if present) and {@code allowedClientIds}
     * into an immutable set of trimmed, non-blank OAuth client IDs.
     *
     * @return immutable set of allowed OAuth client IDs
     */
    /**
     * Returns the primary Google OAuth Client ID suitable for frontend sign-in configuration
     * (first comma-delimited entry of {@code clientId}, or first non-blank entry of
     * {@code allowedClientIds}), or an empty string if unconfigured.
     *
     * @return primary OAuth client ID, or empty string
     */
    public String primaryClientId() {
        if (clientId != null && !clientId.isBlank()) {
            for (String part : clientId.split(",")) {
                String trimmed = part.trim();
                if (!trimmed.isEmpty()) {
                    return trimmed;
                }
            }
        }
        if (allowedClientIds != null) {
            for (String candidate : allowedClientIds) {
                if (candidate != null && !candidate.isBlank()) {
                    return candidate.trim();
                }
            }
        }
        return "";
    }

    public Set<String> effectiveAllowedClientIds() {
        Set<String> result = new LinkedHashSet<>();
        if (clientId != null && !clientId.isBlank()) {
            Arrays.stream(clientId.split(","))
                    .map(String::trim)
                    .filter(s -> !s.isBlank())
                    .forEach(result::add);
        }
        if (allowedClientIds != null) {
            allowedClientIds.stream()
                    .filter(s -> s != null && !s.isBlank())
                    .map(String::trim)
                    .forEach(result::add);
        }
        return Set.copyOf(result);
    }

    /**
     * Returns the configured JWKS URI or {@link #DEFAULT_JWKS_URI}.
     *
     * @return effective JWKS URI
     */
    public URI effectiveJwksUri() {
        return jwksUri != null ? jwksUri : DEFAULT_JWKS_URI;
    }

    /**
     * Returns the configured connect timeout or {@link #DEFAULT_CONNECT_TIMEOUT}.
     *
     * @return effective connect timeout
     */
    public Duration effectiveConnectTimeout() {
        return isPositive(connectTimeout) ? connectTimeout : DEFAULT_CONNECT_TIMEOUT;
    }

    /**
     * Returns the configured request timeout or {@link #DEFAULT_REQUEST_TIMEOUT}.
     *
     * @return effective request timeout
     */
    public Duration effectiveRequestTimeout() {
        return isPositive(requestTimeout) ? requestTimeout : DEFAULT_REQUEST_TIMEOUT;
    }

    /**
     * Returns the configured fallback JWKS cache TTL or {@link #DEFAULT_JWKS_CACHE_TTL}.
     *
     * @return effective fallback JWKS cache TTL
     */
    public Duration effectiveDefaultJwksCacheTtl() {
        return isPositive(defaultJwksCacheTtl) ? defaultJwksCacheTtl : DEFAULT_JWKS_CACHE_TTL;
    }

    /**
     * Returns the minimum interval between forced unknown-{@code kid} refreshes.
     *
     * @return effective minimum refresh interval
     */
    public Duration effectiveMinJwksRefreshInterval() {
        return (minJwksRefreshInterval != null && !minJwksRefreshInterval.isNegative())
                ? minJwksRefreshInterval
                : DEFAULT_MIN_REFRESH_INTERVAL;
    }

    /**
     * Returns the allowed JWT clock skew or {@link #DEFAULT_CLOCK_SKEW}.
     *
     * @return effective clock skew
     */
    public Duration effectiveClockSkew() {
        return (clockSkew != null && !clockSkew.isNegative()) ? clockSkew : DEFAULT_CLOCK_SKEW;
    }

    private static boolean isPositive(Duration duration) {
        return duration != null && !duration.isZero() && !duration.isNegative();
    }
}
