package com.example.expensetracker.domain.user.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Request payload for setting or verifying a user's 6-digit Security PIN.
 *
 * @param pin 6-digit numeric Security PIN
 */
@Schema(description = "Request payload carrying a 6-digit numeric Security PIN")
public record SecurityPinRequest(
        @Size(max = 32, message = "Security PIN must not exceed 32 characters")
        @Schema(description = "6-digit numeric Security PIN", example = "123456")
        String pin
) {
}
