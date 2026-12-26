package com.example.expensetracker.domain.user.dto.auth;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Optional request payload for initiating a targeted WebAuthn passkey login ceremony.
 *
 * @param identifier optional username or email identifying the account
 * @param email      legacy alias for {@code identifier}
 */
@Schema(description = "Optional account identifier payload for initiating targeted passkey sign-in")
public record WebAuthnLoginOptionsRequest(
        @Size(max = 254, message = "Identifier is too long")
        String identifier,
        @Size(max = 254, message = "Email is too long")
        String email
) {
    /**
     * Resolves the trimmed account identifier, preferring {@link #identifier()} and falling back to {@link #email()}.
     *
     * @return trimmed non-blank identifier, or {@code null} for discoverable (usernameless) passkey login
     */
    public String resolvedIdentifier() {
        String candidate = (identifier != null && !identifier.isBlank()) ? identifier : email;
        return (candidate != null && !candidate.isBlank()) ? candidate.trim() : null;
    }
}
