package com.example.expensetracker.infrastructure.lite.web;


import com.example.expensetracker.infrastructure.lite.template.LiteHtmlTemplates;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.service.category.CategoryService;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.service.IncomeService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Zero-JS {@code /lite} MVC controller for the authenticated dashboard, expenses,
 * incomes, and CSV export endpoints.
 */
@Slf4j
@Controller
@RequestMapping("/lite")
public class LiteLedgerController {

    private final LiteSessionHelper sessionHelper;
    private final LiteHtmlTemplates templates;
    private final LiteControllerSupport support;
    private final ExpenseService expenseService;
    private final IncomeService incomeService;
    private final CategoryService categoryService;
    private final Clock clock;

    @Autowired
    public LiteLedgerController(LiteSessionHelper sessionHelper,
                                LiteHtmlTemplates templates,
                                LiteControllerSupport support,
                                ExpenseService expenseService,
                                IncomeService incomeService,
                                CategoryService categoryService,
                                ObjectProvider<Clock> clockProvider) {
        this.sessionHelper = Objects.requireNonNull(sessionHelper, "sessionHelper must not be null");
        this.templates = Objects.requireNonNull(templates, "templates must not be null");
        this.support = Objects.requireNonNull(support, "support must not be null");
        this.expenseService = Objects.requireNonNull(expenseService, "expenseService must not be null");
        this.incomeService = Objects.requireNonNull(incomeService, "incomeService must not be null");
        this.categoryService = Objects.requireNonNull(categoryService, "categoryService must not be null");
        this.clock = clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC();
    }

    @GetMapping(value = "/dashboard", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String dashboard(@RequestParam(required = false) String msg,
                            @RequestParam(required = false) String err,
                            HttpServletRequest req,
                            HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectUnauthorized(req, res);
        }
        LiteWebSupport.applyNoStoreHeaders(res);
        String cur = user.getCurrency() != null ? user.getCurrency() : "INR";

        List<Expense> expenses = support.sortedExpenses(user);
        List<IncomeDto> incomes = new ArrayList<>(incomeService.getUserIncomes(user));
        incomes.sort(Comparator.comparing(IncomeDto::incomeDate, Comparator.nullsLast(Comparator.reverseOrder())));

        BigDecimal totalIn = incomes.stream()
                .filter(i -> LiteWebSupport.resolveLiteIncomeKind(i).countsTowardIncome())
                .map(i -> i.amount() != null ? i.amount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalReimbursed = incomes.stream()
                .filter(i -> LiteWebSupport.resolveLiteIncomeKind(i).offsetsExpenses())
                .map(i -> i.amount() != null ? i.amount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal grossOut = expenses.stream()
                .map(e -> e.getAmount() != null ? e.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalOut = grossOut.subtract(totalReimbursed).max(BigDecimal.ZERO);

        return templates.dashboardView(
                user, cur, totalIn.subtract(totalOut), totalIn, totalOut,
                LocalDate.now(clock).toString(), support.loadAllCategories(user), expenses, incomes, msg, err,
                sessionHelper.createCsrfToken(req)
        );
    }

    @PostMapping("/expenses")
    public String addExpense(@RequestParam String amount,
                             @RequestParam(defaultValue = "") String description,
                             @RequestParam(required = false) String date,
                             @RequestParam(required = false) Long categoryId,
                             HttpServletRequest req,
                             HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            BigDecimal amt = LiteWebSupport.parsePositiveAmount(amount, "Amount");
            LocalDate d = (date != null && !date.isBlank()) ? LocalDate.parse(date.trim()) : LocalDate.now(clock);
            Expense exp = new Expense();
            exp.setUser(user);
            exp.setAmount(amt);
            String cleanDesc = description.trim();
            exp.setDescription(cleanDesc.isEmpty() ? "Expense" : cleanDesc);
            exp.setExpenseDate(d);
            if (categoryId != null) {
                Category category = categoryService.getCategoryById(categoryId);
                if (category.getUser() != null && !Objects.equals(user.getId(), category.getUser().getId())) {
                    throw new AccessDeniedException("Category does not belong to your account");
                }
                exp.setCategory(category);
            }
            expenseService.createExpense(exp, user);
            return "redirect:/lite/dashboard?msg=Expense+saved";
        } catch (Exception ex) {
            log.warn("Lite addExpense failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not save expense."));
        }
    }

    /** Handles HTTP POST {@code /expenses/{id}/delete} to delete expense. */
    @PostMapping("/expenses/{id}/delete")
    public String deleteExpense(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            expenseService.deleteExpense(id, user);
            return "redirect:/lite/dashboard?msg=Expense+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteExpense failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not delete expense."));
        }
    }

    @PostMapping("/incomes")
    public String addIncome(@RequestParam String amount,
                            @RequestParam(defaultValue = "") String source,
                            @RequestParam(required = false) String date,
                            HttpServletRequest req,
                            HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            BigDecimal amt = LiteWebSupport.parsePositiveAmount(amount, "Amount");
            LocalDate d = (date != null && !date.isBlank()) ? LocalDate.parse(date.trim()) : LocalDate.now(clock);
            String cleanSource = source.trim();
            IncomeRequest inc = new IncomeRequest(amt, cleanSource.isEmpty() ? "Income" : cleanSource, null, d, Boolean.FALSE);
            incomeService.createIncome(inc, user);
            return "redirect:/lite/dashboard?msg=Income+saved";
        } catch (Exception ex) {
            log.warn("Lite addIncome failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not save income."));
        }
    }

    /** Handles HTTP POST {@code /incomes/{id}/delete} to delete income. */
    @PostMapping("/incomes/{id}/delete")
    public String deleteIncome(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            incomeService.deleteIncome(id, user);
            return "redirect:/lite/dashboard?msg=Income+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteIncome failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not delete income."));
        }
    }

    /** Handles HTTP GET {@code /export/csv} to export csv. */
    @GetMapping(value = "/export/csv", produces = "text/csv")
    public ResponseEntity<String> exportCsv(HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            support.clearStaleLiteCookieIfPresent(req, res);
            return ResponseEntity.status(HttpServletResponse.SC_FOUND)
                    .header(HttpHeaders.LOCATION, "/lite/login?err=Please+sign+in")
                    .build();
        }
        String csv = LiteWebSupport.buildExpensesCsv(support.sortedExpenses(user));
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().cachePrivate())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses-lite.csv\"")
                .body(csv);
    }
}
