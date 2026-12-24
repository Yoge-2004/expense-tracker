package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.ai.dto.MlFeedbackConsumeRequest;
import com.example.expensetracker.domain.ai.dto.MlFeedbackCountResponse;
import com.example.expensetracker.domain.ai.dto.MlFeedbackPageResponse;
import com.example.expensetracker.domain.ai.dto.MlFeedbackRequest;
import com.example.expensetracker.domain.ai.dto.MlFeedbackResponse;
import com.example.expensetracker.domain.ai.service.MlFeedbackService;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Map;

/**
 * REST controller for user ML category feedback submission and internal retraining batch endpoints.
 *
 * <p>Applies endpoint rate limits, validates pagination and cursor bounds, verifies training tokens
 * using constant-time SHA-256 digest equality with uniform error responses, logs non-PII security
 * events, and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff}.</p>
 */
@Slf4j
@Tag(name = "ML Feedback",
        description = "User category-correction feedback submission and token-protected retraining batch endpoints.")
@RestController
@RequestMapping("/api")
public class MlFeedbackController {

    private static final String TRAINING_TOKEN_HEADER = "X-ML-Training-Token";
    private static final String INVALID_TOKEN_MESSAGE = "Invalid or missing ML training token.";
    static final int MAX_FETCH_LIMIT = 1000;
    static final int MAX_CURSOR_LENGTH = 128;

    private final MlFeedbackService service;
    private final byte[] expectedTokenDigest;

    public MlFeedbackController(
            MlFeedbackService service,
            @Value("${ml.feedback.token:}") String trainingToken) {
        this.service = service;
        this.expectedTokenDigest = StringUtils.hasText(trainingToken) ? sha256(trainingToken) : null;
    }

    @Operation(summary = "Submit category feedback",
            description = "Records a signed-in user's category correction or confirmation for future retraining.")
    @SecurityRequirement(name = "BearerAuth")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Feedback stored"),
        @ApiResponse(responseCode = "400", description = "Invalid feedback payload",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Authenticated user required",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-feedback-submit", maxRequests = 30, windowSeconds = 60)
    @PostMapping(
            value = "/ml/feedback",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<MlFeedbackResponse> submitFeedback(
            @AuthenticationPrincipal CustomUserDetails principal,
            @Valid @RequestBody MlFeedbackRequest request) {
        if (principal == null || principal.getUser() == null) {
            throw new AccessDeniedException("Authenticated user required.");
        }
        log.debug("ML feedback submitted by userId={}", principal.getUser().getId());
        return noStoreOk(service.create(principal.getUser(), request));
    }

    @Operation(summary = "Count feedback ready for training",
            description = "Returns how many feedback records are eligible for the next retraining run.")
    @SecurityRequirements
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Eligible row count"),
        @ApiResponse(responseCode = "403", description = "Missing or invalid training token",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-feedback-count", maxRequests = 30, windowSeconds = 60)
    @GetMapping(value = "/internal/ml/feedback/count", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<MlFeedbackCountResponse> countTrainingFeedback(
            @Parameter(description = "Shared secret for training jobs.", required = true)
            @RequestHeader(value = TRAINING_TOKEN_HEADER, required = false) String providedToken) {
        requireTrainingToken(providedToken);
        return noStoreOk(new MlFeedbackCountResponse(service.countEligible()));
    }

    @Operation(summary = "Fetch feedback for training",
            description = "Returns one bounded page of eligible feedback rows for retraining.")
    @SecurityRequirements
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "A page of feedback rows"),
        @ApiResponse(responseCode = "400", description = "Invalid cursor or limit parameter",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Missing or invalid training token",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-feedback-fetch", maxRequests = 30, windowSeconds = 60)
    @GetMapping(value = "/internal/ml/feedback", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<MlFeedbackPageResponse> fetchTrainingFeedback(
            @Parameter(description = "Shared secret for training jobs.", required = true)
            @RequestHeader(value = TRAINING_TOKEN_HEADER, required = false) String providedToken,
            @Parameter(description = "Cursor from the previous page (max 128 chars).")
            @RequestParam(name = "after", required = false) String after,
            @Parameter(description = "Maximum rows per page (1..1000).")
            @RequestParam(name = "limit", defaultValue = "1000") int limit) {
        requireTrainingToken(providedToken);
        if (limit < 1 || limit > MAX_FETCH_LIMIT) {
            throw new IllegalArgumentException("limit must be between 1 and " + MAX_FETCH_LIMIT);
        }
        if (after != null && after.length() > MAX_CURSOR_LENGTH) {
            throw new IllegalArgumentException("after cursor exceeds maximum length of " + MAX_CURSOR_LENGTH);
        }
        return noStoreOk(service.fetchEligible(after, limit));
    }

    @Operation(summary = "Mark feedback as consumed",
            description = "Marks consumed feedback record IDs so subsequent training runs skip them.")
    @SecurityRequirements
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Number of rows marked as consumed"),
        @ApiResponse(responseCode = "400", description = "Invalid consume batch payload",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Missing or invalid training token",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "ml-feedback-consume", maxRequests = 30, windowSeconds = 60)
    @PostMapping(
            value = "/internal/ml/feedback/consume",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> consumeTrainingFeedback(
            @Parameter(description = "Shared secret for training jobs.", required = true)
            @RequestHeader(value = TRAINING_TOKEN_HEADER, required = false) String providedToken,
            @Valid @RequestBody MlFeedbackConsumeRequest request) {
        requireTrainingToken(providedToken);
        int updated = service.consume(request);
        log.info("ML training job marked {} feedback record(s) as consumed", updated);
        return noStoreOk(Map.of("status", "ok", "consumed", updated));
    }

    private void requireTrainingToken(String providedToken) {
        if (expectedTokenDigest == null || !StringUtils.hasText(providedToken)) {
            log.warn("Rejected ML training endpoint request: missing or unconfigured token");
            throw new AccessDeniedException(INVALID_TOKEN_MESSAGE);
        }
        if (!MessageDigest.isEqual(expectedTokenDigest, sha256(providedToken))) {
            log.warn("Rejected ML training endpoint request: invalid token");
            throw new AccessDeniedException(INVALID_TOKEN_MESSAGE);
        }
    }

    private static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }

    private static <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }
}
