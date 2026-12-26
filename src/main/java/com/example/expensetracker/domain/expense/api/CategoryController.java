package com.example.expensetracker.domain.expense.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.expense.dto.CategoryDto;
import com.example.expensetracker.domain.expense.dto.CategoryRequest;
import com.example.expensetracker.domain.expense.mapper.CategoryMapper;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.service.category.CategoryService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * REST controller managing user-scoped and global expense categories.
 *
 * <p>Applies rate limits on category creation and deletion, sanitizes logged category names,
 * and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff}
 * headers on responses.</p>
 */
@Tag(
    name = "Categories",
    description = "Manage personal user expense categories and list system-wide global categories."
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/categories")
public class CategoryController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final int MAX_LOG_NAME_LENGTH = 64;

    private final CategoryService categoryService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Create user category",
        description = "Creates a new personal expense category scoped to the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Category created",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = CategoryDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation error, duplicate name, or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot create categories for another user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many category creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "category-create", maxRequests = 20, message = "Too many category creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<CategoryDto> createCategory(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody CategoryRequest request) {
        User user = requireUser(userId);
        log.info("Creating category for userId={}: name='{}'", userId, sanitizeForLog(request.name()));
        Category category = categoryService.createCategory(request.name(), user);
        log.info("Category created with id={} for userId={}", category != null ? category.getId() : null, userId);
        return noStoreResponse(HttpStatus.CREATED, CategoryMapper.toDto(category));
    }

    @Operation(summary = "Get user categories",
        description = "Returns all personal expense categories created by the specified user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of personal categories",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = CategoryDto.class)))),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's categories",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<CategoryDto>> getUserCategories(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.debug("Fetching user categories for userId={}", userId);
        List<Category> raw = categoryService.getUserCategories(user);
        List<CategoryDto> categories = raw != null
                ? raw.stream().map(CategoryMapper::toDto).toList()
                : List.of();
        log.info("Retrieved {} user categories for userId={}", categories.size(), userId);
        return noStoreResponse(HttpStatus.OK, categories);
    }

    /** Handles HTTP GET {@code /global} to get global categories. */
    @Operation(summary = "Get global categories",
        description = "Returns all system-seeded expense categories shared across all users.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of global categories",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = CategoryDto.class)))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/global")
    public ResponseEntity<List<CategoryDto>> getGlobalCategories() {
        log.debug("Fetching global categories");
        List<Category> raw = categoryService.getGlobalCategories();
        List<CategoryDto> categories = raw != null
                ? raw.stream().map(CategoryMapper::toDto).toList()
                : List.of();
        log.info("Retrieved {} global categories", categories.size());
        return noStoreResponse(HttpStatus.OK, categories);
    }

    @Operation(summary = "Delete user category",
        description = "Deletes a personal category owned by the user if not referenced by expenses or budgets.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Category deleted"),
        @ApiResponse(responseCode = "400", description = "Category not found, not owned by user, or global category",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's category",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "409", description = "Category is still referenced by expenses, budgets, or subscriptions",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many category deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "category-delete", maxRequests = 20, message = "Too many category deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{categoryId}/user/{userId}")
    public ResponseEntity<Void> deleteCategory(
            @Parameter(description = "Category ID", required = true, example = "6")
            @PathVariable Long categoryId,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Deleting category id={} for userId={}", categoryId, userId);
        categoryService.deleteCategory(categoryId, user);
        log.info("Category id={} deleted for userId={}", categoryId, userId);
        return ResponseEntity.noContent().build();
    }

    private User requireUser(Long userId) {
        userSecurity.validateUserAccess(userId);
        return userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private static <T> ResponseEntity<T> noStoreResponse(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .body(body);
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
