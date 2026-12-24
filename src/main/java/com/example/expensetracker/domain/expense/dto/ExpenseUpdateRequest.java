package com.example.expensetracker.domain.expense.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Request payload for partial updates on {@code PUT /api/expenses/{expenseId}/user/{userId}}.
 *
 * <p>All fields are optional; non-null fields are validated and applied to the existing expense.</p>
 *
 * @param amount      optional updated positive monetary amount
 * @param description optional updated note (max 500 characters)
 * @param expenseDate optional updated ISO-8601 expense date
 * @param categoryId  optional updated positive category ID
 * @param isRecurring optional flag indicating whether this expense is recurring
 */
@Schema(description = "Partial update payload for an existing expense record")
public record ExpenseUpdateRequest(
        @Schema(description = "Updated positive monetary amount", example = "225.00")
        @Positive(message = "Amount must be positive")
        BigDecimal amount,

        @Schema(description = "Updated short description or note (max 500 characters)", example = "Lunch + dessert")
        @Size(max = 500, message = "Description must not exceed 500 characters")
        String description,

        @Schema(description = "Updated expense date (ISO-8601: yyyy-MM-dd)", example = "2025-06-15")
        LocalDate expenseDate,

        @Schema(description = "Updated category ID (global or owned personal category)", example = "1")
        @Positive(message = "Category ID must be positive")
        Long categoryId,

        @Schema(description = "Whether this expense is a recurring commitment", example = "false")
        Boolean isRecurring
) {
}
