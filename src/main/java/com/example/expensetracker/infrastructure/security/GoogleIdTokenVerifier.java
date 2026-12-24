package com.example.expensetracker.infrastructure.security;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Header;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwsHeader;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Jwk;
import io.jsonwebtoken.security.JwkSet;
import io.jsonwebtoken.security.Jwks;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Component;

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
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Verifies Google Sign-In OIDC ID tokens locally against Google's cached JWKS public keys.
 *
 * <p>Validates the asymmetric JWS signature ({@code RS*}/{@code PS*}/{@code ES*}),
 * {@code iss}, multi-client {@code aud}/{@code azp}, {@code exp}/{@code nbf},
 * {@code sub}, and {@code email_verified} claims without forwarding raw ID tokens
 * to Google's {@code tokeninfo} debugging endpoint.</p>
 */
@Slf4j
@Component
public class GoogleIdTokenVerifier implements OAuthIdTokenVerifier, DisposableBean {

    private static final String PROVIDER_ID = "google";
    private static final Set<String> VALID_ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");
    private static final Pattern MAX_AGE_PATTERN = Pattern.compile("(?i)(?:^|,|\\s)max-age\\s*=\\s*(\\d+)");
    private static final Duration MIN_CACHE_TTL = Duration.ofSeconds(60);
    private static final Duration MAX_CACHE_TTL = Duration.ofHours(24);
    private static final int MAX_FETCH_ATTEMPTS = 2;
    private static final int MAX_JWKS_BODY_CHARS = 512 * 1024;
    private static final int MAX_DISPLAY_NAME_LENGTH = 120;
    private static final int MAX_PICTURE_URL_LENGTH = 2048;

    private final GoogleOAuthProperties properties;
    private final HttpClient httpClient;
    private final boolean ownsHttpClient;
    private final Clock clock;
    private final ReentrantLock refreshLock = new ReentrantLock();

    private volatile CachedJwks cachedJwks;

    /**
     * Spring-managed constructor binding externalized {@link GoogleOAuthProperties}.
     *
     * @param properties externalized Google OAuth verification properties
     */
    @Autowired
    public GoogleIdTokenVerifier(GoogleOAuthProperties properties) {
        this(properties, null, Clock.systemUTC());
    }

    /**
     * Package-private constructor for deterministic unit testing with a custom
     * {@link HttpClient} and {@link Clock}.
     *
     * @param properties Google OAuth verification properties
     * @param httpClient optional HTTP client (defaults to a managed HTTP/2 client)
     * @param clock      optional clock (defaults to {@link Clock#systemUTC()})
     */
    GoogleIdTokenVerifier(GoogleOAuthProperties properties, HttpClient httpClient, Clock clock) {
        this.properties = properties != null ? properties : GoogleOAuthProperties.defaults();
        this.clock = clock != null ? clock : Clock.systemUTC();
        if (httpClient != null) {
            this.httpClient = httpClient;
            this.ownsHttpClient = false;
        } else {
            this.httpClient = HttpClient.newBuilder()
                    .version(HttpClient.Version.HTTP_2)
                    .connectTimeout(this.properties.effectiveConnectTimeout())
                    .build();
            this.ownsHttpClient = true;
        }
    }

    /**
     * Verified Google identity returned by {@link #verify(String)}.
     *
     * @param subject immutable Google account subject identifier ({@code sub})
     * @param email   normalized verified email address
     * @param name    display name (or email local-part fallback)
     * @param picture validated HTTPS profile picture URL, or {@code null}
     */
    public record VerifiedIdentity(String subject, String email, String name, String picture) {

        /**
         * Backwards-compatible two-argument constructor.
         *
         * @param email verified email address
         * @param name  display name
         */
        public VerifiedIdentity(String email, String name) {
            this(null, email, name, null);
        }

        /**
         * Backwards-compatible three-argument constructor.
         *
         * @param email   verified email address
         * @param name    display name
         * @param picture profile picture URL, or {@code null}
         */
        public VerifiedIdentity(String email, String name, String picture) {
            this(null, email, name, picture);
        }
    }

    @Override
    public String providerId() {
        return PROVIDER_ID;
    }

