package com.example.expensetracker.infrastructure.security.jwt;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtParser;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

/**
 * Standard implementation of {@link JwtService} using HMAC-SHA signing with
 * single-pass claim verification and extensible {@link JwtClaimValidator} hooks.
 */
@Slf4j
@Service
public class JwtServiceImpl implements JwtService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    /** Base64 encoded secret key from application.properties. */
    @Value("${jwt.secret:}")
    private String secretKey;

    /** Token expiration duration in milliseconds. */
    @Value("#{T(org.springframework.util.StringUtils).hasText('${jwt.expiration:}') ? T(Long).parseLong('${jwt.expiration:}'.trim()) : 2592000000L}")
    private long jwtExpiration;

    @Value("${spring.profiles.active:}")
    private String activeProfiles;

    private final Clock clock;
    private final Environment environment;
    private final List<JwtClaimValidator> customValidators;

    /** Cached signing key. */
    private volatile SecretKey signingKey;

    /**
     * Parser built once for the current signing key. {@link JwtParser} is immutable and thread-safe,
     * so rebuilding it on every call (twice per authenticated request) was pure overhead.
     */
    private volatile ParserHolder parserHolder;

    private record ParserHolder(SecretKey key, JwtParser parser) {
    }

    public JwtServiceImpl() {
        this(Clock.systemUTC(), null, List.of());
    }

    @Autowired
    public JwtServiceImpl(
            @Autowired(required = false) Clock clock,
            @Autowired(required = false) Environment environment,
            @Autowired(required = false) List<JwtClaimValidator> customValidators) {
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.environment = environment;
        this.customValidators = customValidators != null ? List.copyOf(customValidators) : List.of();
    }

    /**
     * Initializes the signing key once during bean creation.
     */
    @PostConstruct
    public void init() {
        if (secretKey == null || secretKey.isBlank()) {
            if (!isDevOnlyEnvironment()) {
                throw new IllegalStateException(
                        "JWT secret key is not configured. Set the JWT_SECRET environment variable.");
            }
            byte[] ephemeralKey = new byte[32];
            SECURE_RANDOM.nextBytes(ephemeralKey);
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
        log.info("JwtService successfully initialized with HMAC-SHA signing key (algorithm: {}).",
                signingKey.getAlgorithm());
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
        Instant now = clock.instant();
        Date issuedAt = Date.from(now);
        Date expiryDate = Date.from(now.plusMillis(jwtExpiration));

        return Jwts.builder()
                .id(UUID.randomUUID().toString())
                .claims(extraClaims)
                .subject(userEmail)
                .issuedAt(issuedAt)
                .expiration(expiryDate)
                .signWith(signingKey)
                .compact();
    }

    @Override
    public boolean isTokenValid(String token, UserDetails userDetails) {
        Claims claims = extractAllClaims(token);
        String username = claims.getSubject();
        Date expiration = claims.getExpiration();
        if (username == null || expiration == null) {
            return false;
        }
        if (!username.equals(userDetails.getUsername())
                || expiration.before(Date.from(clock.instant()))
                || !userDetails.isEnabled()
                || !userDetails.isAccountNonExpired()
                || !userDetails.isAccountNonLocked()
                || !userDetails.isCredentialsNonExpired()
                || !hasMatchingUserId(claims, userDetails)
                || isRevoked(claims, userDetails)) {
            return false;
        }
        for (JwtClaimValidator validator : customValidators) {
            if (!validator.isValid(claims, userDetails)) {
                return false;
            }
        }
        return true;
    }

    private boolean isDevOnlyEnvironment() {
        if (environment != null) {
            return environment.matchesProfiles("dev & !prod");
        }
        if (activeProfiles == null || activeProfiles.isBlank()) {
            return false;
        }
        List<String> profiles = Arrays.stream(activeProfiles.split(","))
                .map(String::trim)
                .toList();
        return profiles.contains("dev") && !profiles.contains("prod");
    }

    /**
     * When the token carries a {@code uid} claim, it must match the loaded user's persistent ID
     * so deleting an account and re-registering the same email can never resurrect the old JWT.
     */
    private boolean hasMatchingUserId(Claims claims, UserDetails userDetails) {
        if (!(userDetails instanceof RevocableUserDetails details) || details.getUserId() == null) {
            return true;
        }
        Object rawUid = claims.get("uid");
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
     */
    private boolean isRevoked(Claims claims, UserDetails userDetails) {
        if (!(userDetails instanceof RevocableUserDetails details)) {
            return false;
        }
        Instant cutoff = details.getTokensValidAfter();
        if (cutoff == null) {
            return false;
        }
        Date issuedAt = claims.getIssuedAt();
        return issuedAt == null || issuedAt.toInstant().isBefore(cutoff.truncatedTo(ChronoUnit.SECONDS));
    }

    private Claims extractAllClaims(String token) {
        return parser().parseSignedClaims(token).getPayload();
    }

    /** Returns the parser for the current signing key, rebuilding it only if the key has changed. */
    private JwtParser parser() {
        SecretKey key = signingKey;
        ParserHolder holder = parserHolder;
        if (holder == null || holder.key() != key) {
            holder = new ParserHolder(key, Jwts.parser().verifyWith(key).build());
            parserHolder = holder;
        }
        return holder.parser();
    }
}
