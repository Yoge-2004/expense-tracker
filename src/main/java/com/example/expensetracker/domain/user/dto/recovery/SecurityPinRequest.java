package com.example.expensetracker.domain.user.dto.recovery;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Request payload for setting, changing or verifying a user's 6-digit Security PIN.
 *
 * @param pin             6-digit numeric Security PIN (the new PIN when changing it); also accepted as
 *                        {@code securityPin}, the name the mobile app has always sent
 * @param currentPin      the PIN being replaced; required to change an existing PIN unless
 *                        {@code currentPassword} is given
 * @param currentPassword the account password, accepted instead of {@code currentPin} when the PIN was forgotten
 */
@Schema(description = "Request payload carrying a 6-digit numeric Security PIN")
public record SecurityPinRequest(
        @Size(max = 32, message = "Security PIN must not exceed 32 characters")
        @JsonAlias("securityPin")
        @Schema(description = "6-digit numeric Security PIN (the new PIN when changing it)", example = "123456")
        String pin,

        @Size(max = 32, message = "Current Security PIN must not exceed 32 characters")
        @Schema(description = "Current PIN, required to change an existing PIN", example = "654321")
        String currentPin,

        @Size(max = 128, message = "Password must not exceed 128 characters")
        @Schema(description = "Account password, accepted instead of the current PIN when the PIN was forgotten")
        String currentPassword
) {
}
