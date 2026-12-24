package com.example.expensetracker.domain.expense.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

/** Request body for POST /api/expenses/user/{userId}. */
@Schema(description = "Data required to create a new expense record")
public record ExpenseRequest(
        @Schema(description = "Monetary amount of the expense — must be a positive number",
                example = "19.99", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Amount is required")
        @Positive(message = "Amount must be positive")
        BigDecimal amount,

        @Schema(description = "Optional short description or note about the expense (max 500 characters)",
                example = "Monthly coffee subscription")
        @Size(max = 500, message = "Description must not exceed 500 characters")
        String description,

        @Schema(description = "Date the expense was incurred (ISO-8601: yyyy-MM-dd)",
                example = "2025-06-15", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Expense date is required")
        LocalDate expenseDate,

        @Schema(description = "ID of the category to associate with this expense",
                example = "1", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotNull(message = "Category ID is required")
        @Positive(message = "Category ID must be positive")
        Long categoryId,

        @Schema(description = "Whether this is a recurring subscription or commitment", example = "false")
        Boolean isRecurring
) {
    public ExpenseRequest(BigDecimal amount, String description, LocalDate expenseDate, Long categoryId) {
        this(amount, description, expenseDate, categoryId, false);
    }
}
