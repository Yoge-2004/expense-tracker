package com.example.expensetracker.domain.income.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.income.dto.CashFlowSummaryDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.service.IncomeService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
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
@SecurityRequirement(name = "BearerAuth")
@Slf4j
@RestController
@RequestMapping("/api/incomes")
public class IncomeController implements IncomeApi {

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

    @Override
    @Operation(summary = "Create an income record")
    @ApiResponse(responseCode = "201", description = "Income record created")
    @RateLimited(key = "income-create", maxRequests = 30, message = "Too many income creation requests. Please try again in %d seconds.")
    @PostMapping("/user/{userId}")
    public ResponseEntity<IncomeDto> createIncome(
            @PathVariable Long userId,
            @Valid @RequestBody IncomeRequest request) {
        User user = requireUser(userId);
        log.info("Creating income for userId={}: amount={}, source={}, date={}, recurring={}",
                userId, request.amount(), sanitizeForLog(request.source()), request.incomeDate(), request.isRecurring());
        IncomeDto created = incomeService.createIncome(request, user);
        log.info("Income created with id={} for userId={}", created != null ? created.id() : null, userId);
        return HttpResponseSupport.noStoreStatus(HttpStatus.CREATED, created);
    }

    @Override
    @Operation(summary = "List user income records")
    @ApiResponse(responseCode = "200", description = "Income list returned")
    @GetMapping("/user/{userId}")
    public ResponseEntity<List<IncomeDto>> getUserIncomes(@PathVariable Long userId) {
        User user = requireUser(userId);
        log.debug("Fetching income list for userId={}", userId);
        List<IncomeDto> incomes = incomeService.getUserIncomes(user);
        List<IncomeDto> safeIncomes = incomes != null ? incomes : List.of();
        log.info("Fetched {} income records for userId={}", safeIncomes.size(), userId);
        return HttpResponseSupport.noStoreOk(safeIncomes);
    }

    @Override
    @Operation(summary = "Update an income record")
    @ApiResponse(responseCode = "200", description = "Income record updated")
    @RateLimited(key = "income-update", maxRequests = 30, message = "Too many income update requests. Please try again in %d seconds.")
    @PutMapping("/{incomeId}/user/{userId}")
    public ResponseEntity<IncomeDto> updateIncome(
            @PathVariable Long incomeId,
            @PathVariable Long userId,
            @Valid @RequestBody IncomeRequest request) {
        User user = requireUser(userId);
        log.info("Updating income id={} for userId={}: amount={}, source={}",
                incomeId, userId, request.amount(), sanitizeForLog(request.source()));
        IncomeDto updated = incomeService.updateIncome(incomeId, request, user);
        log.info("Income id={} updated for userId={}", incomeId, userId);
        return HttpResponseSupport.noStoreOk(updated);
    }

    @Override
    @Operation(summary = "Delete an income record")
    @ApiResponse(responseCode = "204", description = "Income record deleted")
    @RateLimited(key = "income-delete", maxRequests = 30, message = "Too many income deletion requests. Please try again in %d seconds.")
    @DeleteMapping("/{incomeId}/user/{userId}")
    public ResponseEntity<Void> deleteIncome(
            @PathVariable Long incomeId,
            @PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Deleting income id={} for userId={}", incomeId, userId);
        incomeService.deleteIncome(incomeId, user);
        log.info("Income id={} deleted for userId={}", incomeId, userId);
        return ResponseEntity.noContent().build();
    }

    @Override
    @Operation(summary = "Get monthly cash flow summary")
    @ApiResponse(responseCode = "200", description = "Cash flow summary returned")
    @GetMapping("/summary/user/{userId}")
    public ResponseEntity<CashFlowSummaryDto> getCashFlowSummary(
            @PathVariable Long userId,
            @RequestParam(required = false) Integer year,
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
        return HttpResponseSupport.noStoreOk(summary);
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
