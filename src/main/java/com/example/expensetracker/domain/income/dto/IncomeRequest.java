package com.example.expensetracker.domain.income.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Validated request payload for creating or updating an income transaction.
 */
@Schema(description = "Request payload for creating or updating an income entry")
public record IncomeRequest(
        @Schema(description = "Positive monetary amount received", example = "75000.00",
                requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Amount is required")
        @Positive(message = "Amount must be greater than zero")
        BigDecimal amount,

        @Schema(description = "Origin or source of the income", example = "Tech Corp Salary",
                requiredMode = Schema.RequiredMode.REQUIRED)
        @NotBlank(message = "Source is required")
        @Size(max = 150, message = "Source must not exceed 150 characters")
        String source,

        @Schema(description = "Optional notes or context", example = "Monthly remuneration")
        @Size(max = 500, message = "Description must not exceed 500 characters")
        String description,

        @Schema(description = "Calendar date credited (yyyy-MM-dd)", example = "2026-08-01",
                requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Income date is required")
        LocalDate incomeDate,

        @Schema(description = "Whether this income recurs periodically", example = "true")
        Boolean isRecurring,

        @Schema(description = "Recurrence cadence (DAILY, WEEKLY, MONTHLY, YEARLY, CUSTOM)", example = "MONTHLY")
        @Size(max = 32, message = "Frequency must not exceed 32 characters")
        String frequency,

        @Schema(description = "Interval in days for CUSTOM cadence", example = "14")
        @Positive(message = "Interval days must be positive")
        Integer intervalDays,

        @Schema(description = "Income kind: SALARY, OTHER, REIMBURSEMENT, or CUSTODY", example = "SALARY")
        @Size(max = 32, message = "Kind must not exceed 32 characters")
        String kind,

        @Schema(description = "Target accounting month as YYYY-MM when different from credit date", example = "2026-11")
        @Size(max = 16, message = "Counts-toward month must not exceed 16 characters")
        String countsTowardMonth,

        @Schema(description = "Offset expense category ID for REIMBURSEMENT entries (0 clears link)", example = "3")
        @PositiveOrZero(message = "Reimbursed category ID must be zero or positive")
        Long reimbursedCategoryId
) {
    public IncomeRequest {
        if (isRecurring == null) {
            isRecurring = false;
        }
    }

    public IncomeRequest(BigDecimal amount, String source, String description,
                         LocalDate incomeDate, Boolean isRecurring) {
        this(amount, source, description, incomeDate, isRecurring, null, null);
    }

    public IncomeRequest(BigDecimal amount, String source, String description,
                         LocalDate incomeDate, Boolean isRecurring, String frequency, Integer intervalDays) {
        this(amount, source, description, incomeDate, isRecurring, frequency, intervalDays, null, null, null);
    }
}
