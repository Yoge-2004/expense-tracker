package com.example.expensetracker.domain.goal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Request payload for creating or updating a savings goal.
 */
@Schema(description = "Request payload for creating or updating a savings goal")
public record SavingsGoalRequest(
        @Schema(description = "Descriptive title for the savings goal", example = "Emergency Fund",
                requiredMode = Schema.RequiredMode.REQUIRED)
        @NotBlank(message = "Goal name is required")
        @Size(max = 120, message = "Goal name must not exceed 120 characters")
        String name,

        @Schema(description = "Target monetary amount to save", example = "100000.00",
                requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Target amount is required")
        @Positive(message = "Target amount must be greater than zero")
        @Digits(integer = 15, fraction = 2,
                message = "Target amount must have at most 15 integer digits and 2 decimal places")
        BigDecimal targetAmount,

        @Schema(description = "Initial accumulated amount (optional, defaults to 0.00)", example = "15000.00")
        @PositiveOrZero(message = "Current amount cannot be negative")
        @Digits(integer = 15, fraction = 2,
                message = "Current amount must have at most 15 integer digits and 2 decimal places")
        BigDecimal currentAmount,

        @Schema(description = "Target deadline date for achieving this goal", example = "2026-12-31")
        LocalDate targetDate,

        @Schema(description = "Lifecycle status (IN_PROGRESS, COMPLETED, PAUSED)", example = "IN_PROGRESS")
        @Size(max = 30, message = "Status must not exceed 30 characters")
        String status,

        @Schema(description = "Whether this savings goal has recurring deposits/chits", example = "true")
        Boolean isRecurring,

        @Schema(description = "Recurring installment deposit amount", example = "5000.00")
        @Positive(message = "Recurring amount must be greater than zero")
        @Digits(integer = 15, fraction = 2,
                message = "Recurring amount must have at most 15 integer digits and 2 decimal places")
        BigDecimal recurringAmount,

        @Schema(description = "Installment frequency (DAILY, WEEKLY, BI_WEEKLY, MONTHLY, YEARLY, CUSTOM)",
                example = "MONTHLY")
        @Size(max = 30, message = "Frequency must not exceed 30 characters")
        String frequency,

        @Schema(description = "Interval in days if custom cadence", example = "30")
        @Positive(message = "Interval days must be greater than zero")
        @Max(value = 3650, message = "Interval days must not exceed 3650")
        Integer intervalDays,

        @Schema(description = "Next scheduled deposit due date", example = "2026-04-01")
        LocalDate nextDueDate,

        @Schema(description = "Optional end date for recurring contributions", example = "2027-12-31")
        LocalDate endDate
) {
    public SavingsGoalRequest {
        if (status == null || status.isBlank()) {
            status = "IN_PROGRESS";
        }
        if (isRecurring == null) {
            isRecurring = false;
        }
    }
}
