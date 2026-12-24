package com.example.expensetracker.domain.goal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;

/**
 * Request payload for recording a deposit contribution toward a savings goal.
 */
@Schema(description = "Request payload for recording a deposit toward a savings goal")
public record SavingsDepositRequest(
        @Schema(description = "Contribution deposit amount to add to the goal balance",
                example = "5000.00", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Deposit amount is required")
        @Positive(message = "Deposit amount must be greater than zero")
        @Digits(integer = 15, fraction = 2,
                message = "Deposit amount must have at most 15 integer digits and 2 decimal places")
        BigDecimal amount
) {}
