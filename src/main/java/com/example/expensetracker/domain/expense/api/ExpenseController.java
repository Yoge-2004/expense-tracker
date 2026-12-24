package com.example.expensetracker.domain.expense.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.dto.ExpenseRequest;
import com.example.expensetracker.domain.expense.dto.ExpenseUpdateRequest;
import com.example.expensetracker.domain.expense.mapper.ExpenseMapper;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.service.category.CategoryService;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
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
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Objects;

/**
 * REST controller for core personal expense CRUD operations ({@code /api/expenses}).
 *
 * <p>All endpoints enforce user ownership via {@link UserSecurity#validateUserAccess(Long)},
 * prevent foreign private category assignment (IDOR), and emit {@code Cache-Control: no-store}
 * headers on financial ledger responses.</p>
 */
@Tag(
    name = "Expenses",
    description = """
        Core CRUD endpoints for individual personal expense records (`/api/expenses/user/{userId}`).
        Each expense has a positive amount, description (max 500 chars), ISO-8601 date, and a
        global or user-owned personal category. All endpoints require a valid JWT Bearer token or
        browser session cookie.
        """
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/expenses")
public class ExpenseController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";

    private final ExpenseService expenseService;
    private final UserProfileService userService;
    private final CategoryService categoryService;
    private final UserSecurity userSecurity;

    @Operation(
        summary = "Create expense",
        description = "Records a new expense for the specified user. Validates category ownership (global or user-owned personal category)."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Expense saved — returns the complete record with generated ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ExpenseDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed or unknown category/user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — user or category does not belong to the caller",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many expense creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "expense-create", maxRequests = 60, windowSeconds = 60,
            message = "Too many expense creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<ExpenseDto> createExpense(
            @Parameter(description = "ID of the authenticated user creating the expense.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody ExpenseRequest request) {
        userSecurity.validateUserAccess(userId);
        log.info("Received request to create expense for userId={}: amount={}, date={}, categoryId={}",
                userId, request.amount(), request.expenseDate(), request.categoryId());
        User user = requireUser(userId);
        Category category = resolveOwnedCategory(request.categoryId(), user, null);
        Expense saved = expenseService.createExpense(ExpenseMapper.toEntity(request, category), user);
        log.info("Expense created successfully with id={} for userId={}", saved.getId(), userId);
        return noStoreResponse(HttpStatus.CREATED, ExpenseMapper.toDto(saved));
    }

    @Operation(
        summary = "Get expenses",
        description = "Returns all expense records belonging to the specified user (empty array if none exist)."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "All expense records for the user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, array = @ArraySchema(schema = @Schema(implementation = ExpenseDto.class)))),
        @ApiResponse(responseCode = "400", description = "No user found with the given ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot access this user's expenses",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<ExpenseDto>> getExpenses(
            @Parameter(description = "ID of the user whose expense records to retrieve.", required = true, example = "1")
            @PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        log.debug("Fetching expense records for userId={}", userId);
        User user = requireUser(userId);
        List<ExpenseDto> expenses = expenseService.getUserExpenses(user)
                .stream().map(ExpenseMapper::toDto).toList();
        log.info("Retrieved {} expense records for userId={}", expenses.size(), userId);
        return noStoreResponse(HttpStatus.OK, expenses);
    }

    @Operation(
        summary = "Update expense",
        description = "Applies partial updates to an existing expense record owned by the specified user."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Expense updated — full updated record returned",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ExpenseDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed or expense does not belong to this user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller does not own the target user or category",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Expense or category not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many expense update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "expense-update", maxRequests = 60, windowSeconds = 60,
            message = "Too many expense update requests. Please try again in %d seconds.")
    @PutMapping("/{expenseId}/user/{userId}")
    public ResponseEntity<ExpenseDto> updateExpense(
            @Parameter(description = "ID of the expense record to update.", required = true, example = "42")
            @PathVariable Long expenseId,
            @Parameter(description = "ID of the user who owns the expense.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody ExpenseUpdateRequest request) {
        userSecurity.validateUserAccess(userId);
        log.info("Received request to update expense id={} for userId={}: amount={}, categoryId={}",
                expenseId, userId, request.amount(), request.categoryId());
        User user = requireUser(userId);
        Category category = resolveOwnedCategory(request.categoryId(), user, expenseId);
        Expense updated = expenseService.updateExpense(expenseId, ExpenseMapper.toUpdateEntity(request, category), user);
        log.info("Expense id={} successfully updated for userId={}", expenseId, userId);
        return noStoreResponse(HttpStatus.OK, ExpenseMapper.toDto(updated));
    }

    @Operation(
        summary = "Delete expense",
        description = "Permanently deletes a single expense record owned by the specified user."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Expense deleted — no body returned"),
        @ApiResponse(responseCode = "400", description = "User not found or expense does not belong to this user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Authentication required",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's expense",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "404", description = "Expense not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many expense deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "expense-delete", maxRequests = 30, windowSeconds = 60,
            message = "Too many expense deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{expenseId}/user/{userId}")
    public ResponseEntity<Void> deleteExpense(
            @Parameter(description = "ID of the user who owns the expense.", required = true, example = "1")
            @PathVariable Long userId,
            @Parameter(description = "ID of the expense record to permanently delete.", required = true, example = "42")
            @PathVariable Long expenseId) {
        userSecurity.validateUserAccess(userId);
        log.info("Received request to delete expense id={} for userId={}", expenseId, userId);
        User user = requireUser(userId);
        expenseService.deleteExpense(expenseId, user);
        log.info("Expense id={} successfully deleted for userId={}", expenseId, userId);
        return ResponseEntity.noContent().build();
    }

    private User requireUser(Long userId) {
        return userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private Category resolveOwnedCategory(Long categoryId, User user, Long expenseId) {
        if (categoryId == null) {
            return null;
        }
        Category category = categoryService.getCategoryById(categoryId);
        if (category == null) {
            return null;
        }
        if (category.getUser() != null && !Objects.equals(category.getUser().getId(), user.getId())) {
            log.warn("IDOR attempt: user {} tried to assign foreign category {} to expense {}",
                    user.getId(), categoryId, expenseId);
            throw new AccessDeniedException("Category does not belong to this user");
        }
        return category;
    }

    private static <T> ResponseEntity<T> noStoreResponse(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .body(body);
    }
}
