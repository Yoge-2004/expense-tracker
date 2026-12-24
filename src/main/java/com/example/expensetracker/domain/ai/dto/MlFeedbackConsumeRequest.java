package com.example.expensetracker.domain.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Request payload listing ML feedback record IDs consumed by a retraining run.
 *
 * @param feedbackIds bounded non-empty list of consumed feedback identifiers
 */
public record MlFeedbackConsumeRequest(
        @NotEmpty
        @Size(max = 1000, message = "At most 1000 feedback IDs may be consumed per request")
        List<@NotBlank @Size(max = 128) String> feedbackIds
) {}
