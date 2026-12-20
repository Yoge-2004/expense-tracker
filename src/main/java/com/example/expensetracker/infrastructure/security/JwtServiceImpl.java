package com.example.expensetracker.infrastructure.security;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;
import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Date;
import java.util.Map;
import java.util.function.Function;



/**
 * Standard implementation of {@link JwtService} using HMAC-SHA256.
 */
@Slf4j
@Service
public class JwtServiceImpl implements JwtService {

    /**
     * Base64 encoded secret key from application.properties.
     */
    @Value("${jwt.secret:}")
    private String secretKey;

    /**
     * Token expiration duration in milliseconds.
     */
    @Value("#{T(org.springframework.util.StringUtils).hasText('${jwt.expiration:}') ? T(Long).parseLong('${jwt.expiration:}'.trim()) : 2592000000L}")
    private long jwtExpiration;

    @Value("${spring.profiles.active:}")
    private String activeProfiles;

    /**
     * Cached signing key.
     */
    private SecretKey signingKey;

    /**
     * Initializes the signing key once during bean creation.
     */
    @PostConstruct
    public void init() {
        if (secretKey == null || secretKey.isBlank()) {
            boolean development = activeProfiles != null && Arrays.stream(activeProfiles.split(","))
                    .map(String::trim)
                    .anyMatch("dev"::equals);
            if (!development) {
                throw new IllegalStateException(
                        "JWT secret key is not configured. Set the JWT_SECRET environment variable.");
            }
            byte[] ephemeralKey = new byte[32];
            new SecureRandom().nextBytes(ephemeralKey);
            signingKey = Keys.hmacShaKeyFor(ephemeralKey);
            log.warn("JWT_SECRET is unset in the dev profile; using an ephemeral key. Sessions will expire on restart.");
            return;
        }

        byte[] keyBytes;
        try {
            keyBytes = Decoders.BASE64.decode(secretKey.trim());
        } catch (Exception _) {
            keyBytes = secretKey.trim().getBytes(StandardCharsets.UTF_8);
        }

        if (keyBytes.length < 32) {
            throw new IllegalStateException(
                    "JWT secret key must be at least 256 bits (32 bytes) for HS256 algorithm. "
                            + "Current length: " + keyBytes.length + " bytes."
            );
        }

        signingKey = Keys.hmacShaKeyFor(keyBytes);
        log.info("JwtService successfully initialized with HMAC-SHA signing key (algorithm: HS256).");
    }

    @Override
    public String extractUsername(String token) {
        return extractClaim(token, Claims::getSubject);
    }

    @Override
    public Date extractExpiration(String token) {
        return extractClaim(token, Claims::getExpiration);
    }

    @Override
    public <T> T extractClaim(String token, Function<Claims, T> claimsResolver) {
        Claims claims = extractAllClaims(token);
        return claimsResolver.apply(claims);
    }

    @Override
    public String generateToken(String userEmail) {
        return generateToken(Map.of(), userEmail);
    }

    @Override
    public String generateToken(Map<String, Object> extraClaims, String userEmail) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + jwtExpiration);

        return Jwts.builder()
                .claims(extraClaims)
                .subject(userEmail)
                .issuedAt(now)
                .expiration(expiryDate)
                .signWith(signingKey)
                .compact();
    }

    @Override
    public boolean isTokenValid(String token, UserDetails userDetails) {
        final String username = extractUsername(token);
        return username.equals(userDetails.getUsername())
                && !isTokenExpired(token)
                && userDetails.isEnabled()
                && userDetails.isAccountNonExpired()
                && userDetails.isAccountNonLocked()
                && userDetails.isCredentialsNonExpired()
                && hasMatchingUserId(token, userDetails)
                && !isRevoked(token, userDetails);
    }

    /**
     * When the token carries a {@code uid} claim, it must match the loaded user's persistent ID
     * so deleting an account and re-registering the same email can never resurrect the old JWT.
     */
    private boolean hasMatchingUserId(String token, UserDetails userDetails) {
        if (!(userDetails instanceof RevocableUserDetails details) || details.getUserId() == null) {
            return true;
        }
        Object rawUid = extractClaim(token, claims -> claims.get("uid"));
        if (rawUid == null) {
            return true;
        }
        if (rawUid instanceof Number n) {
            return n.longValue() == details.getUserId();
        }
        try {
            return Long.parseLong(String.valueOf(rawUid)) == details.getUserId();
        } catch (NumberFormatException _) {
            return false;
        }
    }

    /**
     * Whether the token predates the user's session cut-off ({@code tokensValidAfter}).
     *
     * <p>Token issue times have one-second precision, so the cut-off is compared at second
     * precision too: a token issued in the same second as the revocation is still accepted,
     * which keeps a login made right after a password reset working.</p>
     */
    private boolean isRevoked(String token, UserDetails userDetails) {
        if (!(userDetails instanceof RevocableUserDetails details)) {
            return false;
        }
        Instant cutoff = details.getTokensValidAfter();
        if (cutoff == null) {
            return false;
        }
        Date issuedAt = extractClaim(token, Claims::getIssuedAt);
        return issuedAt == null || issuedAt.toInstant().isBefore(cutoff.truncatedTo(ChronoUnit.SECONDS));
    }

    private boolean isTokenExpired(String token) {
        return extractExpiration(token).before(new Date());
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parser()
                .verifyWith(signingKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
