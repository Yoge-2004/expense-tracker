package com.example.expensetracker.domain.budget.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Request payload for creating or updating a category budget limit.
 *
 * @author Yogeshwaran
 */
@Schema(description = "Sets a spending limit for a specific category and period")
public record BudgetDto(
        Long id,

        @NotNull(message = "Category ID is required")
        @Positive(message = "Category ID must be positive")
        @Schema(description = "ID of the category for which the budget applies", example = "1",
                requiredMode = Schema.RequiredMode.REQUIRED)
        Long categoryId,

        @Schema(description = "Maximum spend allowed for this category", example = "300.00",
                requiredMode = Schema.RequiredMode.REQUIRED)
        @JsonAlias({"limit", "limitAmount"})
        BigDecimal limitAmount,

        @Size(max = 32, message = "Budget period must not exceed 32 characters")
        @Schema(description = "Budget period: MONTHLY, WEEKLY, YEARLY, CUSTOM", example = "MONTHLY")
        String period,

        @Positive(message = "Interval days must be positive")
        @Schema(description = "Custom interval in days for CUSTOM period", example = "30")
        Integer intervalDays,

        @Schema(description = "Start date for CUSTOM period", example = "2026-07-01")
        LocalDate startDate,

        @Schema(description = "End date for CUSTOM period", example = "2026-07-31")
        LocalDate endDate
) {
    public BudgetDto {
        if (period == null || period.isBlank()) {
            period = "MONTHLY";
        }
    }
}
