package com.example.expensetracker.domain.expense.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Validated request payload for creating a personal expense category. */
@Schema(description = "Request payload for creating a personal expense category")
public record CategoryRequest(
        @Schema(description = "Unique category name for the user (max 100 characters)",
                example = "Groceries", requiredMode = Schema.RequiredMode.REQUIRED)
        @NotBlank(message = "Category name is required")
        @Size(max = 100, message = "Category name must not exceed 100 characters")
        String name
) {}
