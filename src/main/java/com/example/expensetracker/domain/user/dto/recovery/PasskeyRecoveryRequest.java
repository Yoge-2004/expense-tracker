package com.example.expensetracker.domain.user.dto.recovery;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request body for {@code POST /api/webauthn/recovery/finish}.
 */
@Schema(description = "Signed passkey assertion and replacement password for account recovery")
public record PasskeyRecoveryRequest(
        @NotBlank(message = "Transaction ID is required")
        @Size(max = 128, message = "Transaction ID must not exceed 128 characters")
        @Schema(description = "Transaction ID returned by /api/webauthn/recovery/options",
                requiredMode = Schema.RequiredMode.REQUIRED)
        String transactionId,

        @NotBlank(message = "Passkey assertion is required")
        @Size(max = 16384, message = "Passkey assertion payload is too large")
        @Schema(description = "JSON of the signed WebAuthn assertion from navigator.credentials.get",
                requiredMode = Schema.RequiredMode.REQUIRED)
        String credential,

        @NotBlank(message = "New password is required")
        @Size(min = 8, max = 72, message = "Password must be between 8 and 72 characters")
        @Schema(description = "New password (8-72 characters, BCrypt-encoded before storage)",
                format = "password", requiredMode = Schema.RequiredMode.REQUIRED)
        String newPassword
) {
    @Override
    public String toString() {
        return "PasskeyRecoveryRequest[transactionId=***, credential=***, newPassword=***]";
    }
}
