package com.example.expensetracker.infrastructure.lite;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Objects;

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
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.service.recovery.PasswordResetService;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptGuard;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;

/**
 * Thin SOLID controller for Zero-JS HTML 4.01 Transitional mode ({@code /lite}).
 * Delegates cookie/JWT handling to {@link LiteSessionHelper} and HTML Text Block
 * rendering to {@link LiteHtmlTemplates}.
 */
@Slf4j
@Controller
@RequestMapping("/lite")
public class LiteWebController {

    private static final int MAX_PASSWORD_BYTES = 72;
    private static final int MAX_AMOUNT_SCALE = 4;
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("1000000000000");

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
    private final Clock clock;

    @Value("${app.auth.email-verification-enabled:false}")
    private boolean emailVerificationEnabled;

    @Autowired
    public LiteWebController(AuthenticationManager authenticationManager,
                             LiteSessionHelper sessionHelper,
                             LiteHtmlTemplates templates,
                             UserProfileService userProfileService,
                             UserRegistrationService userRegistrationService,
                             PasswordResetService passwordResetService,
                             ExpenseService expenseService,
                             IncomeService incomeService,
                             CategoryService categoryService,
                             BudgetService budgetService,
                             LoginAttemptGuard loginAttemptGuard,
                             ObjectProvider<Clock> clockProvider) {
        this.authenticationManager = Objects.requireNonNull(authenticationManager, "authenticationManager must not be null");
        this.sessionHelper = Objects.requireNonNull(sessionHelper, "sessionHelper must not be null");
        this.templates = Objects.requireNonNull(templates, "templates must not be null");
        this.userProfileService = Objects.requireNonNull(userProfileService, "userProfileService must not be null");
        this.userRegistrationService = Objects.requireNonNull(userRegistrationService, "userRegistrationService must not be null");
        this.passwordResetService = Objects.requireNonNull(passwordResetService, "passwordResetService must not be null");
        this.expenseService = Objects.requireNonNull(expenseService, "expenseService must not be null");
        this.incomeService = Objects.requireNonNull(incomeService, "incomeService must not be null");
        this.categoryService = Objects.requireNonNull(categoryService, "categoryService must not be null");
        this.budgetService = Objects.requireNonNull(budgetService, "budgetService must not be null");
        this.loginAttemptGuard = Objects.requireNonNull(loginAttemptGuard, "loginAttemptGuard must not be null");
        this.clock = clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC();
    }

