package com.example.expensetracker.domain.user.dto.profile;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Request payload for updating a user's preferred ISO 4217 display currency.
 *
 * @param currency 3-letter ISO 4217 currency code (for example, {@code USD}, {@code EUR}, {@code INR})
 */
@Schema(description = "Request payload carrying an ISO 4217 currency code")
public record UpdateCurrencyRequest(
        @Size(max = 16, message = "Currency code must not exceed 16 characters")
        @Schema(description = "3-letter ISO 4217 currency code", example = "USD")
        String currency
) {
}
