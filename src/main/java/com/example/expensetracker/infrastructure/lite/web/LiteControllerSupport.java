package com.example.expensetracker.infrastructure.lite.web;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.service.category.CategoryService;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * Shared session-redirect and ledger-query helper for Zero-JS {@code /lite} MVC controllers.
 */
@Component
public final class LiteControllerSupport {

    private final LiteSessionHelper sessionHelper;
    private final ExpenseService expenseService;
    private final CategoryService categoryService;

    LiteControllerSupport(LiteSessionHelper sessionHelper,
                          ExpenseService expenseService,
                          CategoryService categoryService) {
        this.sessionHelper = Objects.requireNonNull(sessionHelper, "sessionHelper must not be null");
        this.expenseService = Objects.requireNonNull(expenseService, "expenseService must not be null");
        this.categoryService = Objects.requireNonNull(categoryService, "categoryService must not be null");
    }

    List<Expense> sortedExpenses(User user) {
        List<Expense> expenses = new ArrayList<>(expenseService.getUserExpenses(user));
        expenses.sort(Comparator.comparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder())));
        return expenses;
    }

    List<Category> loadAllCategories(User user) {
        List<Category> cats = new ArrayList<>();
        cats.addAll(categoryService.getGlobalCategories());
        cats.addAll(categoryService.getUserCategories(user));
        return cats;
    }

    String redirectUnauthorized(HttpServletRequest req, HttpServletResponse res) {
        clearStaleLiteCookieIfPresent(req, res);
        res.setStatus(HttpServletResponse.SC_FOUND);
        res.setHeader("Location", "/lite/login?err=Please+sign+in");
        return "";
    }

    String redirectLoginPost(HttpServletRequest req, HttpServletResponse res) {
        clearStaleLiteCookieIfPresent(req, res);
        return "redirect:/lite/login?err=Please+sign+in";
    }

    void clearStaleLiteCookieIfPresent(HttpServletRequest req, HttpServletResponse res) {
        if (BrowserSessionCookieService.extractCookie(req, LiteSessionHelper.LITE_COOKIE) != null) {
            sessionHelper.clearCookie(req, res);
        }
    }
}
