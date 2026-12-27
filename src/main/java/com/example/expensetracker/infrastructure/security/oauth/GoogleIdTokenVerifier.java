package com.example.expensetracker.infrastructure.security.oauth;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Header;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.JwsHeader;
import io.jsonwebtoken.Jwts;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.security.Key;
import java.security.PublicKey;
import java.time.Clock;
import java.util.Date;
import java.util.Locale;
import java.util.Set;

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
    private static final int MAX_DISPLAY_NAME_LENGTH = 120;
    private static final int MAX_PICTURE_URL_LENGTH = 2048;

    private final GoogleOAuthProperties properties;
    private final Clock clock;
    private final GoogleJwksCache jwksCache;

    @Autowired
    public GoogleIdTokenVerifier(GoogleOAuthProperties properties) {
        this(properties, null, Clock.systemUTC());
    }

    GoogleIdTokenVerifier(GoogleOAuthProperties properties, HttpClient httpClient, Clock clock) {
        this.properties = properties != null ? properties : GoogleOAuthProperties.defaults();
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.jwksCache = new GoogleJwksCache(this.properties, httpClient, this.clock);
    }

    /** Verified Google identity returned by {@link #verify(String)}. */
    public record VerifiedIdentity(String subject, String email, String name, String picture) {

        public VerifiedIdentity(String email, String name) {
            this(null, email, name, null);
        }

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

    /** Cryptographically verifies a Google OIDC ID token and extracts its verified identity. */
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
        jwksCache.close();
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

        PublicKey key = jwksCache.lookupPublicKey(keyId);
        if (key == null) {
            throw new BadCredentialsException("Google sign-in failed: signing key not recognized.");
        }
        return key;
    }

    private static void validateIssuer(Claims claims) {
        String iss = claims.getIssuer();
        if (iss == null || !VALID_ISSUERS.contains(iss)) {
            throw new BadCredentialsException("Google sign-in failed: invalid token issuer.");
        }
    }

    private static void validateAudience(Claims claims, Set<String> allowedClientIds) {
        Set<String> audience = claims.getAudience();
        if (audience == null || audience.isEmpty() || audience.stream().noneMatch(allowedClientIds::contains)) {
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
}
