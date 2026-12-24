package com.example.expensetracker.domain.goal.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.goal.dto.SavingsDepositRequest;
import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalRequest;
import com.example.expensetracker.domain.goal.service.SavingsGoalService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;

/**
 * REST controller managing personal savings goals, recurring commitments, and deposit contributions.
 *
 * <p>Enforces rate limits on write endpoints, sanitizes logged goal names against CRLF injection,
 * and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Tag(
    name = "Savings",
    description = "Manage savings goals, recurring deposit commitments, and progress contributions."
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/savings/goals")
public class SavingsGoalController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final int MAX_LOG_NAME_LENGTH = 64;
    private static final int MAX_DEPOSIT_SCALE = 2;
    private static final BigDecimal MAX_DEPOSIT_AMOUNT = new BigDecimal("999999999999999.99");

    private final SavingsGoalService savingsGoalService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Create savings goal",
            description = "Creates a new savings goal target for the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Savings goal created",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = SavingsGoalDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot create goals for another user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many savings goal creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "goal-create", maxRequests = 20, windowSeconds = 60,
            message = "Too many savings goal creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<SavingsGoalDto> createGoal(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody SavingsGoalRequest request) {
        User user = requireUser(userId);
        log.info("Creating savings goal for userId={}: name='{}', targetAmount={}, targetDate={}",
                userId, sanitizeForLog(request.name()), request.targetAmount(), request.targetDate());
        SavingsGoalDto created = savingsGoalService.createGoal(request, user);
        log.info("Savings goal created with id={} for userId={}", created != null ? created.id() : null, userId);
        return noStoreResponse(HttpStatus.CREATED, created);
    }

    @Operation(summary = "Get user savings goals",
            description = "Returns all savings goals configured by the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of savings goals",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = SavingsGoalDto.class)))),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's goals",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<SavingsGoalDto>> getUserGoals(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.debug("Fetching savings goals for userId={}", userId);
        List<SavingsGoalDto> raw = savingsGoalService.getUserGoals(user);
        List<SavingsGoalDto> goals = raw != null ? raw : List.of();
        log.info("Retrieved {} savings goals for userId={}", goals.size(), userId);
        return noStoreResponse(HttpStatus.OK, goals);
    }

    @Operation(summary = "Update savings goal",
            description = "Updates an existing savings goal owned by the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Savings goal updated",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = SavingsGoalDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed, goal not found, or not owned by user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot update another user's goal",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many savings goal update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "goal-update", maxRequests = 30, windowSeconds = 60,
            message = "Too many savings goal update requests. Please try again in %d seconds.")
    @PutMapping("/{goalId}/user/{userId}")
    public ResponseEntity<SavingsGoalDto> updateGoal(
            @Parameter(description = "Savings goal ID", required = true, example = "1")
            @PathVariable Long goalId,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody SavingsGoalRequest request) {
        User user = requireUser(userId);
        log.info("Updating savings goal id={} for userId={}: name='{}', targetAmount={}",
                goalId, userId, sanitizeForLog(request.name()), request.targetAmount());
        SavingsGoalDto updated = savingsGoalService.updateGoal(goalId, request, user);
        log.info("Savings goal id={} updated for userId={}", goalId, userId);
        return noStoreResponse(HttpStatus.OK, updated);
    }

    @Operation(summary = "Deposit to savings goal",
            description = "Records a positive contribution toward a savings goal via JSON body or query parameter.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Deposit recorded",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = SavingsGoalDto.class))),
        @ApiResponse(responseCode = "400", description = "Invalid deposit amount, goal not found, or not owned by user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot deposit to another user's goal",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many deposit requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "goal-deposit", maxRequests = 30, windowSeconds = 60,
            message = "Too many deposit requests. Please try again in %d seconds.")
    @PostMapping("/{goalId}/deposit/user/{userId}")
    public ResponseEntity<SavingsGoalDto> depositToGoal(
            @Parameter(description = "Savings goal ID", required = true, example = "1")
            @PathVariable Long goalId,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) SavingsDepositRequest request,
            @RequestParam(required = false) BigDecimal amount) {
        userSecurity.validateUserAccess(userId);
        BigDecimal effectiveAmount = resolveDepositAmount(request, amount);
        log.info("Recording deposit to savings goal id={} for userId={}: amount={}",
                goalId, userId, effectiveAmount);
        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        SavingsGoalDto updated = savingsGoalService.depositToGoal(goalId, effectiveAmount, user);
        log.info("Deposit applied to savings goal id={} for userId={}: currentAmount={}, status={}",
                goalId, userId,
                updated != null ? updated.currentAmount() : null,
                updated != null ? updated.status() : null);
        return noStoreResponse(HttpStatus.OK, updated);
    }

    @Operation(summary = "Delete savings goal",
            description = "Permanently deletes a savings goal owned by the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Savings goal deleted"),
        @ApiResponse(responseCode = "400", description = "Goal not found or not owned by user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's goal",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many savings goal deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "goal-delete", maxRequests = 20, windowSeconds = 60,
            message = "Too many savings goal deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{goalId}/user/{userId}")
    public ResponseEntity<Void> deleteGoal(
            @Parameter(description = "Savings goal ID", required = true, example = "1")
            @PathVariable Long goalId,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Deleting savings goal id={} for userId={}", goalId, userId);
        savingsGoalService.deleteGoal(goalId, user);
        log.info("Savings goal id={} deleted for userId={}", goalId, userId);
        return noStoreNoContent();
    }

    @Operation(summary = "Get recurring savings goals",
            description = "Returns all recurring savings goals and commitments configured by the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of recurring savings goals",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = SavingsGoalDto.class)))),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's goals",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/recurring/user/{userId}")
    public ResponseEntity<List<SavingsGoalDto>> getRecurringGoals(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.debug("Fetching recurring savings goals for userId={}", userId);
        List<SavingsGoalDto> raw = savingsGoalService.getRecurringGoals(user);
        List<SavingsGoalDto> goals = raw != null ? raw : List.of();
        log.info("Retrieved {} recurring savings goals for userId={}", goals.size(), userId);
        return noStoreResponse(HttpStatus.OK, goals);
    }

    private User requireUser(Long userId) {
        userSecurity.validateUserAccess(userId);
        return userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private static BigDecimal resolveDepositAmount(SavingsDepositRequest request, BigDecimal queryAmount) {
        BigDecimal effectiveAmount = (request != null && request.amount() != null)
                ? request.amount()
                : queryAmount;
        if (effectiveAmount == null || effectiveAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Deposit amount must be positive");
        }
        BigDecimal normalized = effectiveAmount.stripTrailingZeros();
        if (normalized.scale() > MAX_DEPOSIT_SCALE || effectiveAmount.compareTo(MAX_DEPOSIT_AMOUNT) > 0) {
            throw new IllegalArgumentException(
                    "Deposit amount must have at most 15 integer digits and 2 decimal places");
        }
        return effectiveAmount;
    }

    private static <T> ResponseEntity<T> noStoreResponse(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .body(body);
    }

    private static ResponseEntity<Void> noStoreNoContent() {
        return ResponseEntity.noContent()
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .build();
    }

    static String sanitizeForLog(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_LOG_NAME_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!Character.isISOControl(c)) {
                if (sb.length() >= MAX_LOG_NAME_LENGTH) {
                    sb.append("...");
                    break;
                }
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
