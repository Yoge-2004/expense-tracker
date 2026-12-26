package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.domain.ai.dto.MlFeedbackConsumeRequest;
import com.example.expensetracker.domain.ai.dto.MlFeedbackPageResponse;
import com.example.expensetracker.domain.ai.dto.MlFeedbackRequest;
import com.example.expensetracker.domain.ai.dto.MlFeedbackResponse;
import com.example.expensetracker.domain.ai.service.MlFeedbackService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import tools.jackson.databind.ObjectMapper;

import java.lang.reflect.Method;
import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = MlFeedbackController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
@TestPropertySource(properties = "ml.feedback.token=test-ml-training-secret-token")
@Import(MlFeedbackControllerTest.SecurityTestConfig.class)
class MlFeedbackControllerTest {

    private static final String VALID_TOKEN = "test-ml-training-secret-token";
    private static final String INVALID_TOKEN = "wrong-token-value";

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;
    @Autowired private MockMvc mockMvc;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @MockitoBean private MlFeedbackService service;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;

    private CustomUserDetails customUserDetails;

    @BeforeEach
    void setUp() {
        User user = new User();
        user.setId(5L);
        user.setName("ML Tester");
        user.setEmail("mltester@example.com");
        customUserDetails = new CustomUserDetails(user);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("POST /api/ml/feedback: authenticated user records feedback with no-store headers")
    void submitFeedback_authenticatedUser_success() throws Exception {
        MlFeedbackRequest request = new MlFeedbackRequest(
                "42", "Whole Foods grocery", "shopping_retail", "food_dining", 0.78, "tfidf@2.0");
        MlFeedbackResponse response = new MlFeedbackResponse("fb12345", "eligible");

        when(service.create(any(User.class), eq(request))).thenReturn(response);

        Authentication auth = new UsernamePasswordAuthenticationToken(
                customUserDetails, null, customUserDetails.getAuthorities());
        SecurityContextHolder.getContext().setAuthentication(auth);

        mockMvc.perform(post("/api/ml/feedback")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.feedbackId").value("fb12345"))
                .andExpect(jsonPath("$.status").value("eligible"));

        verify(service).create(any(User.class), eq(request));
    }

    @Test
    @DisplayName("POST /api/ml/feedback: unauthenticated request returns 403 Forbidden")
    void submitFeedback_unauthenticated_returnsForbidden() throws Exception {
        MlFeedbackRequest request = new MlFeedbackRequest(
                "42", "Uber trip", "food_dining", "transportation", 0.65, "tfidf@2.0");

        mockMvc.perform(post("/api/ml/feedback")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("POST /api/ml/feedback: invalid payload with blank text returns 400 Bad Request")
    void submitFeedback_blankText_returnsBadRequest() throws Exception {
        MlFeedbackRequest request = new MlFeedbackRequest(
                "42", "   ", "shopping_retail", "food_dining", 0.78, "tfidf@2.0");

        Authentication auth = new UsernamePasswordAuthenticationToken(
                customUserDetails, null, customUserDetails.getAuthorities());
        SecurityContextHolder.getContext().setAuthentication(auth);

        mockMvc.perform(post("/api/ml/feedback")
                        .principal(auth)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback/count: valid token returns eligible count with no-store headers")
    void countTrainingFeedback_validToken_returnsCount() throws Exception {
        when(service.countEligible()).thenReturn(42L);

        mockMvc.perform(get("/api/internal/ml/feedback/count")
                        .header("X-ML-Training-Token", VALID_TOKEN))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.eligibleCount").value(42));
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback/count: invalid token returns 403 Forbidden")
    void countTrainingFeedback_invalidToken_returnsForbidden() throws Exception {
        mockMvc.perform(get("/api/internal/ml/feedback/count")
                        .header("X-ML-Training-Token", INVALID_TOKEN))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback/count: missing token returns 403 Forbidden")
    void countTrainingFeedback_missingToken_returnsForbidden() throws Exception {
        mockMvc.perform(get("/api/internal/ml/feedback/count"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback: valid token returns paginated records with no-store headers")
    void fetchTrainingFeedback_validToken_returnsPage() throws Exception {
        MlFeedbackPageResponse page = new MlFeedbackPageResponse(List.of(), "cursor-10");
        when(service.fetchEligible("5", 50)).thenReturn(page);

        mockMvc.perform(get("/api/internal/ml/feedback")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .param("after", "5")
                        .param("limit", "50"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.nextCursor").value("cursor-10"));
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback: invalid token returns 403 Forbidden")
    void fetchTrainingFeedback_invalidToken_returnsForbidden() throws Exception {
        mockMvc.perform(get("/api/internal/ml/feedback")
                        .header("X-ML-Training-Token", INVALID_TOKEN))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback: out-of-range limit (<1 or >1000) returns 400")
    void fetchTrainingFeedback_outOfRangeLimit_returnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/internal/ml/feedback")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .param("limit", "0"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/internal/ml/feedback")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .param("limit", "1001"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("GET /api/internal/ml/feedback: oversized after cursor (>128 chars) returns 400")
    void fetchTrainingFeedback_oversizedAfterCursor_returnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/internal/ml/feedback")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .param("after", "c".repeat(MlFeedbackController.MAX_CURSOR_LENGTH + 1)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("POST /api/internal/ml/feedback/consume: valid token consumes feedback IDs with no-store headers")
    void consumeTrainingFeedback_validToken_returnsOk() throws Exception {
        MlFeedbackConsumeRequest request = new MlFeedbackConsumeRequest(List.of("f1", "f2"));
        when(service.consume(request)).thenReturn(2);

        mockMvc.perform(post("/api/internal/ml/feedback/consume")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.consumed").value(2));
    }

    @Test
    @DisplayName("POST /api/internal/ml/feedback/consume: invalid token returns 403 Forbidden")
    void consumeTrainingFeedback_invalidToken_returnsForbidden() throws Exception {
        MlFeedbackConsumeRequest request = new MlFeedbackConsumeRequest(List.of("f1"));

        mockMvc.perform(post("/api/internal/ml/feedback/consume")
                        .header("X-ML-Training-Token", INVALID_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("POST /api/internal/ml/feedback/consume: empty feedbackIds list returns 400 Bad Request")
    void consumeTrainingFeedback_emptyList_returnsBadRequest() throws Exception {
        MlFeedbackConsumeRequest request = new MlFeedbackConsumeRequest(List.of());

        mockMvc.perform(post("/api/internal/ml/feedback/consume")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("POST /api/internal/ml/feedback/consume: oversized (>1000) or blank feedbackIds return 400")
    void consumeTrainingFeedback_oversizedOrBlankIds_returnsBadRequest() throws Exception {
        List<String> tooMany = IntStream.range(0, 1001).mapToObj(i -> "fb-" + i).toList();
        mockMvc.perform(post("/api/internal/ml/feedback/consume")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new MlFeedbackConsumeRequest(tooMany))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/internal/ml/feedback/consume")
                        .header("X-ML-Training-Token", VALID_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new MlFeedbackConsumeRequest(List.of("   ")))))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(service);
    }

    @Test
    @DisplayName("MlFeedbackRequest.toString() redacts raw transaction text")
    void mlFeedbackRequest_redactsTextInToString() {
        MlFeedbackRequest req = new MlFeedbackRequest(
                "tx-9", "Private Clinic Visit #9981", "other", "healthcare", 0.55, "tfidf@2.0");
        String rendered = req.toString();

        assertFalse(rendered.contains("Private Clinic"));
        assertFalse(rendered.contains("9981"));
        assertTrue(rendered.contains("textLength=" + req.text().length()));
    }

    @Test
    @DisplayName("All 4 MlFeedbackController endpoints declare @RateLimited annotations")
    void endpoints_declareRateLimitedAnnotations() throws Exception {
        assertRateLimit(
                MlFeedbackController.class.getMethod("submitFeedback", CustomUserDetails.class, MlFeedbackRequest.class),
                "ml-feedback-submit", 30, 60);
        assertRateLimit(
                MlFeedbackController.class.getMethod("countTrainingFeedback", String.class),
                "ml-feedback-count", 30, 60);
        assertRateLimit(
                MlFeedbackController.class.getMethod("fetchTrainingFeedback", String.class, String.class, int.class),
                "ml-feedback-fetch", 30, 60);
        assertRateLimit(
                MlFeedbackController.class.getMethod("consumeTrainingFeedback", String.class, MlFeedbackConsumeRequest.class),
                "ml-feedback-consume", 30, 60);
    }

    private static void assertRateLimit(Method method, String expectedKey, int expectedMax, int expectedWindow) {
        RateLimited limit = method.getAnnotation(RateLimited.class);
        assertNotNull(limit, () -> "Missing @RateLimited on " + method.getName());
        assertEquals(expectedKey, limit.key());
        assertEquals(expectedMax, limit.maxRequests());
        assertEquals(expectedWindow, limit.windowSeconds());
    }

    @TestConfiguration
    static class SecurityTestConfig implements WebMvcConfigurer {
        @Override
        public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
            resolvers.add(new AuthenticationPrincipalArgumentResolver());
        }
    }
}
