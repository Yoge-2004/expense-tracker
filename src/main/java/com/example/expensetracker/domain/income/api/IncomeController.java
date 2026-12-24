package com.example.expensetracker.domain.income.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.income.dto.CashFlowSummaryDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.service.IncomeService;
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
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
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

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;

/**
 * REST controller for managing user income records and monthly cash-flow summaries.
 *
 * <p>Applies rate limits on mutations, validates calendar bounds using an injectable UTC
 * {@link Clock}, sanitizes logged fields, and emits {@code Cache-Control: no-store} and
 * {@code X-Content-Type-Options: nosniff} headers on financial responses.</p>
 */
@Tag(
    name = "Income",
    description = "Manage user income entries and compute monthly cash-flow and savings-rate metrics."
)
@Slf4j
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/incomes")
public class IncomeController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final int MIN_SUMMARY_YEAR = 1970;
    private static final int MAX_SUMMARY_YEAR = 2100;
    private static final int MAX_LOG_SOURCE_LENGTH = 64;

    private final IncomeService incomeService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;
    private final Clock clock;

    @Autowired
    public IncomeController(
            IncomeService incomeService,
            UserProfileService userService,
            UserSecurity userSecurity,
            ObjectProvider<Clock> clockProvider) {
        this.incomeService = incomeService;
        this.userService = userService;
        this.userSecurity = userSecurity;
        this.clock = clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC();
    }

    @Operation(summary = "Create income record", description = "Records a new income entry for the authenticated user.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "Income recorded",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = IncomeDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot create income for another user",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many income creation requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-create", maxRequests = 30, windowSeconds = 60,
            message = "Too many income creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<IncomeDto> createIncome(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody IncomeRequest request) {
        User user = requireUser(userId);
        log.info("Creating income for userId={}: amount={}, source={}, date={}, recurring={}",
                userId, request.amount(), sanitizeForLog(request.source()), request.incomeDate(), request.isRecurring());
        IncomeDto created = incomeService.createIncome(request, user);
        log.info("Income created with id={} for userId={}", created != null ? created.id() : null, userId);
        return noStoreResponse(HttpStatus.CREATED, created);
    }

    @Operation(summary = "Get user incomes", description = "Retrieves all recorded income entries for the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "List of incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                array = @ArraySchema(schema = @Schema(implementation = IncomeDto.class)))),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot view another user's incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<IncomeDto>> getUserIncomes(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.debug("Fetching income list for userId={}", userId);
        List<IncomeDto> incomes = incomeService.getUserIncomes(user);
        List<IncomeDto> safeIncomes = incomes != null ? incomes : List.of();
        log.info("Fetched {} income records for userId={}", safeIncomes.size(), userId);
        return noStoreResponse(HttpStatus.OK, safeIncomes);
    }

    @Operation(summary = "Update income", description = "Updates an existing income entry owned by the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Income updated",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = IncomeDto.class))),
        @ApiResponse(responseCode = "400", description = "Validation failed, user not found, or income not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot modify another user's income",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many income update requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-update", maxRequests = 30, windowSeconds = 60,
            message = "Too many income update requests. Please try again in %d seconds.")
    @PutMapping("/{incomeId}/user/{userId}")
    public ResponseEntity<IncomeDto> updateIncome(
            @Parameter(description = "Income ID", required = true, example = "1")
            @PathVariable Long incomeId,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody IncomeRequest request) {
        User user = requireUser(userId);
        log.info("Updating income id={} for userId={}: amount={}, source={}",
                incomeId, userId, request.amount(), sanitizeForLog(request.source()));
        IncomeDto updated = incomeService.updateIncome(incomeId, request, user);
        log.info("Income id={} updated for userId={}", incomeId, userId);
        return noStoreResponse(HttpStatus.OK, updated);
    }

    @Operation(summary = "Delete income", description = "Permanently removes an income record owned by the user.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Income deleted"),
        @ApiResponse(responseCode = "400", description = "User or income not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot delete another user's income",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many income deletion requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-delete", maxRequests = 30, windowSeconds = 60,
            message = "Too many income deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{incomeId}/user/{userId}")
    public ResponseEntity<Void> deleteIncome(
            @Parameter(description = "Income ID", required = true, example = "1")
            @PathVariable Long incomeId,
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Deleting income id={} for userId={}", incomeId, userId);
        incomeService.deleteIncome(incomeId, user);
        log.info("Income id={} deleted for userId={}", incomeId, userId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Get monthly cash flow summary",
        description = "Computes total income, expenses, net savings, and savings rate for the specified year and month.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Cash flow summary",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = CashFlowSummaryDto.class))),
        @ApiResponse(responseCode = "400", description = "Invalid year/month or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot view another user's summary",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/summary/user/{userId}")
    public ResponseEntity<CashFlowSummaryDto> getCashFlowSummary(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Parameter(description = "Calendar year (1970-2100, defaults to current UTC year)", example = "2026")
            @RequestParam(required = false) Integer year,
            @Parameter(description = "Calendar month (1-12, defaults to current UTC month)", example = "8")
            @RequestParam(required = false) Integer month) {
        User user = requireUser(userId);

        LocalDate now = LocalDate.now(clock);
        int targetYear = (year != null) ? year : now.getYear();
        int targetMonth = (month != null) ? month : now.getMonthValue();
        validateSummaryPeriod(targetYear, targetMonth);

        log.info("Generating cash flow summary for userId={}, period={}-{}",
                userId, targetYear, String.format(Locale.ROOT, "%02d", targetMonth));
        CashFlowSummaryDto summary = incomeService.getCashFlowSummary(user, targetYear, targetMonth);
        if (summary != null) {
            log.info("Cash flow summary generated for userId={}: totalIncome={}, totalExpense={}, netSavings={}, savingsRate={}%",
                    userId, summary.totalIncome(), summary.totalExpense(), summary.netSavings(), summary.savingsRate());
        }
        return noStoreResponse(HttpStatus.OK, summary);
    }

    private User requireUser(Long userId) {
        userSecurity.validateUserAccess(userId);
        return userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private static void validateSummaryPeriod(int year, int month) {
        if (year < MIN_SUMMARY_YEAR || year > MAX_SUMMARY_YEAR) {
            throw new IllegalArgumentException(
                    "Year must be between " + MIN_SUMMARY_YEAR + " and " + MAX_SUMMARY_YEAR);
        }
        if (month < 1 || month > 12) {
            throw new IllegalArgumentException("Month must be between 1 and 12");
        }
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
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_LOG_SOURCE_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!Character.isISOControl(c)) {
                if (sb.length() >= MAX_LOG_SOURCE_LENGTH) {
                    sb.append("...");
                    break;
                }
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
