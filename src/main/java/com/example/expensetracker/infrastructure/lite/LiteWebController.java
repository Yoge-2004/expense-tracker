package com.example.expensetracker.infrastructure.lite;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import com.example.expensetracker.domain.budget.dto.BudgetDto;
import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.budget.service.BudgetService;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.service.category.CategoryService;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.income.service.IncomeService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.service.recovery.PasswordResetService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.LoginAttemptGuard;

/**
 * Thin SOLID controller for Zero-JS HTML 4.01 Transitional mode ({@code /lite}).
 * Delegates cookie/JWT handling to {@link LiteSessionHelper} and HTML Text Block
 * rendering to {@link LiteHtmlTemplates}.
 */
@Slf4j
@Controller
@RequestMapping("/lite")
@RequiredArgsConstructor
public class LiteWebController {

    private final AuthenticationManager authenticationManager;
    private final LiteSessionHelper sessionHelper;
    private final LiteHtmlTemplates templates;
    private final UserProfileService userProfileService;
    private final UserRegistrationService userRegistrationService;
    private final PasswordResetService passwordResetService;
    private final ExpenseService expenseService;
    private final IncomeService incomeService;
    private final CategoryService categoryService;
    private final BudgetService budgetService;
    private final LoginAttemptGuard loginAttemptGuard;

    @GetMapping({"", "/"})
    public String root(HttpServletRequest req) {
        return sessionHelper.resolveUser(req).isPresent() ? "redirect:/lite/dashboard" : "redirect:/lite/login";
    }

