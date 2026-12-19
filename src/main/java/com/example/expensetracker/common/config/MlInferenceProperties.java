package com.example.expensetracker.common.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Type-safe configuration properties record for the Python ML inference service endpoint.
 */
@ConfigurationProperties(prefix = "ml.inference")
public record MlInferenceProperties(
        String url,
        String token
) {
    public static final String DEFAULT_URL = "http://127.0.0.1:8000";

    public MlInferenceProperties {
        url = (url == null || url.isBlank()) ? DEFAULT_URL : url.strip();
        token = token == null ? "" : token.strip();
    }

    /** Convenience default instance when properties are absent (e.g., unit/slice tests). */
    public static MlInferenceProperties defaults() {
        return new MlInferenceProperties(DEFAULT_URL, "");
    }
}
