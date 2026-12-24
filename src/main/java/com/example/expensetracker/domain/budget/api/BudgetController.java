package com.example.expensetracker.domain.budget.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.budget.dto.BudgetDto;
import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.budget.service.BudgetService;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * Controller dedicated exclusively to category budget limit management and real-time utilisation tracking.
 *
 * <p>Enforces Single Responsibility Principle (SRP) by decoupling budget operations from core expense CRUD,
 * rate-limits mutating calls, sanitizes log fields, and emits {@code Cache-Control: no-store} headers
 * on financial status responses.</p>
 *
 * @author Yogeshwaran
 */
@Tag(
    name = "Budgets",
    description = """
        Set and monitor spending caps per category (`MONTHLY`, `WEEKLY`, `YEARLY`, or `CUSTOM`).
        Query real-time utilisation (spent vs limit, percentage consumed).
        All endpoints require a valid JWT Bearer token or browser session cookie.
        """
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/expenses/budget")
public class BudgetController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final int MAX_LOG_FIELD_LENGTH = 32;

    private final BudgetService budgetService;
    private final UserSecurity userSecurity;

    @Operation(
        summary = "Set category budget",
        description = "Creates or updates the spending limit for a category scoped to the authenticated user."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Budget saved (created or updated)"),
        @ApiResponse(responseCode = "400", description = "Validation failed, limitAmount <= 0, or user/category not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot modify another user's budget",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many budget update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "budget-set", maxRequests = 30, windowSeconds = 60,
            message = "Too many budget update requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<Map<String, String>> setBudget(
            @Parameter(description = "ID of the user setting the budget.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody BudgetDto dto) {
        userSecurity.validateUserAccess(userId);
        log.info("Setting budget for userId={}, categoryId={}: limitAmount={}, period={}",
                userId, dto.categoryId(), dto.limitAmount(), sanitizeForLog(dto.period()));
        if (dto.limitAmount() == null || dto.limitAmount().compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected budget for userId={}: limitAmount must be greater than zero", userId);
            return ResponseEntity.badRequest()
                    .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                    .body(Map.of("error", "Budget limit must be a positive number"));
        }
        budgetService.setBudget(userId, dto);
        return noStoreOk(Map.of("message", "Budget set successfully"));
    }

    @Operation(
        summary = "Delete budget by ID",
        description = "Deletes a single budget limit by its database ID after verifying ownership."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Budget deleted"),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Budget belongs to a different user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "No budget found with that ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many budget deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "budget-delete", maxRequests = 30, windowSeconds = 60,
            message = "Too many budget deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{budgetId}")
    public ResponseEntity<Map<String, String>> deleteBudgetById(
            @Parameter(description = "Database ID of the budget to delete.", required = true, example = "3")
            @PathVariable Long budgetId) {
        log.info("Deleting budget by budgetId={}", budgetId);
        budgetService.deleteBudgetById(budgetId);
        return noStoreOk(Map.of("message", "Budget limit deleted successfully"));
    }

    @Operation(
        summary = "Delete budget by user and category",
        description = "Deletes budget limit for a category scoped to the authenticated user."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Budget deleted (or no-op if no matching budget existed)"),
        @ApiResponse(responseCode = "400", description = "No user found with the given userId",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's budget",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many budget deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "budget-delete-category", maxRequests = 30, windowSeconds = 60,
            message = "Too many budget deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/user/{userId}/category/{categoryId}")
    public ResponseEntity<Map<String, String>> deleteBudgetByCategory(
            @Parameter(description = "ID of the user who owns the budget.", required = true, example = "1")
            @PathVariable Long userId,
            @Parameter(description = "ID of category whose budget limit should be removed.", required = true, example = "3")
            @PathVariable Long categoryId) {
        userSecurity.validateUserAccess(userId);
        log.info("Deleting budget for userId={}, categoryId={}", userId, categoryId);
        budgetService.deleteBudgetByCategory(userId, categoryId);
        return noStoreOk(Map.of("message", "Budget limit deleted successfully"));
    }

    @Operation(
        summary = "Get budget status",
        description = "Returns budget utilisation for every category with custom period calculations."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Budget status list returned"),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot view another user's budget status",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/status/user/{userId}")
    public ResponseEntity<List<BudgetStatusDto>> getBudgetStatus(
            @Parameter(description = "ID of the user whose budget status to retrieve.", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        log.debug("Calculating budget status for userId={}", userId);
        return noStoreOk(budgetService.getBudgetStatus(userId));
    }

    private static <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }

    static String sanitizeForLog(String value) {
        if (value == null) {
            return "null";
        }
        int limit = Math.min(value.length(), MAX_LOG_FIELD_LENGTH);
        StringBuilder sb = new StringBuilder(limit);
        for (int i = 0; i < limit; i++) {
            char c = value.charAt(i);
            sb.append(Character.isISOControl(c) ? '_' : c);
        }
        return sb.toString();
    }
}