    @Override
    public VerifiedOAuthIdentity verifyIdToken(String idToken) {
        VerifiedIdentity verified = verify(idToken);
        return new VerifiedOAuthIdentity(verified.subject(), verified.email(), verified.name(), verified.picture());
    }

    /**
     * Cryptographically verifies a Google OIDC ID token and extracts its verified identity.
     *
     * @param idToken raw Google ID token (JWT)
     * @return verified identity containing {@code sub}, normalized {@code email}, {@code name}, and {@code picture}
     * @throws BadCredentialsException if the token is missing, malformed, expired, untrusted, or unverified
     */
    public VerifiedIdentity verify(String idToken) {
        if (idToken == null || idToken.isBlank()) {
            throw new BadCredentialsException("Google sign-in failed: no credential supplied.");
        }

        Set<String> allowedClientIds = properties.effectiveAllowedClientIds();
        if (allowedClientIds.isEmpty()) {
            log.error("Google OAuth verification rejected: no allowed Google OAuth client IDs configured");
            throw new BadCredentialsException("Google sign-in is not available.");
        }

        Claims claims;
        try {
            claims = Jwts.parser()
                    .clock(() -> Date.from(clock.instant()))
                    .clockSkewSeconds(Math.max(0L, properties.effectiveClockSkew().toSeconds()))
                    .keyLocator(this::resolveVerificationKey)
                    .build()
                    .parseSignedClaims(idToken.trim())
                    .getPayload();
        } catch (BadCredentialsException e) {
            throw e;
        } catch (JwtException | IllegalArgumentException e) {
            log.warn("Google ID token verification failed: {}", e.getClass().getSimpleName());
            throw new BadCredentialsException("Google sign-in failed: token could not be verified.");
        }

        validateIssuer(claims);
        validateAudience(claims, allowedClientIds);
        validateExpiration(claims);

        String subject = claims.getSubject();
        if (subject == null || subject.isBlank()) {
            throw new BadCredentialsException("Google sign-in failed: missing token subject.");
        }

        boolean emailVerified = isEmailVerified(claims.get("email_verified"));
        String rawEmail = claims.get("email", String.class);
        if (rawEmail == null || rawEmail.isBlank() || !emailVerified) {
            throw new BadCredentialsException("Google sign-in failed: email not verified by Google.");
        }
        String email = validateAndNormalizeEmail(rawEmail);
        int atIndex = email.indexOf('@');

        String name = sanitizeDisplayName(claims.get("name", String.class), email.substring(0, atIndex));
        String picture = sanitizePictureUrl(claims.get("picture", String.class));

        return new VerifiedIdentity(subject.trim(), email, name, picture);
    }

    @Override
    public void destroy() {
        if (ownsHttpClient) {
            httpClient.close();
        }
    }

    private Key resolveVerificationKey(Header header) {
        if (!(header instanceof JwsHeader jwsHeader)) {
            throw new BadCredentialsException("Google sign-in failed: unsigned token.");
        }
        String alg = jwsHeader.getAlgorithm();
        if (alg == null || !(alg.startsWith("RS") || alg.startsWith("PS") || alg.startsWith("ES"))) {
            throw new BadCredentialsException("Google sign-in failed: unsupported token algorithm.");
        }
        String keyId = jwsHeader.getKeyId();
        if (keyId == null || keyId.isBlank()) {
            throw new BadCredentialsException("Google sign-in failed: missing signing key identifier.");
        }

        PublicKey key = lookupPublicKey(keyId);
        if (key == null) {
            throw new BadCredentialsException("Google sign-in failed: signing key not recognized.");
        }
        return key;
    }

    private PublicKey lookupPublicKey(String keyId) {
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

    private CachedJwks fetchJwks(Instant now) {
        URI jwksUri = properties.effectiveJwksUri();
        HttpRequest request = HttpRequest.newBuilder()
                .uri(jwksUri)
                .timeout(properties.effectiveRequestTimeout())
                .header("Accept", "application/json")
                .GET()
                .build();

        HttpResponse<String> response = null;
        for (int attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt++) {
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

        if (response == null || response.body() == null || response.body().isBlank()) {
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
                    if (parsed.compareTo(MIN_CACHE_TTL) < 0) {
                        return MIN_CACHE_TTL;
                    }
                    if (parsed.compareTo(MAX_CACHE_TTL) > 0) {
                        return MAX_CACHE_TTL;
                    }
                    return parsed;
                } catch (NumberFormatException _) {
                    // Fall through to configured default TTL
                }
            }
        }
        return properties.effectiveDefaultJwksCacheTtl();
    }

