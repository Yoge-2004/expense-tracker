package com.example.expensetracker.infrastructure.lite.template;

import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.model.User;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;

/**
 * Facade component for HTML 4.01 Transitional template rendering in {@code /lite} mode.
 * Delegates page chrome to {@link LitePageShell}, auth views to {@link LiteAuthTemplates},
 * dashboard markup to {@link LiteDashboardTemplates}, and management views to
 * {@link LiteManagementTemplates}.
 */
@Component
public class LiteHtmlTemplates {

    /** Wraps inner HTML body inside the responsive dark/light Lite page shell. */
    public String wrapPage(String title, String body) {
        return LitePageShell.wrapPage(title, body);
    }

    /** Renders optional error and success flash banners. */
    public String flash(String msg, String err) {
        return LitePageShell.flash(msg, err);
    }

    /** Renders the top navigation bar with active link highlighting and logout CSRF form. */
    public String navBar(User user, String active, String csrfToken) {
        return LitePageShell.navBar(user, active, csrfToken);
    }

    /** Renders the Zero-JS sign-in view. */
    public String loginView(String msg, String err) {
        return LiteAuthTemplates.loginView(msg, err);
    }

    /** Renders the Zero-JS registration view with email verification disabled. */
    public String registerView(String msg, String err) {
        return LiteAuthTemplates.registerView(msg, err, false);
    }

    /** Renders the Zero-JS registration view with optional email OTP verification field. */
    public String registerView(String msg, String err, boolean emailVerificationEnabled) {
        return LiteAuthTemplates.registerView(msg, err, emailVerificationEnabled);
    }

    /** Renders the Zero-JS password reset view. */
    public String forgotPasswordView(String msg, String err) {
        return LiteAuthTemplates.forgotPasswordView(msg, err);
    }

    /** Renders the Zero-JS dashboard summary, quick-entry forms, and recent tables. */
    public String dashboardView(User user, String cur, BigDecimal net, BigDecimal totalIn, BigDecimal totalOut,
                                String today, List<Category> categories, List<Expense> expenses,
                                List<IncomeDto> incomes, String msg, String err, String csrfToken) {
        return LiteDashboardTemplates.dashboardView(
                user, cur, net, totalIn, totalOut, today, categories, expenses, incomes, msg, err, csrfToken);
    }

    /** Renders the Zero-JS budgets management view. */
    public String budgetsView(User user, List<Category> categories, List<BudgetStatusDto> statuses,
                              String msg, String err, String csrfToken) {
        return LiteManagementTemplates.budgetsView(user, categories, statuses, msg, err, csrfToken);
    }

    /** Renders the Zero-JS custom categories management view. */
    public String categoriesView(User user, List<Category> globalCats, List<Category> userCats,
                                 String msg, String err, String csrfToken) {
        return LiteManagementTemplates.categoriesView(user, globalCats, userCats, msg, err, csrfToken);
    }

    /** Renders the Zero-JS user profile settings view. */
    public String profileView(User user, String msg, String err, String csrfToken) {
        return LiteManagementTemplates.profileView(user, msg, err, csrfToken);
    }

    /** HTML-escapes a nullable string safely. */
    public static String esc(String s) {
        return LitePageShell.esc(s);
    }
}
