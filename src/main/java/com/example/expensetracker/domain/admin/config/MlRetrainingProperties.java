package com.example.expensetracker.domain.admin.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration properties for the local ML retraining process and its Hugging Face destinations.
 */
@ConfigurationProperties(prefix = "ml.retraining")
public record MlRetrainingProperties(
        Integer feedbackThreshold,
        Long timeoutSeconds,
        Long terminationGraceSeconds,
        Boolean noTransformer,
        String hfToken,
        String modelRepo,
        String spaceRepo,
        String spaceUrl,
        String outputDirectory
) {
    private static final int MAX_FEEDBACK_THRESHOLD = 1_000_000;
    private static final long MAX_TIMEOUT_SECONDS = 86_400L;
    private static final long MAX_TERMINATION_GRACE_SECONDS = 60L;

    private static final String DEFAULT_MODEL_REPO = "Yoge-2004/expense-intelligence-model";
    private static final String DEFAULT_SPACE_REPO = "Yoge-2004/expense-tracker-backend";
    private static final String DEFAULT_SPACE_URL = "https://yoge-2004-expense-tracker-backend.hf.space";

    public MlRetrainingProperties {
        if (feedbackThreshold == null || feedbackThreshold < 1) {
            feedbackThreshold = 500;
        } else if (feedbackThreshold > MAX_FEEDBACK_THRESHOLD) {
            feedbackThreshold = MAX_FEEDBACK_THRESHOLD;
        }
        if (timeoutSeconds == null || timeoutSeconds < 1) {
            timeoutSeconds = 1_800L;
        } else if (timeoutSeconds > MAX_TIMEOUT_SECONDS) {
            timeoutSeconds = MAX_TIMEOUT_SECONDS;
        }
        if (terminationGraceSeconds == null || terminationGraceSeconds < 0) {
            terminationGraceSeconds = 2L;
        } else if (terminationGraceSeconds > MAX_TERMINATION_GRACE_SECONDS) {
            terminationGraceSeconds = MAX_TERMINATION_GRACE_SECONDS;
        }
        if (noTransformer == null) noTransformer = true;
        if (hfToken == null) hfToken = "";
        if (modelRepo == null || modelRepo.isBlank()) modelRepo = DEFAULT_MODEL_REPO;
        if (spaceRepo == null || spaceRepo.isBlank()) spaceRepo = DEFAULT_SPACE_REPO;
        if (spaceUrl == null || spaceUrl.isBlank()) spaceUrl = DEFAULT_SPACE_URL;
        if (outputDirectory == null || outputDirectory.isBlank()) outputDirectory = "../artifacts/automation-runs";
    }

    @Override
    public String toString() {
        return "MlRetrainingProperties["
                + "feedbackThreshold=" + feedbackThreshold
                + ", timeoutSeconds=" + timeoutSeconds
                + ", terminationGraceSeconds=" + terminationGraceSeconds
                + ", noTransformer=" + noTransformer
                + ", hfToken=" + (hfToken.isBlank() ? "" : "[REDACTED]")
                + ", modelRepo=" + modelRepo
                + ", spaceRepo=" + spaceRepo
                + ", spaceUrl=" + spaceUrl
                + ", outputDirectory=" + outputDirectory
                + "]";
    }
}
