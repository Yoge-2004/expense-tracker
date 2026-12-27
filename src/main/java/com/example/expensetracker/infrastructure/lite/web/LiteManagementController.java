package com.example.expensetracker.infrastructure.lite.web;


import com.example.expensetracker.infrastructure.lite.template.LiteHtmlTemplates;
import com.example.expensetracker.domain.budget.dto.BudgetDto;
import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.budget.service.BudgetService;
import com.example.expensetracker.domain.expense.service.category.CategoryService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Zero-JS {@code /lite} MVC controller for budgets, custom categories, and user profile management.
 */
@Slf4j
@Controller
@RequestMapping("/lite")
public class LiteManagementController {

    private final LiteSessionHelper sessionHelper;
    private final LiteHtmlTemplates templates;
    private final LiteControllerSupport support;
    private final BudgetService budgetService;
    private final CategoryService categoryService;
    private final UserProfileService userProfileService;

    @Autowired
    public LiteManagementController(LiteSessionHelper sessionHelper,
                                    LiteHtmlTemplates templates,
                                    LiteControllerSupport support,
                                    BudgetService budgetService,
                                    CategoryService categoryService,
                                    UserProfileService userProfileService) {
        this.sessionHelper = Objects.requireNonNull(sessionHelper, "sessionHelper must not be null");
        this.templates = Objects.requireNonNull(templates, "templates must not be null");
        this.support = Objects.requireNonNull(support, "support must not be null");
        this.budgetService = Objects.requireNonNull(budgetService, "budgetService must not be null");
        this.categoryService = Objects.requireNonNull(categoryService, "categoryService must not be null");
        this.userProfileService = Objects.requireNonNull(userProfileService, "userProfileService must not be null");
    }

    @GetMapping(value = "/budgets", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String budgetsPage(@RequestParam(required = false) String msg,
                              @RequestParam(required = false) String err,
                              HttpServletRequest req,
                              HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectUnauthorized(req, res);
        }
        LiteWebSupport.applyNoStoreHeaders(res);
        List<BudgetStatusDto> statuses = budgetService.getBudgetStatus(user.getId());
        return templates.budgetsView(
                user, support.loadAllCategories(user), statuses, msg, err, sessionHelper.createCsrfToken(req));
    }

    @PostMapping("/budgets")
    public String saveBudget(@RequestParam Long categoryId,
                             @RequestParam String limitAmount,
                             @RequestParam(defaultValue = "MONTHLY") String period,
                             HttpServletRequest req,
                             HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            BigDecimal limit = LiteWebSupport.parsePositiveAmount(limitAmount, "Budget limit");
            String normalizedPeriod = period.trim().isEmpty() ? "MONTHLY" : period.trim().toUpperCase(Locale.ROOT);
            budgetService.setBudget(user.getId(), new BudgetDto(null, categoryId, limit, normalizedPeriod, null, null, null));
            return "redirect:/lite/budgets?msg=Budget+saved";
        } catch (Exception ex) {
            log.warn("Lite saveBudget failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/budgets?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not save budget."));
        }
    }

    /** Handles HTTP POST {@code /budgets/{id}/delete} to delete budget. */
    @PostMapping("/budgets/{id}/delete")
    public String deleteBudget(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            budgetService.deleteBudgetByIdForUser(id, user.getId());
            return "redirect:/lite/budgets?msg=Budget+removed";
        } catch (Exception ex) {
            log.warn("Lite deleteBudget failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/budgets?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not remove budget."));
        }
    }

    @GetMapping(value = "/categories", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String categoriesPage(@RequestParam(required = false) String msg,
                                 @RequestParam(required = false) String err,
                                 HttpServletRequest req,
                                 HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectUnauthorized(req, res);
        }
        LiteWebSupport.applyNoStoreHeaders(res);
        return templates.categoriesView(
                user,
                categoryService.getGlobalCategories(),
                categoryService.getUserCategories(user),
                msg,
                err,
                sessionHelper.createCsrfToken(req));
    }

    /** Handles HTTP POST {@code /categories} to add category. */
    @PostMapping("/categories")
    public String addCategory(@RequestParam String name, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            categoryService.createCategory(name.trim(), user);
            return "redirect:/lite/categories?msg=Category+created";
        } catch (Exception ex) {
            log.warn("Lite addCategory failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/categories?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not add category."));
        }
    }

    /** Handles HTTP POST {@code /categories/{id}/delete} to delete category. */
    @PostMapping("/categories/{id}/delete")
    public String deleteCategory(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            categoryService.deleteCategory(id, user);
            return "redirect:/lite/categories?msg=Category+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteCategory failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/categories?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not delete category."));
        }
    }

    @GetMapping(value = "/profile", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String profilePage(@RequestParam(required = false) String msg,
                              @RequestParam(required = false) String err,
                              HttpServletRequest req,
                              HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectUnauthorized(req, res);
        }
        LiteWebSupport.applyNoStoreHeaders(res);
        return templates.profileView(user, msg, err, sessionHelper.createCsrfToken(req));
    }

    @PostMapping("/profile")
    public String updateProfile(@RequestParam String name,
                                @RequestParam String currency,
                                HttpServletRequest req,
                                HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return support.redirectLoginPost(req, res);
        }
        try {
            userProfileService.updateNameAndCurrency(user.getId(), name.trim(), LiteWebSupport.normalizeCurrency(currency));
            return "redirect:/lite/profile?msg=Profile+updated";
        } catch (Exception ex) {
            log.warn("Lite updateProfile failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/profile?err=" + LiteWebSupport.enc(LiteWebSupport.safeErr(ex, "Could not update profile."));
        }
    }
}
