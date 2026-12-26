package com.example.expensetracker.infrastructure.config.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

/**
 * Unit tests for {@link CorsConfig} and {@link CorsProperties}.
 */
class CorsConfigTest {

    @Test
    @DisplayName("Dev profile includes localhost origins and configured origins without forcing hardcoded Netlify origin")
    void devProfileIncludesLocalhostAndConfiguredOrigins() {
        MockEnvironment devEnv = new MockEnvironment();
        devEnv.setActiveProfiles("dev");
        CorsConfig config = new CorsConfig(
                new CorsProperties(List.of("https://custom.example.com", "http://127.0.0.1:4173")),
                devEnv);

        CorsConfiguration cors = extractCors(config.corsConfigurationSource());

        assertThat(cors.getAllowedOrigins())
                .contains("https://custom.example.com", "http://127.0.0.1:4173", "http://localhost:5173")
                .doesNotContain(CorsConfig.DEFAULT_PRODUCTION_WEB_ORIGIN);
    }

    @Test
    @DisplayName("Prod profile excludes localhost, rejects plaintext http://, wildcards, and malformed origins")
    void prodProfileEnforcesHttpsAndFiltersInvalidOrigins() {
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");
        CorsConfig config = new CorsConfig(
                new CorsProperties(List.of(
                        "https://*.evil.com",
                        "null",
                        "ftp://bad.example.com",
                        "http://insecure.example.com",
                        "https://",
                        "https://app.example.com/path",
                        "https://app.example.com?q=1",
                        "https://app.example.com#frag",
                        "https://user:pass@app.example.com",
                        "https://app.example.com/",
                        " https://APP.Example.COM:8443 "
                )),
                prodEnv);

        CorsConfiguration cors = extractCors(config.corsConfigurationSource());

        assertThat(cors.getAllowedOrigins())
                .containsExactly("https://app.example.com:8443")
                .noneMatch(origin -> origin.contains("localhost")
                        || origin.contains("127.0.0.1")
                        || origin.contains("*")
                        || origin.startsWith("http://"));
        assertThat(cors.getAllowCredentials()).isTrue();
    }

    @Test
    @DisplayName("Empty configured origins fall back to default production web origin")
    void emptyConfiguredOriginsFallBackToDefault() {
        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");
        CorsConfig config = new CorsConfig(new CorsProperties(List.of()), prodEnv);

        CorsConfiguration cors = extractCors(config.corsConfigurationSource());

        assertThat(cors.getAllowedOrigins()).containsExactly(CorsConfig.DEFAULT_PRODUCTION_WEB_ORIGIN);
    }

    @Test
    @DisplayName("Comma-separated origins and null elements in CorsProperties are safely normalized and immutable")
    void commaSeparatedAndNullElementsHandledSafely() {
        CorsProperties props = new CorsProperties(Arrays.asList(
                null,
                "https://first.example.com, https://second.example.com",
                "  "));
        assertThatThrownBy(() -> props.allowedOrigins().add("https://mutated.example.com"))
                .isInstanceOf(UnsupportedOperationException.class);

        MockEnvironment prodEnv = new MockEnvironment();
        prodEnv.setActiveProfiles("prod");
        CorsConfig config = new CorsConfig(props, prodEnv);

        CorsConfiguration cors = extractCors(config.corsConfigurationSource());
        assertThat(cors.getAllowedOrigins())
                .containsExactly("https://first.example.com", "https://second.example.com");
    }

    @Test
    @DisplayName("Exposed headers include rate-limit backoff headers for cross-origin clients")
    void exposedHeadersIncludeRateLimitMetadata() {
        CorsConfig config = new CorsConfig(new CorsProperties(List.of("https://app.example.com")));
        CorsConfiguration cors = extractCors(config.corsConfigurationSource());

        assertThat(cors.getExposedHeaders())
                .contains("Authorization", "Content-Disposition", "Retry-After",
                        "X-RateLimit-Limit", "X-RateLimit-Remaining");
        assertThat(cors.getMaxAge()).isEqualTo(3600L);
    }

    private static CorsConfiguration extractCors(CorsConfigurationSource source) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/users/1");
        CorsConfiguration cors = source.getCorsConfiguration(request);
        assertThat(cors).isNotNull();
        return cors;
    }
}
