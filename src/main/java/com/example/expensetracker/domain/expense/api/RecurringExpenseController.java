package com.example.expensetracker.domain.expense.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.service.recurring.RecurringExpenseService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * REST endpoints for managing recurring expense subscriptions.
 *
 * <p>Supports {@code DAILY}, {@code WEEKLY}, {@code MONTHLY}, {@code YEARLY}, and {@code CUSTOM}
 * billing schedules, enforces rate limits on mutations, validates path and payload bounds,
 * sanitizes logged fields, and emits {@code Cache-Control: no-store} and
 * {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Tag(
    name = "Recurring Expenses",
    description = "Create, list, update, and cancel recurring expense subscriptions across DAILY, WEEKLY, MONTHLY, YEARLY, and CUSTOM schedules."
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/expenses/recurring")
public class RecurringExpenseController {

    private static final int MAX_DESCRIPTION_LENGTH = 500;
    private static final int MAX_FREQUENCY_LENGTH = 32;
    private static final int MAX_UPDATE_FIELDS = 16;
    private static final int MAX_LOG_TOKEN_LENGTH = 32;

    private final RecurringExpenseService recurringExpenseService;
    private final UserSecurity userSecurity;

    @Operation(
        summary = "Create recurring expense subscription",
        description = "Registers a recurring schedule (DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM) and logs the initial expense entry."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Subscription registered"),
        @ApiResponse(responseCode = "400", description = "Invalid payload, unsupported frequency, or missing user/category",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot create subscriptions for another user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many recurring creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "recurring-create", maxRequests = 20, windowSeconds = 60,
            message = "Too many recurring expense creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<Map<String, String>> addRecurring(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody ExpenseDto dto) {
        userSecurity.validateUserAccess(userId);
        validateCreatePayload(dto);
        log.info("Creating recurring expense for userId={}: amount={}, frequency={}, intervalDays={}, categoryId={}",
                userId, dto.amount(), sanitizeForLog(dto.frequency()), dto.intervalDays(), dto.categoryId());
        recurringExpenseService.createRecurringExpense(userId, dto);
        return noStoreOk(Map.of("message", "Recurring Expense Setup Successfully"));
    }

    @Operation(
        summary = "List user recurring subscriptions",
        description = "Retrieves all active recurring expense schedules and next due dates for the user."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Subscriptions returned"),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's subscriptions",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<Map<String, Object>>> getSubscriptions(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        log.debug("Fetching recurring subscriptions for userId={}", userId);
        List<Map<String, Object>> response = recurringExpenseService.getUserSubscriptions(userId);
        return noStoreOk(response != null ? response : List.of());
    }

    @Operation(
        summary = "Update recurring subscription",
        description = "Applies a partial update to an existing recurring expense subscription."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Subscription updated"),
        @ApiResponse(responseCode = "400", description = "Missing/invalid subscription ID, invalid field value, or subscription not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller does not own this subscription",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many subscription update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "recurring-update", maxRequests = 30, windowSeconds = 60,
            message = "Too many subscription update requests. Please try again in %d seconds.")
    @PutMapping({"", "/{recId}", "/{recId}/user/{userId}"})
    public ResponseEntity<Map<String, String>> updateSubscription(
            @Parameter(description = "Subscription ID", required = true, example = "3")
            @PathVariable(value = "recId", required = false) Long recId,
            @PathVariable(value = "userId", required = false) Long userId,
            @RequestBody Map<String, Object> updates) {
        if (userId != null) {
            userSecurity.validateUserAccess(userId);
        }
        requireValidSubscriptionId(recId);
        validateUpdateMap(updates);
        String sanitizedKeys = updates.keySet().stream()
                .map(RecurringExpenseController::sanitizeForLog)
                .collect(Collectors.joining(", ", "[", "]"));
        log.info("Updating recurring subscription id={}, userId={}: fields={}", recId, userId, sanitizedKeys);
        recurringExpenseService.updateSubscription(recId, updates);
        return noStoreOk(Map.of("message", "Subscription updated successfully"));
    }

    @Operation(
        summary = "Cancel recurring subscription",
        description = "Deletes a recurring expense subscription while retaining previously recorded expense entries."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Subscription cancelled"),
        @ApiResponse(responseCode = "400", description = "Missing/invalid subscription ID or subscription not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller does not own this subscription",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many subscription cancellation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "recurring-delete", maxRequests = 30, windowSeconds = 60,
            message = "Too many subscription cancellation requests. Please try again in %d seconds.")
    @DeleteMapping({"", "/{recId}", "/{recId}/user/{userId}"})
    public ResponseEntity<Map<String, String>> deleteSubscription(
            @Parameter(description = "Subscription ID", required = true, example = "3")
            @PathVariable(value = "recId", required = false) Long recId,
            @PathVariable(value = "userId", required = false) Long userId) {
        if (userId != null) {
            userSecurity.validateUserAccess(userId);
        }
        requireValidSubscriptionId(recId);
        log.info("Cancelling recurring subscription id={}, userId={}", recId, userId);
        recurringExpenseService.deleteSubscription(recId);
        return noStoreOk(Map.of("message", "Subscription cancelled successfully"));
    }

    private static void validateCreatePayload(ExpenseDto dto) {
        if (dto == null) {
            throw new IllegalArgumentException("Recurring expense payload cannot be null");
        }
        if (dto.description() != null && dto.description().length() > MAX_DESCRIPTION_LENGTH) {
            throw new IllegalArgumentException("Description must not exceed " + MAX_DESCRIPTION_LENGTH + " characters");
        }
        if (dto.frequency() != null && dto.frequency().length() > MAX_FREQUENCY_LENGTH) {
            throw new IllegalArgumentException("Frequency must not exceed " + MAX_FREQUENCY_LENGTH + " characters");
        }
    }

    private static void requireValidSubscriptionId(Long recId) {
        if (recId == null || recId <= 0) {
            throw new IllegalArgumentException("Subscription ID is required");
        }
    }

    private static void validateUpdateMap(Map<String, Object> updates) {
        if (updates == null || updates.isEmpty()) {
            throw new IllegalArgumentException("At least one field to update is required");
        }
        if (updates.size() > MAX_UPDATE_FIELDS) {
            throw new IllegalArgumentException("Too many update fields supplied");
        }
    }

    private static <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }

    static String sanitizeForLog(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_LOG_TOKEN_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!Character.isISOControl(c)) {
                if (sb.length() >= MAX_LOG_TOKEN_LENGTH) {
                    sb.append("...");
                    break;
                }
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
