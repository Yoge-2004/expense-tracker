package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.MAX_MERCHANT_TOP_K;
import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.MAX_QUERY_LENGTH;
import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.boundedString;
import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.buildAnomalyPayload;
import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.buildDuplicatePayload;
import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.buildForecastHistory;
import static com.example.expensetracker.domain.ai.api.MlInferencePayloadBuilder.parseIntParam;

/**
 * REST controller proxying ML inference requests to the Python FastAPI service.
 * Payload validation and normalization are delegated to {@link MlInferencePayloadBuilder}.
 */
@Tag(name = "ML Inference",
        description = "ML expense classification, merchant matching, duplicate detection, anomaly scoring, and forecasts.")
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/ml")
public class MlInferenceController {

    private final MlInferenceClient client;
    private final ObjectProvider<Clock> clockProvider;

    public MlInferenceController(MlInferenceClient client, ObjectProvider<Clock> clockProvider) {
        this.client = client;
        this.clockProvider = clockProvider;
    }

    @Operation(summary = "Classify an expense description with the active ML model")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Classification result returned",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = MlClassificationResponse.class))),
        @ApiResponse(responseCode = "400", description = "Invalid classification request",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many classification requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-classify", maxRequests = 60, message = "Too many ML classification requests. Please try again in %d seconds.")
    @PostMapping("/classify")
    public ResponseEntity<MlClassificationResponse> classify(
            @Valid @RequestBody MlClassificationRequest request) {
        return noStoreOk().body(client.classify(request));
    }

    @Operation(summary = "Match merchant against canonical merchant names")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Canonical merchant matches returned"),
        @ApiResponse(responseCode = "400", description = "Invalid merchant query or top_k",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many merchant matching requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-merchant-match", maxRequests = 60, message = "Too many merchant matching requests. Please try again in %d seconds.")
    @PostMapping("/merchants/match")
    public ResponseEntity<Map<String, Object>> matchMerchant(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeReq = request != null ? request : Map.of();
        Object rawQuery = safeReq.get("query") != null ? safeReq.get("query") : safeReq.get("raw_merchant");
        String query = boundedString(rawQuery, "", MAX_QUERY_LENGTH, "query");
        int topK = Math.clamp(parseIntParam(safeReq.get("top_k"), 5, "top_k"), 1, MAX_MERCHANT_TOP_K);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("query", query);
        payload.put("top_k", topK);

        Map<String, Object> upstream = client.matchMerchant(payload);
        Map<String, Object> res = upstream != null ? new LinkedHashMap<>(upstream) : new LinkedHashMap<>();
        if (res.get("matches") instanceof List<?> list && !list.isEmpty() && list.getFirst() instanceof Map<?, ?> top) {
            res.put("canonical_merchant", top.get("merchant"));
            res.put("merchant", top.get("merchant"));
            res.put("confidence", top.get("similarity"));
        } else {
            res.put("canonical_merchant", query);
            res.put("confidence", 0.0);
        }
        return noStoreOk().body(res);
    }

    @Operation(summary = "Check duplicate candidate transactions using vector similarity")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Duplicate similarity assessment returned"),
        @ApiResponse(responseCode = "400", description = "Invalid candidates, threshold, or top_k",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many duplicate check requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-duplicates-check", maxRequests = 30, message = "Too many duplicate check requests. Please try again in %d seconds.")
    @PostMapping("/duplicates/check")
    public ResponseEntity<Map<String, Object>> checkDuplicates(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeReq = request != null ? request : Map.of();
        Map<String, Object> upstream = client.checkDuplicates(buildDuplicatePayload(safeReq));
        Map<String, Object> res = upstream != null ? new LinkedHashMap<>(upstream) : new LinkedHashMap<>();
        if (res.get("matches") instanceof List<?> list && !list.isEmpty() && list.getFirst() instanceof Map<?, ?> top) {
            double sim = top.get("similarity") instanceof Number n ? n.doubleValue() : 0.0;
            res.put("is_duplicate", sim >= 0.70);
            res.put("similarity", sim);
        } else {
            res.put("is_duplicate", false);
            res.put("similarity", 0.0);
        }
        return noStoreOk().body(res);
    }

    @Operation(summary = "Score transactions for statistical and pattern anomalies")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Anomaly scores returned"),
        @ApiResponse(responseCode = "400", description = "Invalid transaction payload or batch too large",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many anomaly scoring requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-anomalies-score", maxRequests = 30, message = "Too many anomaly scoring requests. Please try again in %d seconds.")
    @PostMapping("/anomalies/score")
    public ResponseEntity<Map<String, Object>> scoreAnomalies(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeReq = request != null ? request : Map.of();
        Map<String, Object> upstream = client.scoreAnomalies(buildAnomalyPayload(safeReq));
        Map<String, Object> res = upstream != null ? new LinkedHashMap<>(upstream) : new LinkedHashMap<>();
        if (res.get("results") instanceof List<?> list && !list.isEmpty() && list.getFirst() instanceof Map<?, ?> first) {
            res.put("is_anomaly", first.get("is_anomaly") != null ? first.get("is_anomaly") : false);
            res.put("anomaly_score", first.get("anomaly_score") != null ? first.get("anomaly_score") : 0.0);
            res.put("z_score", first.get("z_score") != null ? first.get("z_score") : 0.0);
        }
        return noStoreOk().body(res);
    }

    @Operation(summary = "Generate multi-day forward spending forecast")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Spending forecast returned"),
        @ApiResponse(responseCode = "400", description = "Invalid forecast parameters or history too large",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many spending forecast requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-forecast-spending", maxRequests = 20, message = "Too many spending forecast requests. Please try again in %d seconds.")
    @PostMapping("/forecast/spending")
    public ResponseEntity<Map<String, Object>> forecastSpending(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeRequest = request != null ? request : Map.of();
        int horizon = Math.clamp(parseIntParam(safeRequest.get("horizon_days"), 7, "horizon_days"), 1, 30);
        LocalDate today = LocalDate.now(clockProvider.getIfAvailable(Clock::systemUTC));

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("horizon_days", horizon);
        payload.put("history", buildForecastHistory(safeRequest, today));

        Map<String, Object> upstream = client.forecastSpending(payload);
        return noStoreOk().body(upstream != null ? new LinkedHashMap<>(upstream) : new LinkedHashMap<>());
    }

    /** Handles HTTP GET {@code /health} to inspect ML engine health. */
    @Operation(summary = "Get ML engine health and loaded model revisions")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "ML engine status returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "503", description = "ML engine unavailable",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        Map<String, Object> status = client.health();
        return noStoreOk().body(status != null ? status : Map.of("status", "UNKNOWN"));
    }

    private static ResponseEntity.BodyBuilder noStoreOk() {
        return HttpResponseSupport.noStoreOk();
    }
}
