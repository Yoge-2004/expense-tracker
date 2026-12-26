package com.example.expensetracker.infrastructure.security.oauth;

/**
 * Strategy contract for verifying third-party OAuth 2.0 / OIDC ID tokens.
 *
 * <p>Implementations register as Spring beans (for example, {@link GoogleIdTokenVerifier}
 * for {@code "google"}), allowing additional identity providers such as Apple, GitHub,
 * or Microsoft Entra ID to plug in without modifying authentication controllers.</p>
 */
public interface OAuthIdTokenVerifier {

    /**
     * Returns the stable lowercase provider identifier (e.g. {@code "google"}).
     *
     * @return provider identifier
     */
    String providerId();

    /**
     * Cryptographically verifies the supplied OIDC ID token and returns the verified identity.
     *
     * @param idToken raw serialized ID token (JWT)
     * @return verified identity claims
     * @throws org.springframework.security.authentication.BadCredentialsException if the token is invalid
     */
    VerifiedOAuthIdentity verifyIdToken(String idToken);

    /**
     * Provider-agnostic verified OIDC identity claims.
     *
     * @param subject immutable provider-scoped subject identifier ({@code sub})
     * @param email   normalized verified email address
     * @param name    display name (or email local-part fallback)
     * @param picture validated HTTPS profile picture URI, or {@code null}
     */
    record VerifiedOAuthIdentity(String subject, String email, String name, String picture) {
    }
}
