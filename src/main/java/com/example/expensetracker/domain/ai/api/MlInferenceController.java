package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.infrastructure.security.RateLimited;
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
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * REST controller proxying ML inference requests to the Python FastAPI service.
 *
 * <p>Rate-limits all inference proxy endpoints, enforces strict allowlists and size bounds on
 * upstream payloads, uses an injectable UTC {@link Clock} for forecast date padding, and emits
 * {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Tag(name = "ML Inference",
        description = "ML expense classification, merchant matching, duplicate detection, anomaly scoring, and forecasts.")
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/ml")
public class MlInferenceController {


    private static final int MAX_QUERY_LENGTH = 500;
    private static final int MAX_CATEGORY_LENGTH = 120;
    private static final int MAX_MERCHANT_TOP_K = 20;
    private static final int MAX_DUPLICATE_TOP_K = 50;
    private static final int MAX_DUPLICATE_CANDIDATES = 200;
    private static final int MAX_ANOMALY_TRANSACTIONS = 500;
    private static final int MIN_FORECAST_HISTORY_DAYS = 28;
    private static final int MAX_FORECAST_HISTORY_DAYS = 730;
    private static final Set<String> ALLOWED_ANOMALY_TX_KEYS =
            Set.of("id", "amount", "category", "description", "date", "merchant");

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
    @RateLimited(key = "ml-classify", maxRequests = 60, windowSeconds = 60,
            message = "Too many ML classification requests. Please try again in %d seconds.")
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
    @RateLimited(key = "ml-merchant-match", maxRequests = 60, windowSeconds = 60,
            message = "Too many merchant matching requests. Please try again in %d seconds.")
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
    @RateLimited(key = "ml-duplicates-check", maxRequests = 30, windowSeconds = 60,
            message = "Too many duplicate check requests. Please try again in %d seconds.")
    @PostMapping("/duplicates/check")
    public ResponseEntity<Map<String, Object>> checkDuplicates(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeReq = request != null ? request : Map.of();
        Map<String, Object> payload = buildDuplicatePayload(safeReq);

        Map<String, Object> upstream = client.checkDuplicates(payload);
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
    @RateLimited(key = "ml-anomalies-score", maxRequests = 30, windowSeconds = 60,
            message = "Too many anomaly scoring requests. Please try again in %d seconds.")
    @PostMapping("/anomalies/score")
    public ResponseEntity<Map<String, Object>> scoreAnomalies(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeReq = request != null ? request : Map.of();
        Map<String, Object> payload = buildAnomalyPayload(safeReq);

        Map<String, Object> upstream = client.scoreAnomalies(payload);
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
    @RateLimited(key = "ml-forecast-spending", maxRequests = 20, windowSeconds = 60,
            message = "Too many spending forecast requests. Please try again in %d seconds.")
    @PostMapping("/forecast/spending")
    public ResponseEntity<Map<String, Object>> forecastSpending(@RequestBody(required = false) Map<String, Object> request) {
        Map<String, Object> safeRequest = request != null ? request : Map.of();
        int horizon = Math.clamp(parseIntParam(safeRequest.get("horizon_days"), 7, "horizon_days"), 1, 30);
        LocalDate today = LocalDate.now(clockProvider.getIfAvailable(Clock::systemUTC));

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("horizon_days", horizon);
        payload.put("history", buildForecastHistory(safeRequest, today));

        Map<String, Object> upstream = client.forecastSpending(payload);
        Map<String, Object> res = upstream != null ? new LinkedHashMap<>(upstream) : new LinkedHashMap<>();
        return noStoreOk().body(res);
    }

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

    private static Map<String, Object> buildDuplicatePayload(Map<String, Object> safeReq) {
        Map<String, Object> payload = new LinkedHashMap<>();
        if (safeReq.containsKey("candidate_a") && safeReq.containsKey("candidate_b")) {
            Map<?, ?> a = safeReq.get("candidate_a") instanceof Map<?, ?> m ? m : Map.of();
            Map<?, ?> b = safeReq.get("candidate_b") instanceof Map<?, ?> m ? m : Map.of();
            String queryA = boundedString(a.get("description"), "", MAX_QUERY_LENGTH, "candidate_a.description");
            String descB = boundedString(b.get("description"), "", MAX_QUERY_LENGTH, "candidate_b.description");
            payload.put("query", queryA);
            payload.put("candidates", List.of(descB));
            payload.put("threshold", 0.70);
            payload.put("top_k", 5);
            return payload;
        }

        payload.put("query", boundedString(safeReq.get("query"), "", MAX_QUERY_LENGTH, "query"));
        List<String> candidates = new ArrayList<>();
        if (safeReq.get("candidates") instanceof List<?> rawList) {
            if (rawList.size() > MAX_DUPLICATE_CANDIDATES) {
                throw new IllegalArgumentException(
                        "candidates must not exceed " + MAX_DUPLICATE_CANDIDATES + " items");
            }
            for (int i = 0; i < rawList.size(); i++) {
                candidates.add(boundedString(rawList.get(i), "", MAX_QUERY_LENGTH, "candidates[" + i + "]"));
            }
        }
        payload.put("candidates", candidates);

        double threshold = parseDoubleParam(safeReq.get("threshold"), 0.70, "threshold");
        if (threshold < 0.0 || threshold > 1.0) {
            throw new IllegalArgumentException("threshold must be between 0.0 and 1.0");
        }
        payload.put("threshold", threshold);

        int topK = Math.clamp(parseIntParam(safeReq.get("top_k"), 5, "top_k"), 1, MAX_DUPLICATE_TOP_K);
        payload.put("top_k", topK);
        return payload;
    }

    private static Map<String, Object> buildAnomalyPayload(Map<String, Object> safeReq) {
        Map<String, Object> payload = new LinkedHashMap<>();
        if (!safeReq.containsKey("transactions")) {
            double amt = parseDoubleParam(safeReq.get("amount"), 0.0, "amount");
            String cat = boundedString(safeReq.get("category"), "General", MAX_CATEGORY_LENGTH, "category");
            payload.put("transactions", List.of(Map.of("amount", amt, "category", cat)));
            return payload;
        }

        if (!(safeReq.get("transactions") instanceof List<?> rawList)) {
            throw new IllegalArgumentException("transactions must be a list");
        }
        if (rawList.size() > MAX_ANOMALY_TRANSACTIONS) {
            throw new IllegalArgumentException(
                    "transactions must not exceed " + MAX_ANOMALY_TRANSACTIONS + " items");
        }

        List<Map<String, Object>> sanitized = new ArrayList<>(rawList.size());
        for (Object item : rawList) {
            if (item instanceof Map<?, ?> m) {
                Map<String, Object> tx = new LinkedHashMap<>();
                for (String key : ALLOWED_ANOMALY_TX_KEYS) {
                    if (m.containsKey(key) && m.get(key) != null) {
                        tx.put(key, m.get(key));
                    }
                }
                sanitized.add(tx);
            }
        }
        payload.put("transactions", sanitized);
        return payload;
    }

    private static List<Map<String, Object>> buildForecastHistory(Map<String, Object> safeRequest, LocalDate today) {
        if (safeRequest.get("history") instanceof List<?> list && !list.isEmpty()) {
            if (list.size() > MAX_FORECAST_HISTORY_DAYS) {
                throw new IllegalArgumentException(
                        "history must not exceed " + MAX_FORECAST_HISTORY_DAYS + " entries");
            }
            List<Map<String, Object>> history = new ArrayList<>(list.size());
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) {
                    Map<String, Object> entry = new LinkedHashMap<>();
                    if (m.containsKey("date")) {
                        entry.put("date", m.get("date"));
                    }
                    if (m.containsKey("amount")) {
                        entry.put("amount", parseDoubleParam(m.get("amount"), 0.0, "history.amount"));
                    }
                    history.add(entry);
                }
            }
            if (!history.isEmpty() && history.size() < MIN_FORECAST_HISTORY_DAYS) {
                LocalDate earliest;
                try {
                    String firstDateStr = String.valueOf(history.getFirst().get("date"));
                    earliest = LocalDate.parse(firstDateStr.split("T")[0]);
                } catch (Exception _) {
                    earliest = today.minusDays(history.size());
                }
                int needed = MIN_FORECAST_HISTORY_DAYS - history.size();
                List<Map<String, Object>> padding = new ArrayList<>(MIN_FORECAST_HISTORY_DAYS);
                for (int i = needed; i >= 1; i--) {
                    padding.add(Map.of("date", earliest.minusDays(i).toString(), "amount", 0.0));
                }
                padding.addAll(history);
                return padding;
            }
            return history;
        }

        if (safeRequest.get("daily_amounts") instanceof List<?> list && !list.isEmpty()) {
            if (list.size() > MAX_FORECAST_HISTORY_DAYS) {
                throw new IllegalArgumentException(
                        "daily_amounts must not exceed " + MAX_FORECAST_HISTORY_DAYS + " entries");
            }
            int totalDays = Math.max(list.size(), MIN_FORECAST_HISTORY_DAYS);
            int padDays = totalDays - list.size();
            LocalDate start = today.minusDays(totalDays);
            List<Map<String, Object>> history = new ArrayList<>(totalDays);
            for (int i = 0; i < padDays; i++) {
                history.add(Map.of("date", start.plusDays(i).toString(), "amount", 0.0));
            }
            for (int i = 0; i < list.size(); i++) {
                double amt = parseDoubleParam(list.get(i), 0.0, "daily_amounts[" + i + "]");
                history.add(Map.of("date", start.plusDays((long) padDays + i).toString(), "amount", amt));
            }
            return history;
        }

        double base = parseDoubleParam(safeRequest.get("historical_base"), 45000.0, "historical_base");
        double avgDaily = base / 30.0;
        List<Map<String, Object>> simulated = new ArrayList<>(30);
        LocalDate start = today.minusDays(30);
        for (int i = 0; i < 30; i++) {
            double variance = Math.sin(i * 0.5) * (avgDaily * 0.2);
            simulated.add(Map.of("date", start.plusDays(i).toString(), "amount", Math.max(10.0, avgDaily + variance)));
        }
        return simulated;
    }

    private static ResponseEntity.BodyBuilder noStoreOk() {
        return HttpResponseSupport.noStoreOk();
    }

    private static String boundedString(Object raw, String defaultValue, int maxLen, String fieldName) {
        if (raw == null) {
            return defaultValue;
        }
        String value = String.valueOf(raw);
        if (value.length() > maxLen) {
            throw new IllegalArgumentException(fieldName + " must not exceed " + maxLen + " characters");
        }
        return value;
    }

    private static int parseIntParam(Object raw, int defaultValue, String fieldName) {
        if (raw == null) {
            return defaultValue;
        }
        if (raw instanceof Number n) {
            return n.intValue();
        }
        if (raw instanceof String s && !s.isBlank()) {
            try {
                return Integer.parseInt(s.trim());
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException(fieldName + " must be a valid integer", e);
            }
        }
        throw new IllegalArgumentException(fieldName + " must be a valid integer");
    }

    private static double parseDoubleParam(Object raw, double defaultValue, String fieldName) {
        if (raw == null) {
            return defaultValue;
        }
        if (raw instanceof Number n) {
            double val = n.doubleValue();
            if (!Double.isFinite(val)) {
                throw new IllegalArgumentException(fieldName + " must be finite");
            }
            return val;
        }
        if (raw instanceof String s && !s.isBlank()) {
            try {
                double parsed = Double.parseDouble(s.trim());
                if (!Double.isFinite(parsed)) {
                    throw new IllegalArgumentException(fieldName + " must be finite");
                }
                return parsed;
            } catch (NumberFormatException e) {
                throw new IllegalArgumentException(fieldName + " must be a valid number", e);
            }
        }
        throw new IllegalArgumentException(fieldName + " must be a valid number");
    }
}