    @GetMapping(value = "/login", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String loginPage(@RequestParam(required = false) String err,
                            @RequestParam(required = false) String msg) {
        return templates.loginView(msg, err);
    }

    @PostMapping("/login")
    public String doLogin(@RequestParam(defaultValue = "") String identifier,
                          @RequestParam(defaultValue = "") String password,
                          HttpServletRequest req,
                          HttpServletResponse res) {
        String id = identifier.trim();
        if (id.length() < 3 || password.length() < 8) {
            return "redirect:/lite/login?err=" + enc("Enter valid email/username and 8+ char password");
        }
        String canonicalLockKey = null;
        try {
            loginAttemptGuard.checkAllowed(id);
            if (!id.contains("@")) {
                canonicalLockKey = userProfileService.findByIdentifier(id)
                        .map(User::getEmail)
                        .filter(e -> e != null && !e.isBlank())
                        .orElse(null);
                if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                    loginAttemptGuard.checkAllowed(canonicalLockKey);
                }
            }
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(id, password));
            loginAttemptGuard.recordSuccess(id);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                loginAttemptGuard.recordSuccess(canonicalLockKey);
            }
            User user = auth.getPrincipal() instanceof CustomUserDetails cud
                    ? cud.getUser()
                    : userProfileService.findByIdentifier(id)
                            .or(() -> userProfileService.findByEmail(id))
                            .orElseThrow();
            sessionHelper.issueCookie(user, req, res);
            return "redirect:/lite/dashboard";
        } catch (com.example.expensetracker.infrastructure.exception.RateLimitExceededException ex) {
            return "redirect:/lite/login?err=" + enc(ex.getMessage());
        } catch (org.springframework.security.authentication.BadCredentialsException ex) {
            loginAttemptGuard.recordFailure(id);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                loginAttemptGuard.recordFailure(canonicalLockKey);
            }
            log.debug("Lite login failed for {}: {}", LoggingUtils.maskEmail(id), ex.getMessage());
            return "redirect:/lite/login?err=" + enc("Invalid credentials");
        } catch (Exception ex) {
            log.debug("Lite login failed for {}: {}", LoggingUtils.maskEmail(id), ex.getMessage());
            return "redirect:/lite/login?err=" + enc("Invalid credentials");
        }
    }

    @GetMapping(value = "/register", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String registerPage(@RequestParam(required = false) String err,
                               @RequestParam(required = false) String msg) {
        return templates.registerView(msg, err);
    }

    @PostMapping("/register")
    public String doRegister(@RequestParam(defaultValue = "") String name,
                             @RequestParam(defaultValue = "") String username,
                             @RequestParam(defaultValue = "") String email,
                             @RequestParam(defaultValue = "") String password,
                             @RequestParam(defaultValue = "INR") String currency,
                             HttpServletRequest req,
                             HttpServletResponse res) {
        String cleanName = name.trim();
        String cleanUser = username.trim();
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        if (cleanName.length() < 2 || cleanUser.length() < 3 || !cleanEmail.contains("@") || password.length() < 8) {
            return "redirect:/lite/register?err=" + enc("Fill all fields (password min 8 chars)");
        }
        try {
            User u = new User();
            u.setName(cleanName);
            u.setUsername(cleanUser);
            u.setEmail(cleanEmail);
            u.setPassword(password);
            u.setCurrency(currency.trim().toUpperCase(Locale.ROOT));
            User created = userRegistrationService.registerUser(u);
            sessionHelper.issueCookie(created, req, res);
            return "redirect:/lite/dashboard?msg=" + enc("Account created");
        } catch (Exception ex) {
            log.debug("Lite registration failed: {}", ex.getMessage());
            return "redirect:/lite/register?err=" + enc(safeErr(ex, "Could not create account. Verify inputs and try again."));
        }
    }

    @GetMapping(value = "/forgot-password", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String forgotPasswordPage(@RequestParam(required = false) String err,
                                     @RequestParam(required = false) String msg) {
        return templates.forgotPasswordView(msg, err);
    }

    @PostMapping("/forgot-password")
    public String doResetPassword(@RequestParam(defaultValue = "") String email,
                                  @RequestParam(defaultValue = "") String code,
                                  @RequestParam(defaultValue = "") String newPassword) {
        if (!email.contains("@") || code.trim().length() < 4 || newPassword.length() < 8) {
            return "redirect:/lite/forgot-password?err=" + enc("Enter valid email, OTP/PIN, and 8+ char password");
        }
        try {
            passwordResetService.resetPassword(email.trim(), code.trim(), newPassword);
            return "redirect:/lite/login?msg=" + enc("Password updated — sign in now");
        } catch (Exception ex) {
            log.debug("Lite password reset failed: {}", ex.getMessage());
            return "redirect:/lite/forgot-password?err=" + enc(safeErr(ex, "Could not reset password. Check verification code."));
        }
    }

    @PostMapping("/logout")
    public String doLogout(HttpServletRequest req, HttpServletResponse res) {
        sessionHelper.clearCookie(req, res);
        return "redirect:/lite/login?msg=Signed+out";
    }

    @GetMapping(value = "/dashboard", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String dashboard(@RequestParam(required = false) String msg,
                            @RequestParam(required = false) String err,
                            HttpServletRequest req,
                            HttpServletResponse res) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) {
            return redirectUnauthorized(res);
        }
        User user = opt.get();
        String cur = user.getCurrency() != null ? user.getCurrency() : "INR";

        List<Expense> expenses = new ArrayList<>(expenseService.getUserExpenses(user));
        expenses.sort(Comparator.comparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder())));

        List<IncomeDto> incomes = new ArrayList<>(incomeService.getUserIncomes(user));
        incomes.sort(Comparator.comparing(IncomeDto::incomeDate, Comparator.nullsLast(Comparator.reverseOrder())));

        BigDecimal totalIn = incomes.stream()
                .filter(i -> resolveLiteIncomeKind(i).countsTowardIncome())
                .map(i -> i.amount() != null ? i.amount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalReimbursed = incomes.stream()
                .filter(i -> resolveLiteIncomeKind(i).offsetsExpenses())
                .map(i -> i.amount() != null ? i.amount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal grossOut = expenses.stream()
                .map(e -> e.getAmount() != null ? e.getAmount() : BigDecimal.ZERO)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalOut = grossOut.subtract(totalReimbursed).max(BigDecimal.ZERO);

        return templates.dashboardView(
                user, cur, totalIn.subtract(totalOut), totalIn, totalOut,
                LocalDate.now().toString(), loadAllCategories(user), expenses, incomes, msg, err
        );
    }

    private static IncomeKind resolveLiteIncomeKind(IncomeDto dto) {
        if (dto == null) {
            return IncomeKind.OTHER;
        }
        try {
            IncomeKind parsed = IncomeRules.parseKind(dto.kind());
            if (parsed != null) {
                return parsed;
            }
        } catch (IllegalArgumentException _) {
            // Fall back to inferring from source label.
        }
        return IncomeRules.inferKind(dto.source());
    }

    @PostMapping("/expenses")
    public String addExpense(@RequestParam String amount,
                             @RequestParam(defaultValue = "") String description,
                             @RequestParam(required = false) String date,
                             @RequestParam(required = false) Long categoryId,
                             HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        User user = opt.get();
        try {
            BigDecimal amt = new BigDecimal(amount.trim());
            if (amt.compareTo(BigDecimal.ZERO) <= 0) throw new IllegalArgumentException("Amount must be positive");
            LocalDate d = (date != null && !date.isBlank()) ? LocalDate.parse(date.trim()) : LocalDate.now();
            Expense exp = new Expense();
            exp.setUser(user);
            exp.setAmount(amt);
            exp.setDescription(description.trim().isEmpty() ? "Expense" : description.trim());
            exp.setExpenseDate(d);
            if (categoryId != null) {
                Category category = categoryService.getCategoryById(categoryId);
                if (category.getUser() != null && !user.getId().equals(category.getUser().getId())) {
                    throw new org.springframework.security.access.AccessDeniedException("Category does not belong to your account");
                }
                exp.setCategory(category);
            }
            expenseService.createExpense(exp, user);
            return "redirect:/lite/dashboard?msg=Expense+saved";
        } catch (Exception ex) {
            log.warn("Lite addExpense failed: {}", ex.getMessage());
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not save expense."));
        }
    }

    @PostMapping("/expenses/{id}/delete")
    public String deleteExpense(@PathVariable Long id, HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            expenseService.deleteExpense(id, opt.get());
            return "redirect:/lite/dashboard?msg=Expense+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteExpense failed: {}", ex.getMessage());
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not delete expense."));
        }
    }

    @PostMapping("/incomes")
    public String addIncome(@RequestParam String amount,
                            @RequestParam(defaultValue = "") String source,
                            @RequestParam(required = false) String date,
                            HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            BigDecimal amt = new BigDecimal(amount.trim());
            if (amt.compareTo(BigDecimal.ZERO) <= 0) throw new IllegalArgumentException("Amount must be positive");
            LocalDate d = (date != null && !date.isBlank()) ? LocalDate.parse(date.trim()) : LocalDate.now();
            IncomeRequest inc = new IncomeRequest(amt, source.trim().isEmpty() ? "Income" : source.trim(), null, d, Boolean.FALSE);
            incomeService.createIncome(inc, opt.get());
            return "redirect:/lite/dashboard?msg=Income+saved";
        } catch (Exception ex) {
            log.warn("Lite addIncome failed: {}", ex.getMessage());
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not save income."));
        }
    }

    @PostMapping("/incomes/{id}/delete")
    public String deleteIncome(@PathVariable Long id, HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            incomeService.deleteIncome(id, opt.get());
            return "redirect:/lite/dashboard?msg=Income+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteIncome failed: {}", ex.getMessage());
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not delete income."));
        }
    }

    @GetMapping(value = "/budgets", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String budgetsPage(@RequestParam(required = false) String msg,
                              @RequestParam(required = false) String err,
                              HttpServletRequest req,
                              HttpServletResponse res) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return redirectUnauthorized(res);
        User user = opt.get();
        List<BudgetStatusDto> statuses = budgetService.getBudgetStatus(user.getId());
        return templates.budgetsView(user, loadAllCategories(user), statuses, msg, err);
    }

    @PostMapping("/budgets")
    public String saveBudget(@RequestParam Long categoryId,
                             @RequestParam String limitAmount,
                             @RequestParam(defaultValue = "MONTHLY") String period,
                             HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            BigDecimal limit = new BigDecimal(limitAmount.trim());
            budgetService.setBudget(opt.get().getId(), new BudgetDto(null, categoryId, limit, period, null, null, null));
            return "redirect:/lite/budgets?msg=Budget+saved";
        } catch (Exception ex) {
            log.warn("Lite saveBudget failed: {}", ex.getMessage());
            return "redirect:/lite/budgets?err=" + enc(safeErr(ex, "Could not save budget."));
        }
    }

    @PostMapping("/budgets/{id}/delete")
    public String deleteBudget(@PathVariable Long id, HttpServletRequest req) {
        if (sessionHelper.resolveUser(req).isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            budgetService.deleteBudgetById(id);
            return "redirect:/lite/budgets?msg=Budget+removed";
        } catch (Exception ex) {
            log.warn("Lite deleteBudget failed: {}", ex.getMessage());
            return "redirect:/lite/budgets?err=" + enc(safeErr(ex, "Could not remove budget."));
        }
    }

    @GetMapping(value = "/categories", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String categoriesPage(@RequestParam(required = false) String msg,
                                 @RequestParam(required = false) String err,
                                 HttpServletRequest req,
                                 HttpServletResponse res) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return redirectUnauthorized(res);
        User user = opt.get();
        return templates.categoriesView(user, categoryService.getGlobalCategories(), categoryService.getUserCategories(user), msg, err);
    }

    @PostMapping("/categories")
    public String addCategory(@RequestParam String name, HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            categoryService.createCategory(name.trim(), opt.get());
            return "redirect:/lite/categories?msg=Category+created";
        } catch (Exception ex) {
            log.warn("Lite addCategory failed: {}", ex.getMessage());
            return "redirect:/lite/categories?err=" + enc(safeErr(ex, "Could not add category."));
        }
    }

    @PostMapping("/categories/{id}/delete")
    public String deleteCategory(@PathVariable Long id, HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            categoryService.deleteCategory(id, opt.get());
            return "redirect:/lite/categories?msg=Category+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteCategory failed: {}", ex.getMessage());
            return "redirect:/lite/categories?err=" + enc(safeErr(ex, "Could not delete category."));
        }
    }

    @GetMapping(value = "/profile", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String profilePage(@RequestParam(required = false) String msg,
                              @RequestParam(required = false) String err,
                              HttpServletRequest req,
                              HttpServletResponse res) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return redirectUnauthorized(res);
        return templates.profileView(opt.get(), msg, err);
    }

    @PostMapping("/profile")
    public String updateProfile(@RequestParam String name,
                                @RequestParam String currency,
                                HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) return "redirect:/lite/login?err=Please+sign+in";
        try {
            User user = opt.get();
            userProfileService.updateName(user.getId(), name.trim());
            userProfileService.updateCurrency(user.getId(), currency.trim().toUpperCase(Locale.ROOT));
            return "redirect:/lite/profile?msg=Profile+updated";
        } catch (Exception ex) {
            log.warn("Lite updateProfile failed: {}", ex.getMessage());
            return "redirect:/lite/profile?err=" + enc(safeErr(ex, "Could not update profile."));
        }
    }

    @GetMapping(value = "/export/csv", produces = "text/csv")
    public ResponseEntity<String> exportCsv(HttpServletRequest req) {
        Optional<User> opt = sessionHelper.resolveUser(req);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpServletResponse.SC_FOUND)
                    .header(HttpHeaders.LOCATION, "/lite/login?err=Please+sign+in")
                    .build();
        }
        List<Expense> expenses = expenseService.getUserExpenses(opt.get());
        StringBuilder csv = new StringBuilder("Date,Category,Amount,Description\n");
        for (Expense e : expenses) {
            String cat = e.getCategory() != null ? e.getCategory().getName() : "Uncategorized";
            String desc = e.getDescription() != null ? e.getDescription() : "";
            csv.append(e.getExpenseDate() != null ? e.getExpenseDate() : "").append(',')
               .append(csvCell(cat)).append(',')
               .append(e.getAmount() != null ? e.getAmount().toPlainString() : "0").append(',')
               .append(csvCell(desc)).append('\n');
        }
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses-lite.csv\"")
                .body(csv.toString());
    }

    private List<Category> loadAllCategories(User user) {
        List<Category> cats = new ArrayList<>();
        cats.addAll(categoryService.getGlobalCategories());
        cats.addAll(categoryService.getUserCategories(user));
        return cats;
    }

    private static String redirectUnauthorized(HttpServletResponse res) {
        res.setStatus(HttpServletResponse.SC_FOUND);
        res.setHeader(HttpHeaders.LOCATION, "/lite/login?err=Please+sign+in");
        return "";
    }

    private static String csvCell(String raw) {
        String safe = raw != null ? raw : "";
        if (!safe.isEmpty()) {
            char first = safe.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r') {
                safe = "'" + safe;
            }
        }
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }

    private static String enc(String s) {
        return URLEncoder.encode(s != null ? s : "Error", StandardCharsets.UTF_8);
    }

    private static String safeErr(Exception ex, String fallback) {
        if (ex instanceof IllegalArgumentException
                || ex instanceof java.time.format.DateTimeParseException
                || ex instanceof org.springframework.security.access.AccessDeniedException
                || ex instanceof java.util.NoSuchElementException) {
            String msg = ex.getMessage();
            if (msg != null && !msg.isBlank() && msg.length() <= 140
                    && !msg.toLowerCase(Locale.ROOT).contains("sql")
                    && !msg.toLowerCase(Locale.ROOT).contains("exception")) {
                return msg;
            }
        }
        return fallback;
    }
}
