package com.example.expensetracker.domain.admin.dto.user;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

/**
 * Request payload carrying an operator's step-up Security PIN for high-privilege admin actions.
 *
 * @param stepUpPin operator's 6-digit Security PIN
 */
@Schema(description = "Step-up Security PIN confirmation for high-privilege administrative actions")
public record AdminStepUpPinRequest(
        @Schema(description = "Operator's 6-digit Security PIN", example = "123456")
        @Size(max = 32, message = "Step-up PIN is too long")
        String stepUpPin
) {
}