    private static void validateIssuer(Claims claims) {
        String iss = claims.getIssuer();
        if (iss == null || !VALID_ISSUERS.contains(iss)) {
            throw new BadCredentialsException("Google sign-in failed: invalid token issuer.");
        }
    }

    private static void validateAudience(Claims claims, Set<String> allowedClientIds) {
        Set<String> audience = claims.getAudience();
        if (audience == null || audience.isEmpty()) {
            throw new BadCredentialsException("Google sign-in failed: token was not issued for this application.");
        }
        boolean audienceMatches = audience.stream().anyMatch(allowedClientIds::contains);
        if (!audienceMatches) {
            throw new BadCredentialsException("Google sign-in failed: token was not issued for this application.");
        }
        if (audience.size() > 1) {
            String azp = claims.get("azp", String.class);
            if (azp == null || !allowedClientIds.contains(azp)) {
                throw new BadCredentialsException("Google sign-in failed: unauthorized token presenter.");
            }
        }
    }

    private static void validateExpiration(Claims claims) {
        if (claims.getExpiration() == null) {
            throw new BadCredentialsException("Google sign-in failed: token missing expiration.");
        }
    }

    private static boolean isEmailVerified(Object rawClaim) {
        if (rawClaim instanceof Boolean boolVal) {
            return boolVal;
        }
        if (rawClaim instanceof String strVal) {
            return "true".equalsIgnoreCase(strVal.trim());
        }
        return false;
    }

    private static String validateAndNormalizeEmail(String rawEmail) {
        String email = rawEmail.trim().toLowerCase(Locale.ROOT);
        int atIndex = email.indexOf('@');
        if (atIndex <= 0
                || atIndex == email.length() - 1
                || email.indexOf('@', atIndex + 1) >= 0
                || email.indexOf('.', atIndex) <= atIndex + 1
                || email.endsWith(".")) {
            throw new BadCredentialsException("Google sign-in failed: invalid email claim.");
        }
        for (int i = 0; i < email.length(); i++) {
            char c = email.charAt(i);
            if (Character.isISOControl(c) || Character.isWhitespace(c)) {
                throw new BadCredentialsException("Google sign-in failed: invalid email claim.");
            }
        }
        return email;
    }

    private static String sanitizeDisplayName(String rawName, String fallback) {
        if (rawName == null || rawName.isBlank()) {
            return fallback;
        }
        String sanitized = LoggingUtils.sanitize(rawName).trim();
        if (sanitized.isEmpty()) {
            return fallback;
        }
        return sanitized.length() > MAX_DISPLAY_NAME_LENGTH
                ? sanitized.substring(0, MAX_DISPLAY_NAME_LENGTH)
                : sanitized;
    }

    private static String sanitizePictureUrl(String rawPicture) {
        if (rawPicture == null || rawPicture.isBlank()) {
            return null;
        }
        String trimmed = rawPicture.trim();
        if (trimmed.length() > MAX_PICTURE_URL_LENGTH) {
            return null;
        }
        for (int i = 0; i < trimmed.length(); i++) {
            if (Character.isISOControl(trimmed.charAt(i))) {
                return null;
            }
        }
        try {
            URI uri = URI.create(trimmed);
            if ("https".equalsIgnoreCase(uri.getScheme())
                    && uri.getHost() != null
                    && !uri.getHost().isBlank()
                    && uri.getUserInfo() == null) {
                return uri.toString();
            }
        } catch (IllegalArgumentException _) {
            // Reject malformed URIs by returning null
        }
        return null;
    }

    private record CachedJwks(Map<String, PublicKey> keys, Instant expiresAt, Instant fetchedAt) {
    }
}
