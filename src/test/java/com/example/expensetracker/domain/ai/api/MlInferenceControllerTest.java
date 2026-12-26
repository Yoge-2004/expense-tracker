package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.lang.reflect.Method;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = MlInferenceController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class MlInferenceControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired private MockMvc mockMvc;
    private final ObjectMapper objectMapper = JsonMapper.builder().findAndAddModules().build();

    @MockitoBean private MlInferenceClient client;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;

    @Test
    @DisplayName("POST /api/ml/classify: valid payload delegates to client with no-store headers")
    void classify_validPayload_returnsOk() throws Exception {
        MlClassificationRequest request = new MlClassificationRequest("Starbucks Latte", 3);
        MlClassificationResponse response = new MlClassificationResponse(
                "food_dining", 0.95, List.of(), "category-tfidf@2.0.0", "tfidf");

        when(client.classify(any(MlClassificationRequest.class))).thenReturn(response);

        mockMvc.perform(post("/api/ml/classify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.category").value("food_dining"))
                .andExpect(jsonPath("$.confidence").value(0.95))
                .andExpect(jsonPath("$.modelRevision").value("category-tfidf@2.0.0"))
                .andExpect(jsonPath("$.modelType").value("tfidf"));

        verify(client).classify(any(MlClassificationRequest.class));
    }

    @Test
    @DisplayName("POST /api/ml/classify: blank description returns 400 Bad Request")
    void classify_blankDescription_returnsBadRequest() throws Exception {
        MlClassificationRequest request = new MlClassificationRequest("   ", 3);

        mockMvc.perform(post("/api/ml/classify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /api/ml/classify: topN < 1 returns 400 Bad Request")
    void classify_topNTooLow_returnsBadRequest() throws Exception {
        MlClassificationRequest request = new MlClassificationRequest("Coffee", 0);

        mockMvc.perform(post("/api/ml/classify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /api/ml/classify: topN > 10 returns 400 Bad Request")
    void classify_topNTooHigh_returnsBadRequest() throws Exception {
        MlClassificationRequest request = new MlClassificationRequest("Coffee", 15);

        mockMvc.perform(post("/api/ml/classify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /api/ml/classify: downstream IllegalStateException returns 409 Conflict")
    void classify_clientThrowsIllegalState_returnsConflict() throws Exception {
        when(client.classify(any(MlClassificationRequest.class)))
                .thenThrow(new IllegalStateException("ML inference service is unavailable"));

        MlClassificationRequest request = new MlClassificationRequest("Uber trip", 3);

        mockMvc.perform(post("/api/ml/classify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("ML inference service is unavailable"));
    }

    @Test
    @DisplayName("POST /api/ml/merchants/match: clamps top_k, handles null query, and emits no-store headers")
    void matchMerchant_clampsTopKAndHandlesNullQuery() throws Exception {
        when(client.matchMerchant(any())).thenReturn(Map.of(
                "matches", List.of(Map.of("merchant", "Starbucks", "similarity", 0.94))
        ));

        mockMvc.perform(post("/api/ml/merchants/match")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\": null, \"raw_merchant\": \"STARBUCKS #12\", \"top_k\": 999}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.canonical_merchant").value("Starbucks"))
                .andExpect(jsonPath("$.confidence").value(0.94));

        verify(client).matchMerchant(argThat(payload ->
                "STARBUCKS #12".equals(payload.get("query"))
                        && Integer.valueOf(20).equals(payload.get("top_k"))));
    }

    @Test
    @DisplayName("POST /api/ml/merchants/match: rejects invalid top_k and oversized query")
    void matchMerchant_rejectsInvalidInputs() throws Exception {
        mockMvc.perform(post("/api/ml/merchants/match")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\": \"Coffee\", \"top_k\": \"abc\"}"))
                .andExpect(status().isBadRequest());

        String longQuery = "M".repeat(501);
        mockMvc.perform(post("/api/ml/merchants/match")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\": \"" + longQuery + "\"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(client);
    }

    @Test
    @DisplayName("POST /api/ml/duplicates/check: strips unknown passthrough keys and rejects invalid bounds")
    void checkDuplicates_filtersKeysAndEnforcesBounds() throws Exception {
        when(client.checkDuplicates(any())).thenReturn(Map.of(
                "matches", List.of(Map.of("similarity", 0.85))
        ));

        mockMvc.perform(post("/api/ml/duplicates/check")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "query": "Netflix monthly",
                                  "candidates": ["Netflix subscription"],
                                  "threshold": 0.75,
                                  "top_k": 100,
                                  "injected_key": "evil"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.is_duplicate").value(true))
                .andExpect(jsonPath("$.similarity").value(0.85));

        verify(client).checkDuplicates(argThat(payload ->
                !payload.containsKey("injected_key")
                        && Integer.valueOf(50).equals(payload.get("top_k"))));

        mockMvc.perform(post("/api/ml/duplicates/check")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"query\":\"A\",\"candidates\":[],\"threshold\":1.5}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("threshold must be between 0.0 and 1.0"));
    }

    @Test
    @DisplayName("POST /api/ml/anomalies/score: scores single transaction and rejects oversized batches")
    void scoreAnomalies_scoresAndRejectsOversizedBatch() throws Exception {
        when(client.scoreAnomalies(any())).thenReturn(Map.of(
                "results", List.of(Map.of("is_anomaly", true, "anomaly_score", 0.91, "z_score", 3.4))
        ));

        mockMvc.perform(post("/api/ml/anomalies/score")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\": 25000, \"category\": \"Electronics\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.is_anomaly").value(true))
                .andExpect(jsonPath("$.z_score").value(3.4));

        List<Map<String, Object>> hugeBatch = Collections.nCopies(501, Map.of("amount", 10.0, "category", "Food"));
        mockMvc.perform(post("/api/ml/anomalies/score")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("transactions", hugeBatch))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("transactions must not exceed 500 items"));
    }

    @Test
    @DisplayName("POST /api/ml/forecast/spending: formats history and delegates to client")
    void forecastSpending_withHistory_returnsOk() throws Exception {
        Map<String, Object> request = Map.of(
                "horizon_days", 7,
                "history", List.of(
                        Map.of("date", "2026-10-01", "amount", 120.0),
                        Map.of("date", "2026-10-02", "amount", 150.0)
                )
        );

        when(client.forecastSpending(any())).thenReturn(Map.of(
                "horizon_days", 7,
                "forecast", List.of(
                        Map.of("date", "2026-10-03", "predicted_amount", 130.0)
                )
        ));

        mockMvc.perform(post("/api/ml/forecast/spending")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.horizon_days").value(7))
                .andExpect(jsonPath("$.forecast[0].predicted_amount").value(130.0));

        verify(client).forecastSpending(argThat(payload ->
                Integer.valueOf(7).equals(payload.get("horizon_days"))
                        && payload.get("history") instanceof List<?> h && h.size() == 28));
    }

    @Test
    @DisplayName("POST /api/ml/forecast/spending: invalid horizon_days returns 400 Bad Request")
    void forecastSpending_invalidHorizon_returnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/ml/forecast/spending")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"horizon_days\": \"not-an-int\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("horizon_days must be a valid integer"));
    }

    @Test
    @DisplayName("POST /api/ml/forecast/spending: NaN historical_base returns 400 and large horizon clamps to 30")
    void forecastSpending_nonFiniteBaseAndClamping() throws Exception {
        mockMvc.perform(post("/api/ml/forecast/spending")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"historical_base\": \"NaN\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("historical_base must be finite"));

        when(client.forecastSpending(any())).thenReturn(Map.of("horizon_days", 30));
        mockMvc.perform(post("/api/ml/forecast/spending")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"horizon_days\": 90}"))
                .andExpect(status().isOk());

        verify(client).forecastSpending(argThat(payload ->
                Integer.valueOf(30).equals(payload.get("horizon_days"))
                        && payload.get("history") instanceof List<?> h && h.size() == 30));
    }

    @Test
    @DisplayName("POST /api/ml/forecast/spending: oversized daily_amounts list returns 400 Bad Request")
    void forecastSpending_oversizedDailyAmounts_returnsBadRequest() throws Exception {
        List<Double> oversized = Collections.nCopies(731, 100.0);
        mockMvc.perform(post("/api/ml/forecast/spending")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("daily_amounts", oversized))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("daily_amounts must not exceed 730 entries"));

        verifyNoInteractions(client);
    }

    @Test
    @DisplayName("GET /api/ml/health: returns upstream status with no-store headers and handles null")
    void health_returnsStatusAndHandlesNull() throws Exception {
        when(client.health()).thenReturn(Map.of("status", "UP"));

        mockMvc.perform(get("/api/ml/health"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.status").value("UP"));

        when(client.health()).thenReturn(null);
        mockMvc.perform(get("/api/ml/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UNKNOWN"));
    }

    @Test
    @DisplayName("All 5 ML inference proxy endpoints declare expected @RateLimited annotations")
    void inferenceEndpoints_declareExpectedRateLimits() throws NoSuchMethodException {
        Method classify = MlInferenceController.class.getMethod("classify", MlClassificationRequest.class);
        Method match = MlInferenceController.class.getMethod("matchMerchant", Map.class);
        Method dups = MlInferenceController.class.getMethod("checkDuplicates", Map.class);
        Method anomalies = MlInferenceController.class.getMethod("scoreAnomalies", Map.class);
        Method forecast = MlInferenceController.class.getMethod("forecastSpending", Map.class);

        assertRateLimit(classify, "ml-classify", 60, 60);
        assertRateLimit(match, "ml-merchant-match", 60, 60);
        assertRateLimit(dups, "ml-duplicates-check", 30, 60);
        assertRateLimit(anomalies, "ml-anomalies-score", 30, 60);
        assertRateLimit(forecast, "ml-forecast-spending", 20, 60);
    }

    private static void assertRateLimit(Method method, String key, int maxRequests, int windowSeconds) {
        RateLimited rl = method.getAnnotation(RateLimited.class);
        assertThat(rl).isNotNull();
        assertThat(rl.key()).isEqualTo(key);
        assertThat(rl.maxRequests()).isEqualTo(maxRequests);
        assertThat(rl.windowSeconds()).isEqualTo(windowSeconds);
    }
}
