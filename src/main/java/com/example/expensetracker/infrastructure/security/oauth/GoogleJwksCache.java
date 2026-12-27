package com.example.expensetracker.infrastructure.security.oauth;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.security.Jwk;
import io.jsonwebtoken.security.JwkSet;
import io.jsonwebtoken.security.Jwks;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.authentication.BadCredentialsException;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.Key;
import java.security.PublicKey;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Thread-safe JWKS fetcher and TTL cache for Google OIDC verification keys
 * extracted from {@link GoogleIdTokenVerifier} (SRP).
 */
@Slf4j
final class GoogleJwksCache implements AutoCloseable {

    private static final Pattern MAX_AGE_PATTERN = Pattern.compile("(?i)(?:^|,|\\s)max-age\\s*=\\s*(\\d+)");
    private static final Duration MIN_CACHE_TTL = Duration.ofSeconds(60);
    private static final Duration MAX_CACHE_TTL = Duration.ofHours(24);
    private static final int MAX_FETCH_ATTEMPTS = 2;
    private static final int MAX_JWKS_BODY_CHARS = 512 * 1024;

    private final GoogleOAuthProperties properties;
    private final HttpClient httpClient;
    private final boolean ownsHttpClient;
    private final Clock clock;
    private final ReentrantLock refreshLock = new ReentrantLock();

    private volatile CachedJwks cachedJwks;

    GoogleJwksCache(GoogleOAuthProperties properties, HttpClient httpClient, Clock clock) {
        this.properties = properties;
        this.clock = clock;
        if (httpClient != null) {
            this.httpClient = httpClient;
            this.ownsHttpClient = false;
        } else {
            this.httpClient = HttpClient.newBuilder()
                    .version(HttpClient.Version.HTTP_2)
                    .connectTimeout(properties.effectiveConnectTimeout())
                    .build();
            this.ownsHttpClient = true;
        }
    }

    PublicKey lookupPublicKey(String keyId) {
        Instant now = clock.instant();
        CachedJwks current = cachedJwks;

        if (current != null && now.isBefore(current.expiresAt())) {
            PublicKey cachedKey = current.keys().get(keyId);
            if (cachedKey != null) {
                return cachedKey;
            }
            if (Duration.between(current.fetchedAt(), now).compareTo(properties.effectiveMinJwksRefreshInterval()) < 0) {
                return null;
            }
        }

        refreshLock.lock();
        try {
            now = clock.instant();
            current = cachedJwks;
            if (current != null && now.isBefore(current.expiresAt())) {
                PublicKey cachedKey = current.keys().get(keyId);
                if (cachedKey != null) {
                    return cachedKey;
                }
                if (Duration.between(current.fetchedAt(), now).compareTo(properties.effectiveMinJwksRefreshInterval()) < 0) {
                    return null;
                }
            }
            CachedJwks refreshed = fetchJwks(now);
            cachedJwks = refreshed;
            return refreshed.keys().get(keyId);
        } finally {
            refreshLock.unlock();
        }
    }

    @Override
    public void close() {
        if (ownsHttpClient) {
            httpClient.close();
        }
    }

    private CachedJwks fetchJwks(Instant now) {
        URI jwksUri = properties.effectiveJwksUri();
        HttpRequest request = HttpRequest.newBuilder()
                .uri(jwksUri)
                .timeout(properties.effectiveRequestTimeout())
                .header("Accept", "application/json")
                .GET()
                .build();

        HttpResponse<String> response;
        for (int attempt = 1; ; attempt++) {
            try {
                response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
                if (response.statusCode() == 200) {
                    break;
                }
                if (response.statusCode() < 500 || attempt == MAX_FETCH_ATTEMPTS) {
                    log.warn("Google JWKS fetch failed with HTTP status {}", response.statusCode());
                    throw new BadCredentialsException("Google sign-in failed: could not load verification keys.");
                }
            } catch (IOException e) {
                if (attempt == MAX_FETCH_ATTEMPTS) {
                    log.warn("Google JWKS fetch I/O error: {}", LoggingUtils.sanitize(e.getMessage()));
                    throw new BadCredentialsException(
                            "Google sign-in failed: could not reach Google's verification service.");
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new BadCredentialsException("Google sign-in failed: verification was interrupted.");
            }
        }

        if (response.body() == null || response.body().isBlank()) {
            throw new BadCredentialsException("Google sign-in failed: empty verification key set.");
        }
        if (response.body().length() > MAX_JWKS_BODY_CHARS) {
            log.warn("Google JWKS payload exceeded max allowed size ({} chars)", response.body().length());
            throw new BadCredentialsException("Google sign-in failed: verification key set too large.");
        }

        Map<String, PublicKey> parsedKeys = parsePublicKeys(response.body());
        if (parsedKeys.isEmpty()) {
            throw new BadCredentialsException("Google sign-in failed: no usable verification keys returned.");
        }

        Duration ttl = parseCacheTtl(response.headers().firstValue("Cache-Control").orElse(null));
        return new CachedJwks(Map.copyOf(parsedKeys), now.plus(ttl), now);
    }

    private Map<String, PublicKey> parsePublicKeys(String jwksJson) {
        try {
            JwkSet jwkSet = Jwks.setParser().build().parse(jwksJson);
            Map<String, PublicKey> keys = new HashMap<>();
            for (Jwk<?> jwk : jwkSet.getKeys()) {
                Object use = jwk.get("use");
                if (use instanceof String useStr && !useStr.isBlank() && !"sig".equalsIgnoreCase(useStr)) {
                    continue;
                }
                String id = jwk.getId();
                Key key = jwk.toKey();
                if (id != null && !id.isBlank() && key instanceof PublicKey publicKey) {
                    keys.put(id, publicKey);
                }
            }
            return keys;
        } catch (JwtException | IllegalArgumentException e) {
            log.warn("Failed to parse Google JWKS payload: {}", e.getClass().getSimpleName());
            throw new BadCredentialsException("Google sign-in failed: invalid verification key set.");
        }
    }

    private Duration parseCacheTtl(String cacheControl) {
        if (cacheControl != null && !cacheControl.isBlank()) {
            Matcher matcher = MAX_AGE_PATTERN.matcher(cacheControl);
            if (matcher.find()) {
                try {
                    long seconds = Long.parseLong(matcher.group(1));
                    Duration parsed = Duration.ofSeconds(seconds);
                    if (parsed.compareTo(MIN_CACHE_TTL) < 0) return MIN_CACHE_TTL;
                    if (parsed.compareTo(MAX_CACHE_TTL) > 0) return MAX_CACHE_TTL;
                    return parsed;
                } catch (NumberFormatException _) {
                    // Fall through to configured default TTL
                }
            }
        }
        return properties.effectiveDefaultJwksCacheTtl();
    }

    private record CachedJwks(Map<String, PublicKey> keys, Instant expiresAt, Instant fetchedAt) {
    }
}
