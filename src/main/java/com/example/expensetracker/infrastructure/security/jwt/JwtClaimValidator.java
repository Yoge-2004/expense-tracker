package com.example.expensetracker.infrastructure.security.jwt;

import io.jsonwebtoken.Claims;
import org.springframework.security.core.userdetails.UserDetails;

/**
 * Extension point for validating parsed JWT {@link Claims} against loaded {@link UserDetails},
 * allowing new claim rules (issuer, audience, device binding, scopes) to be registered as
 * Spring beans without modifying {@link JwtServiceImpl} (OCP).
 */
@FunctionalInterface
public interface JwtClaimValidator {

    /**
     * Evaluates a single validation rule against already-parsed JWT claims.
     *
     * @param claims      verified JWT claims payload
     * @param userDetails authenticated principal details
     * @return {@code true} if the claim check passes
     */
    boolean isValid(Claims claims, UserDetails userDetails);
}
