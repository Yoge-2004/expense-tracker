package com.example.expensetracker.domain.ai.service;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;

import com.example.expensetracker.common.config.MlInferenceProperties;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.dto.MlLogEntryDto;

/**
 * HTTP client communicating with the Python FastAPI ML inference service.
 */
@Slf4j
@Service
public class MlInferenceClient {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(25);
    private static final ParameterizedTypeReference<Map<String, Object>> MAP_TYPE = new ParameterizedTypeReference<>() {};

    private final RestClient client;
    private final String internalToken;
    private final HttpClient ownedHttpClient;

    @Autowired
    public MlInferenceClient(MlInferenceProperties properties) {
        this(null, Objects.requireNonNull(properties, "properties").url(), properties.token());
    }

    public MlInferenceClient(
            RestClient.Builder builder,
            String baseUrl) {
        this(builder, baseUrl, "");
    }

    public MlInferenceClient(
            RestClient.Builder builder,
            String baseUrl,
            String internalToken) {
        // Respect caller-supplied builders (such as MockRestServiceServer in tests) and only
        // install the default HTTP/1.1 + timeout factory when building a standalone client.
        if (builder != null) {
            this.ownedHttpClient = null;
        } else {
            this.ownedHttpClient = HttpClient.newBuilder()
                    .version(HttpClient.Version.HTTP_1_1)
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .connectTimeout(CONNECT_TIMEOUT)
                    .build();
        }
        RestClient.Builder effectiveBuilder = builder != null
                ? builder
                : RestClient.builder().requestFactory(requestFactoryFor(this.ownedHttpClient));
        this.internalToken = internalToken != null ? internalToken.strip() : "";
        RestClient.Builder configuredBuilder = effectiveBuilder
                .baseUrl(Objects.requireNonNull(baseUrl, "baseUrl"));
        if (!this.internalToken.isEmpty()) {
            configuredBuilder.defaultHeader("X-ML-Internal-Token", this.internalToken);
        }
        this.client = configuredBuilder.build();
    }

    private static JdkClientHttpRequestFactory requestFactoryFor(HttpClient httpClient) {
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(READ_TIMEOUT);
        return requestFactory;
    }

    /** Executes {@code shutdown} (shutdown). */
    @PreDestroy
    public void shutdown() {
        if (ownedHttpClient != null) {
            ownedHttpClient.close();
        }
    }

    /** Executes {@code classify} (classify). */
    public MlClassificationResponse classify(MlClassificationRequest request) {
        if (request == null || request.description() == null || request.description().isBlank()) {
            throw new IllegalArgumentException("Classification description is required");
        }
        try {
            Map<String, Object> payload = Map.of(
                    "description", request.description().trim(),
                    "top_n", request.effectiveTopN()
            );
            return client.post()
                    .uri("/api/v1/classify")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(MlClassificationResponse.class);
        } catch (RestClientResponseException exception) {
            log.warn("ML classify failed with status={}", exception.getStatusCode().value());
            throw new IllegalStateException(
                    "ML inference service returned HTTP " + exception.getStatusCode().value(), exception);
        } catch (ResourceAccessException exception) {
            log.warn("ML classify unreachable: {}", LoggingUtils.sanitize(exception.getMessage()));
            throw new IllegalStateException("ML inference service is currently unreachable.", exception);
        } catch (RestClientException exception) {
            log.warn("ML classify failed or timed out: {}", LoggingUtils.sanitize(exception.getMessage()));
            throw new IllegalStateException("ML inference service timed out or returned an invalid response.", exception);
        }
    }

    /** Executes {@code matchMerchant} (match merchant). */
    public Map<String, Object> matchMerchant(Map<String, Object> payload) {
        return postGeneric("/api/v1/merchants/match", payload);
    }

    /** Validates duplicates. */
    public Map<String, Object> checkDuplicates(Map<String, Object> payload) {
        return postGeneric("/api/v1/duplicates/check", payload);
    }

    /** Executes {@code scoreAnomalies} (score anomalies). */
    public Map<String, Object> scoreAnomalies(Map<String, Object> payload) {
        return postGeneric("/api/v1/anomalies/score", payload);
    }

    /** Executes {@code forecastSpending} (forecast spending). */
    public Map<String, Object> forecastSpending(Map<String, Object> payload) {
        return postGeneric("/api/v1/forecast/spending", payload);
    }

    /** Executes {@code health} (health). */
    public Map<String, Object> health() {
        try {
            Map<String, Object> body = client.get()
                    .uri("/health")
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(MAP_TYPE);
            return body != null ? body : Map.of("status", "unavailable");
        } catch (Exception e) {
            log.debug("ML inference health check failed: {}", LoggingUtils.sanitize(e.getMessage()));
            return Map.of("status", "unavailable");
        }
    }

    /** Returns the logs. */
    public List<MlLogEntryDto> getLogs(int lines, String level, String query) {
        try {
            int safeLines = Math.clamp(lines, 1, 1000);
            UriComponentsBuilder uriBuilder = UriComponentsBuilder.fromPath("/api/v1/logs")
                    .queryParam("lines", safeLines)
                    .queryParam("level", level != null && !level.isBlank() ? level.trim() : "ALL");
            if (query != null && !query.isBlank()) {
                uriBuilder.queryParam("query", query.trim());
            }
            List<MlLogEntryDto> logs = client.get()
                    .uri(uriBuilder.build().toUriString())
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(new ParameterizedTypeReference<List<MlLogEntryDto>>() {});
            return logs != null ? logs : List.of();
        } catch (Exception _) {
            return List.of();
        }
    }

    /** Executes {@code reloadModels} (reload models). */
    public Map<String, Object> reloadModels() {
        try {
            Map<String, Object> body = client.post()
                    .uri("/api/v1/reload")
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(MAP_TYPE);
            return body != null ? body : Map.of();
        } catch (RestClientResponseException exception) {
            log.warn("ML reloadModels failed with status={}", exception.getStatusCode().value());
            throw new IllegalStateException(
                    "ML inference service returned HTTP " + exception.getStatusCode().value(), exception);
        } catch (ResourceAccessException exception) {
            log.warn("ML reloadModels unreachable: {}", LoggingUtils.sanitize(exception.getMessage()));
            throw new IllegalStateException("ML inference service is currently unreachable.", exception);
        } catch (RestClientException exception) {
            log.warn("ML reloadModels failed or timed out: {}", LoggingUtils.sanitize(exception.getMessage()));
            throw new IllegalStateException("ML inference service timed out or returned an invalid response.", exception);
        }
    }

    private Map<String, Object> postGeneric(String uri, Map<String, Object> payload) {
        try {
            Map<String, Object> body = client.post()
                    .uri(uri)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload != null ? payload : Map.of())
                    .retrieve()
                    .body(MAP_TYPE);
            return body != null ? body : Map.of();
        } catch (RestClientResponseException exception) {
            log.warn("ML POST {} failed with status={}", uri, exception.getStatusCode().value());
            throw new IllegalStateException(
                    "ML inference service returned HTTP " + exception.getStatusCode().value(), exception);
        } catch (ResourceAccessException exception) {
            log.warn("ML POST {} unreachable: {}", uri, LoggingUtils.sanitize(exception.getMessage()));
            throw new IllegalStateException("ML inference service is currently unreachable.", exception);
        } catch (RestClientException exception) {
            log.warn("ML POST {} failed or timed out: {}", uri, LoggingUtils.sanitize(exception.getMessage()));
            throw new IllegalStateException("ML inference service timed out or returned an invalid response.", exception);
        }
    }
}
