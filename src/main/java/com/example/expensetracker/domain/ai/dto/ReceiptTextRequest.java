package com.example.expensetracker.domain.ai.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Plain receipt text submitted for structured merchant, amount, and date extraction.
 */
@Schema(description = "Receipt text payload for structured field extraction")
public record ReceiptTextRequest(
        @Size(max = 20_000, message = "Receipt text is too long")
        @Schema(description = "Plain text extracted from a receipt", maxLength = 20_000,
                example = "Metro Market\nTotal 540.00")
        String text
) {
    @Override
    public String toString() {
        return "ReceiptTextRequest[textLength=" + (text == null ? 0 : text.length()) + "]";
    }
}
