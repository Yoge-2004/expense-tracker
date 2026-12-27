package com.example.expensetracker.infrastructure.lite;


import com.example.expensetracker.infrastructure.lite.template.LiteHtmlTemplates;
import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LiteHtmlTemplatesTest {

    private final LiteHtmlTemplates templates = new LiteHtmlTemplates();

    private static User sampleUser() {
        User u = new User();
        u.setId(1L);
        u.setName("Asha <script>alert(1)</script>");
        u.setEmail("asha@example.com");
        u.setCurrency("INR");
        u.setRole(Role.ROLE_USER);
        return u;
    }

    @Test
    void authViewsUseAuthCardCleanCopyAndZeroLegacyTableBorders() {
        String login = templates.loginView("Signed out", null);
        assertTrue(login.contains("class=\"card auth-card\""));
        assertTrue(login.contains("value=\"Sign in\""));
        assertTrue(login.contains("prefers-color-scheme: light"));
        assertTrue(login.contains("tabular-nums"));
        assertTrue(login.contains("Signed out"));
        assertFalse(login.contains("border=\"1\""));

        String register = templates.registerView(null, "Email taken", true);
        assertTrue(register.contains("name=\"otp\""));
        assertTrue(register.contains("value=\"Create account\""));
        assertTrue(register.contains("Email taken"));

        String forgot = templates.forgotPasswordView(null, null);
        assertTrue(forgot.contains("action=\"/lite/forgot-password\""));
        assertTrue(forgot.contains("value=\"Reset password\""));
    }

    @Test
    void dashboardUsesSummaryGridActiveNavAriaCurrentEscapingAndActionableEmptyStates() {
        User user = sampleUser();
        String emptyHtml = templates.dashboardView(
                user, "INR", BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO,
                "2026-12-25", List.of(), List.of(), List.of(), null, null, "csrf-123"
        );
        assertTrue(emptyHtml.contains("class=\"summary-grid\""));
        assertTrue(emptyHtml.contains("href=\"/lite/dashboard\" class=\"active\" aria-current=\"page\""));
        assertTrue(emptyHtml.contains("No expenses yet — use the form above to record your first one."));
        assertTrue(emptyHtml.contains("No incomes yet — use the form above to record your first one."));
        assertTrue(emptyHtml.contains("value=\"csrf-123\""));
        assertFalse(emptyHtml.contains("<script>alert(1)</script>"));
        assertTrue(emptyHtml.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
        assertFalse(emptyHtml.contains("border=\"1\""));

        Category cat = new Category();
        cat.setId(7L);
        cat.setName("Food");
        Expense exp = new Expense();
        exp.setId(9L);
        exp.setCategory(cat);
        exp.setDescription("Lunch");
        exp.setAmount(new BigDecimal("250.00"));
        exp.setExpenseDate(LocalDate.of(2026, 12, 25));

        IncomeDto inc = new IncomeDto(
                5L, new BigDecimal("5000.00"), "Salary", "Monthly pay",
                LocalDate.of(2026, 12, 1), false, null, null, null, null, "SALARY", null, null
        );

        String filledHtml = templates.dashboardView(
                user, "INR", new BigDecimal("4750.00"), new BigDecimal("5000.00"), new BigDecimal("250.00"),
                "2026-12-25", List.of(cat), List.of(exp), List.of(inc), null, null, "csrf-abc"
        );
        assertTrue(filledHtml.contains("class=\"num outflow\">250.00</td>"));
        assertTrue(filledHtml.contains("class=\"num inflow\">5000.00</td>"));
        assertTrue(filledHtml.contains("class=\"btn-quiet\" value=\"Delete\""));
        assertFalse(filledHtml.contains("value=\"X\""));
    }

    @Test
    void secondaryViewsRenderCleanTablesAndAriaCurrentNav() {
        User user = sampleUser();
        BudgetStatusDto status = new BudgetStatusDto(
                3L, 7L, "Food", new BigDecimal("1000.00"), new BigDecimal("400.00"),
                40.0, "MONTHLY", null, LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)
        );
        String budgets = templates.budgetsView(user, List.of(), List.of(status), null, null, "t1");
        assertTrue(budgets.contains("href=\"/lite/budgets\" class=\"active\" aria-current=\"page\""));
        assertTrue(budgets.contains("class=\"num\">40.0%</td>"));
        assertFalse(budgets.contains("border=\"1\""));

        Category custom = new Category();
        custom.setId(11L);
        custom.setName("Travel");
        String cats = templates.categoriesView(user, List.of(), List.of(custom), null, null, "t2");
        assertTrue(cats.contains("href=\"/lite/categories\" class=\"active\" aria-current=\"page\""));
        assertTrue(cats.contains("class=\"btn-quiet\" value=\"Delete\""));
        assertFalse(cats.contains("border=\"1\""));

        String profile = templates.profileView(user, "Saved", null, "t3");
        assertTrue(profile.contains("href=\"/lite/profile\" class=\"active\" aria-current=\"page\""));
        assertTrue(profile.contains("class=\"card auth-card\""));
        assertTrue(profile.contains("value=\"Save profile\""));
    }
}