    /** Handles HTTP GET requests to root. */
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
    @RateLimited(key = "lite-auth-login", message = "Too many login attempts. Please try again in %d seconds.")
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
            loginAttemptGuard.checkAllowed(id, req);
            if (!id.contains("@")) {
                canonicalLockKey = userProfileService.findByIdentifier(id)
                        .map(User::getEmail)
                        .filter(e -> !e.isBlank())
                        .orElse(null);
                if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                    loginAttemptGuard.checkAllowed(canonicalLockKey, req);
                }
            }
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(id, password));
            loginAttemptGuard.recordSuccess(id, req);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                loginAttemptGuard.recordSuccess(canonicalLockKey, req);
            }
            User user = auth.getPrincipal() instanceof CustomUserDetails cud
                    ? cud.getUser()
                    : userProfileService.findByIdentifier(id)
                            .or(() -> userProfileService.findByEmail(id))
                            .orElseThrow(() -> new BadCredentialsException("Account not found"));
            sessionHelper.issueCookie(user, req, res);
            return "redirect:/lite/dashboard";
        } catch (RateLimitExceededException ex) {
            return "redirect:/lite/login?err=" + enc(ex.getMessage());
        } catch (BadCredentialsException ex) {
            loginAttemptGuard.recordFailure(id, req);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                loginAttemptGuard.recordFailure(canonicalLockKey, req);
            }
            log.debug("Lite login failed (bad credentials) for {}: {}", LoggingUtils.maskEmail(id), LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/login?err=" + enc("Invalid credentials");
        } catch (Exception ex) {
            log.debug("Lite login failed (unexpected error) for {}: {}", LoggingUtils.maskEmail(id), LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/login?err=" + enc("Invalid credentials");
        }
    }

    @GetMapping(value = "/register", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String registerPage(@RequestParam(required = false) String err,
                               @RequestParam(required = false) String msg) {
        return templates.registerView(msg, err, emailVerificationEnabled);
    }

    @PostMapping("/register")
    @RateLimited(key = "lite-auth-register", message = "Too many registration attempts. Please try again in %d seconds.")
    public String doRegister(@RequestParam(defaultValue = "") String name,
                             @RequestParam(defaultValue = "") String username,
                             @RequestParam(defaultValue = "") String email,
                             @RequestParam(defaultValue = "") String password,
                             @RequestParam(defaultValue = "") String otp,
                             @RequestParam(defaultValue = "INR") String currency,
                             HttpServletRequest req,
                             HttpServletResponse res) {
        String cleanName = name.trim();
        String cleanUser = username.trim();
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        if (cleanName.length() < 2 || cleanUser.length() < 3 || !cleanEmail.contains("@") || password.length() < 8) {
            return "redirect:/lite/register?err=" + enc("Fill all fields (password min 8 chars)");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            return "redirect:/lite/register?err=" + enc("Password must not exceed 72 UTF-8 bytes");
        }
        try {
            boolean hasOtp = otp != null && !otp.isBlank();
            if (emailVerificationEnabled || hasOtp) {
                passwordResetService.verifySignupOtp(cleanEmail, otp != null ? otp.trim() : "");
            }
            User u = new User();
            u.setName(cleanName);
            u.setUsername(cleanUser);
            u.setEmail(cleanEmail);
            u.setPassword(password);
            u.setCurrency(normalizeCurrency(currency));
            User created = userRegistrationService.registerUser(u);
            sessionHelper.issueCookie(created, req, res);
            return "redirect:/lite/dashboard?msg=" + enc("Account created");
        } catch (Exception ex) {
            log.debug("Lite registration failed: {}", LoggingUtils.sanitize(ex.getMessage()));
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
    @RateLimited(key = "lite-auth-reset-password", maxRequests = 5, windowSeconds = 600, message = "Too many password reset attempts. Please try again in %d seconds.")
    public String doResetPassword(@RequestParam(defaultValue = "") String email,
                                  @RequestParam(defaultValue = "") String code,
                                  @RequestParam(defaultValue = "") String newPassword) {
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        String cleanCode = code.trim();
        if (!cleanEmail.contains("@") || cleanCode.length() < 4 || newPassword.length() < 8) {
            return "redirect:/lite/forgot-password?err=" + enc("Enter valid email, OTP/PIN, and 8+ char password");
        }
        if (newPassword.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES) {
            return "redirect:/lite/forgot-password?err=" + enc("Password must not exceed 72 UTF-8 bytes");
        }
        try {
            passwordResetService.resetPassword(cleanEmail, cleanCode, newPassword);
            return "redirect:/lite/login?msg=" + enc("Password updated — sign in now");
        } catch (Exception ex) {
            log.debug("Lite password reset failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/forgot-password?err=" + enc(safeErr(ex, "Could not reset password. Check verification code."));
        }
    }

    /** Handles HTTP POST {@code /logout} to do logout. */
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
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectUnauthorized(req, res);
        }
        applyNoStoreHeaders(res);
        String cur = user.getCurrency() != null ? user.getCurrency() : "INR";

        List<Expense> expenses = sortedExpenses(user);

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
                LocalDate.now(clock).toString(), loadAllCategories(user), expenses, incomes, msg, err,
                sessionHelper.createCsrfToken(req)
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
                             HttpServletRequest req,
                             HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            BigDecimal amt = parsePositiveAmount(amount, "Amount");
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
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not save expense."));
        }
    }

    /** Handles HTTP POST {@code /expenses/{id}/delete} to delete expense. */
    @PostMapping("/expenses/{id}/delete")
    public String deleteExpense(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            expenseService.deleteExpense(id, user);
            return "redirect:/lite/dashboard?msg=Expense+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteExpense failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not delete expense."));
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
            return redirectLoginPost(req, res);
        }
        try {
            BigDecimal amt = parsePositiveAmount(amount, "Amount");
            LocalDate d = (date != null && !date.isBlank()) ? LocalDate.parse(date.trim()) : LocalDate.now(clock);
            String cleanSource = source.trim();
            IncomeRequest inc = new IncomeRequest(amt, cleanSource.isEmpty() ? "Income" : cleanSource, null, d, Boolean.FALSE);
            incomeService.createIncome(inc, user);
            return "redirect:/lite/dashboard?msg=Income+saved";
        } catch (Exception ex) {
            log.warn("Lite addIncome failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not save income."));
        }
    }

    /** Handles HTTP POST {@code /incomes/{id}/delete} to delete income. */
    @PostMapping("/incomes/{id}/delete")
    public String deleteIncome(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            incomeService.deleteIncome(id, user);
            return "redirect:/lite/dashboard?msg=Income+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteIncome failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/dashboard?err=" + enc(safeErr(ex, "Could not delete income."));
        }
    }

    @GetMapping(value = "/budgets", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String budgetsPage(@RequestParam(required = false) String msg,
                              @RequestParam(required = false) String err,
                              HttpServletRequest req,
                              HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectUnauthorized(req, res);
        }
        applyNoStoreHeaders(res);
        List<BudgetStatusDto> statuses = budgetService.getBudgetStatus(user.getId());
        return templates.budgetsView(
                user, loadAllCategories(user), statuses, msg, err, sessionHelper.createCsrfToken(req));
    }

    @PostMapping("/budgets")
    public String saveBudget(@RequestParam Long categoryId,
                             @RequestParam String limitAmount,
                             @RequestParam(defaultValue = "MONTHLY") String period,
                             HttpServletRequest req,
                             HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            BigDecimal limit = parsePositiveAmount(limitAmount, "Budget limit");
            String normalizedPeriod = period.trim().isEmpty() ? "MONTHLY" : period.trim().toUpperCase(Locale.ROOT);
            budgetService.setBudget(user.getId(), new BudgetDto(null, categoryId, limit, normalizedPeriod, null, null, null));
            return "redirect:/lite/budgets?msg=Budget+saved";
        } catch (Exception ex) {
            log.warn("Lite saveBudget failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/budgets?err=" + enc(safeErr(ex, "Could not save budget."));
        }
    }

    /** Handles HTTP POST {@code /budgets/{id}/delete} to delete budget. */
    @PostMapping("/budgets/{id}/delete")
    public String deleteBudget(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            budgetService.deleteBudgetByIdForUser(id, user.getId());
            return "redirect:/lite/budgets?msg=Budget+removed";
        } catch (Exception ex) {
            log.warn("Lite deleteBudget failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/budgets?err=" + enc(safeErr(ex, "Could not remove budget."));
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
            return redirectUnauthorized(req, res);
        }
        applyNoStoreHeaders(res);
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
            return redirectLoginPost(req, res);
        }
        try {
            categoryService.createCategory(name.trim(), user);
            return "redirect:/lite/categories?msg=Category+created";
        } catch (Exception ex) {
            log.warn("Lite addCategory failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/categories?err=" + enc(safeErr(ex, "Could not add category."));
        }
    }

    /** Handles HTTP POST {@code /categories/{id}/delete} to delete category. */
    @PostMapping("/categories/{id}/delete")
    public String deleteCategory(@PathVariable Long id, HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            categoryService.deleteCategory(id, user);
            return "redirect:/lite/categories?msg=Category+deleted";
        } catch (Exception ex) {
            log.warn("Lite deleteCategory failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/categories?err=" + enc(safeErr(ex, "Could not delete category."));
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
            return redirectUnauthorized(req, res);
        }
        applyNoStoreHeaders(res);
        return templates.profileView(user, msg, err, sessionHelper.createCsrfToken(req));
    }

    @PostMapping("/profile")
    public String updateProfile(@RequestParam String name,
                                @RequestParam String currency,
                                HttpServletRequest req,
                                HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            return redirectLoginPost(req, res);
        }
        try {
            userProfileService.updateNameAndCurrency(user.getId(), name.trim(), normalizeCurrency(currency));
            return "redirect:/lite/profile?msg=Profile+updated";
        } catch (Exception ex) {
            log.warn("Lite updateProfile failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/profile?err=" + enc(safeErr(ex, "Could not update profile."));
        }
    }

    /** Handles HTTP GET {@code /export/csv} to export csv. */
    @GetMapping(value = "/export/csv", produces = "text/csv")
    public ResponseEntity<String> exportCsv(HttpServletRequest req, HttpServletResponse res) {
        User user = sessionHelper.resolveUser(req).orElse(null);
        if (user == null) {
            clearStaleLiteCookieIfPresent(req, res);
            return ResponseEntity.status(HttpServletResponse.SC_FOUND)
                    .header(HttpHeaders.LOCATION, "/lite/login?err=Please+sign+in")
                    .build();
        }
        List<Expense> expenses = sortedExpenses(user);
        StringBuilder csv = new StringBuilder(Math.max(128, expenses.size() * 64));
        csv.append("Date,Category,Amount,Description\n");
        for (Expense e : expenses) {
            String cat = e.getCategory() != null ? e.getCategory().getName() : "Uncategorized";
            String desc = e.getDescription() != null ? e.getDescription() : "";
            csv.append(e.getExpenseDate() != null ? e.getExpenseDate() : "").append(',')
               .append(csvCell(cat)).append(',')
               .append(e.getAmount() != null ? e.getAmount().toPlainString() : "0").append(',')
               .append(csvCell(desc)).append('\n');
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore().cachePrivate())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses-lite.csv\"")
                .body(csv.toString());
    }

    private List<Expense> sortedExpenses(User user) {
        List<Expense> expenses = new ArrayList<>(expenseService.getUserExpenses(user));
        expenses.sort(Comparator.comparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder())));
        return expenses;
    }

    private List<Category> loadAllCategories(User user) {
        List<Category> cats = new ArrayList<>();
        cats.addAll(categoryService.getGlobalCategories());
        cats.addAll(categoryService.getUserCategories(user));
        return cats;
    }

    private static void applyNoStoreHeaders(HttpServletResponse res) {
        res.setHeader(HttpHeaders.CACHE_CONTROL, "no-store, private");
        res.setHeader(HttpHeaders.PRAGMA, "no-cache");
    }

    private String redirectUnauthorized(HttpServletRequest req, HttpServletResponse res) {
        clearStaleLiteCookieIfPresent(req, res);
        res.setStatus(HttpServletResponse.SC_FOUND);
        res.setHeader(HttpHeaders.LOCATION, "/lite/login?err=Please+sign+in");
        return "";
    }

    private String redirectLoginPost(HttpServletRequest req, HttpServletResponse res) {
        clearStaleLiteCookieIfPresent(req, res);
        return "redirect:/lite/login?err=Please+sign+in";
    }

    private void clearStaleLiteCookieIfPresent(HttpServletRequest req, HttpServletResponse res) {
        if (BrowserSessionCookieService.extractCookie(req, LiteSessionHelper.LITE_COOKIE) != null) {
            sessionHelper.clearCookie(req, res);
        }
    }

    private static BigDecimal parsePositiveAmount(String raw, String fieldLabel) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException(fieldLabel + " is required");
        }
        String trimmed = raw.trim();
        if (trimmed.indexOf('e') >= 0 || trimmed.indexOf('E') >= 0) {
            throw new IllegalArgumentException(fieldLabel + " must be a plain decimal number");
        }
        BigDecimal value = new BigDecimal(trimmed);
        if (value.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException(fieldLabel + " must be positive");
        }
        if (value.scale() > MAX_AMOUNT_SCALE) {
            throw new IllegalArgumentException(fieldLabel + " supports at most " + MAX_AMOUNT_SCALE + " decimal places");
        }
        if (value.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException(fieldLabel + " exceeds maximum allowed value");
        }
        return value;
    }

    private static String normalizeCurrency(String raw) {
        String trimmed = raw != null ? raw.trim().toUpperCase(Locale.ROOT) : "";
        return trimmed.isEmpty() ? "INR" : trimmed;
    }

    static String csvCell(String raw) {
        String safe = raw != null ? raw : "";
        if (!safe.isEmpty()) {
            char first = safe.charAt(0);
            String stripped = safe.stripLeading();
            char firstNonWs = stripped.isEmpty() ? '\0' : stripped.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@'
                    || first == '\t' || first == '\r' || first == '\n'
                    || firstNonWs == '=' || firstNonWs == '+' || firstNonWs == '-' || firstNonWs == '@') {
                safe = "'" + safe;
            }
        }
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }

    private static String enc(String s) {
        return URLEncoder.encode(s != null ? s : "Error", StandardCharsets.UTF_8);
    }

    private static String safeErr(Exception ex, String fallback) {
        // Normalize ownership/existence exceptions to the generic fallback so error redirects
        // cannot be used as a cross-user resource-ID oracle.
        if (ex instanceof AccessDeniedException || ex instanceof NoSuchElementException) {
            return fallback;
        }
        if (ex instanceof IllegalArgumentException || ex instanceof DateTimeParseException) {
            String msg = ex.getMessage();
            if (msg != null && !msg.isBlank() && msg.length() <= 140) {
                String lower = msg.toLowerCase(Locale.ROOT);
                if (!lower.contains("sql")
                        && !lower.contains("exception")
                        && !lower.contains("does not belong")
                        && !lower.contains("not found")) {
                    return msg;
                }
            }
        }
        return fallback;
    }
}
