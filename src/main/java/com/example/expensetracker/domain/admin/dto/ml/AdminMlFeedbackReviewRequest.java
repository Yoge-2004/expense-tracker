package com.example.expensetracker.domain.admin.dto.ml;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload for approving or dismissing a user-submitted ML categorization correction.
 *
 * @param decision moderation decision (for example, {@code APPROVE} or {@code DISMISS})
 */
@Schema(description = "ML feedback moderation decision payload")
public record AdminMlFeedbackReviewRequest(
        @Schema(description = "Moderation decision", example = "APPROVE")
        @NotBlank(message = "Decision cannot be blank")
        @Size(max = 32, message = "Decision is too long")
        String decision
) {
}
