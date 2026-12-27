package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.report.service.executive.excel.ExecutiveExcelReportGenerator;
import com.example.expensetracker.domain.report.service.executive.pdf.ExecutivePdfReportGenerator;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportServiceImpl;
import com.example.expensetracker.domain.report.service.transfer.ReportExportRegistry;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.hibernate.LazyInitializationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RangeReportControllerTest {

    @Mock ExpenseRepository expenses;
    @Mock IncomeRepository incomes;
    @Mock SavingsGoalRepository savingsGoals;
    @Mock RecurringExpenseRepository recurringExpenses;
    @Mock BudgetRepository budgets;
    @Mock UserService users;
    @Mock UserSecurity security;
    @Spy ExecutiveExcelReportGenerator excelReportGenerator = new ExecutiveExcelReportGenerator();
    @Spy ExecutivePdfReportGenerator pdfReportGenerator = new ExecutivePdfReportGenerator();
    RangeReportController controller;

    @BeforeEach
    void wireController() {
        controller = new RangeReportController(
                new ExecutiveReportServiceImpl(expenses, incomes, savingsGoals, recurringExpenses, budgets),
                users,
                security,
                new ReportExportRegistry(List.of(excelReportGenerator, pdfReportGenerator)));
    }

    @Test
    void invalidFromDateFormat_screamsIllegalArgumentException() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> controller.excel(11L, "invalid-date", "2026-09-30", "INR"));
        assertTrue(ex.getMessage().contains("Invalid 'from' date format"));
        verify(security).validateUserAccess(11L);
        verifyNoInteractions(users, expenses, incomes);
    }

    @Test
    void invalidToDateFormat_screamsIllegalArgumentException() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> controller.pdf(12L, "2026-09-01", "not-a-date", "INR"));
        assertTrue(ex.getMessage().contains("Invalid 'to' date format"));
        verify(security).validateUserAccess(12L);
        verifyNoInteractions(users, expenses, incomes);
    }

    @Test
    void excelIncludesOnlyTransactionsInsideRequestedRangeAndUsesDownloadHeaders() {
        User user = user(7L, "Test User");
        Category food = category("Food");
        when(users.findById(7L)).thenReturn(Optional.of(user));
        when(expenses.findByUserAndExpenseDateBetween(user, LocalDate.of(2026, 9, 1), LocalDate.of(2026, 9, 30)))
                .thenReturn(List.of(expense(100, LocalDate.of(2026, 9, 1), "Lunch", food)));
        when(incomes.findByUserAndIncomeDateBetween(user, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 12, 30)))
                .thenReturn(List.of(income(3000, LocalDate.of(2026, 9, 5), "Salary")));
        when(savingsGoals.findByUser(user)).thenReturn(List.of());
        when(recurringExpenses.findByUser(user)).thenReturn(List.of());
        when(budgets.findByUser(user)).thenReturn(List.of());

        var response = controller.excel(7L, "2026-09-01", "2026-09-30", "INR");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("no-store", response.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals("no-cache", response.getHeaders().getFirst(HttpHeaders.PRAGMA));
        assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
        assertEquals("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                response.getHeaders().getContentType().toString());
        assertEquals("attachment; filename=\"ExpenseTracker_Executive_Dashboard.xlsx\"",
                response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION));
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 1000);
        verify(security).validateUserAccess(7L);
        verify(expenses).findByUserAndExpenseDateBetween(user, LocalDate.of(2026, 9, 1), LocalDate.of(2026, 9, 30));
        verify(incomes).findByUserAndIncomeDateBetween(user, LocalDate.of(2026, 6, 1), LocalDate.of(2026, 12, 30));
    }

    @Test
    void pdfProducesNonEmptyReportForAllTime() {
        User user = user(8L, "PDF User");
        when(users.findById(8L)).thenReturn(Optional.of(user));
        when(expenses.findByUser(user)).thenReturn(List.of(expense(250, LocalDate.of(2026, 1, 2), "Groceries", null)));
        when(incomes.findByUser(user)).thenReturn(List.of(income(1000, LocalDate.of(2026, 1, 1), "Salary")));
        when(savingsGoals.findByUser(user)).thenReturn(List.of());
        when(recurringExpenses.findByUser(user)).thenReturn(List.of());
        when(budgets.findByUser(user)).thenReturn(List.of());

        var response = controller.pdf(8L, null, null, "USD");

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("no-store", response.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals("no-cache", response.getHeaders().getFirst(HttpHeaders.PRAGMA));
        assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
        assertEquals("application/pdf", response.getHeaders().getContentType().toString());
        assertEquals("attachment; filename=\"ExpenseTracker_Executive_Report.pdf\"",
                response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION));
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 1000);
        assertEquals('%', (char) response.getBody()[0]);
        assertEquals('P', (char) response.getBody()[1]);
        assertEquals('D', (char) response.getBody()[2]);
        assertEquals('F', (char) response.getBody()[3]);
    }

    @Test
    void reversedDateRangeIsRejectedBeforeDatabaseQueries() {
        assertThrows(IllegalArgumentException.class,
                () -> controller.excel(9L, "2026-09-30", "2026-09-01", "INR"));

        verify(security).validateUserAccess(9L);
        verifyNoInteractions(users, expenses, incomes);
    }

    @Test
    void missingUserIsRejectedAfterAccessValidation() {
        when(users.findById(10L)).thenReturn(Optional.empty());

        assertThrows(IllegalArgumentException.class,
                () -> controller.pdf(10L, null, null, "INR"));

        verify(security).validateUserAccess(10L);
        verifyNoInteractions(expenses, incomes);
    }

    @Test
    void excelWithPopulatedBudgetsSubscriptionsAndGoalsSucceeds() {
        User user = user(15L, "Full User");
        Category food = category("Food");
        when(users.findById(15L)).thenReturn(Optional.of(user));
        when(expenses.findByUser(user)).thenReturn(List.of(expense(100, LocalDate.of(2026, 9, 1), "Lunch", food)));
        when(incomes.findByUser(user)).thenReturn(List.of(income(3000, LocalDate.of(2026, 9, 5), "Salary")));

        SavingsGoal goal = new SavingsGoal();
        goal.setName("Car Down Payment");
        goal.setTargetAmount(BigDecimal.valueOf(50000));
        goal.setCurrentAmount(BigDecimal.valueOf(12000));
        goal.setStatus("IN_PROGRESS");
        goal.setUser(user);
        when(savingsGoals.findByUser(user)).thenReturn(List.of(goal));

        RecurringExpense rec = new RecurringExpense();
        rec.setDescription("Netflix");
        rec.setAmount(BigDecimal.valueOf(649));
        rec.setFrequency("MONTHLY");
        rec.setNextDueDate(LocalDate.of(2026, 10, 15));
        rec.setCategory(food);
        rec.setUser(user);
        when(recurringExpenses.findByUser(user)).thenReturn(List.of(rec));

        Budget b = new Budget();
        b.setLimitAmount(BigDecimal.valueOf(15000));
        b.setCategory(food);
        b.setPeriod("MONTHLY");
        b.setStartDate(LocalDate.of(2026, 9, 1));
        b.setEndDate(LocalDate.of(2026, 9, 30));
        b.setUser(user);
        when(budgets.findByUser(user)).thenReturn(List.of(b));

        var response = controller.excel(15L, null, null, "INR");
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 2000);
    }

    @Test
    void excelGracefullyHandlesLazyInitializationExceptionOnProxyCategory() {
        User user = user(16L, "Lazy User");
        Category mockLazyCategory = mock(Category.class);
        when(mockLazyCategory.getName())
                .thenThrow(new LazyInitializationException("Could not initialize proxy - no session"));

        when(users.findById(16L)).thenReturn(Optional.of(user));
        when(expenses.findByUser(user))
                .thenReturn(List.of(expense(200, LocalDate.of(2026, 9, 2), "Coffee", mockLazyCategory)));
        when(incomes.findByUser(user)).thenReturn(List.of());
        when(savingsGoals.findByUser(user)).thenReturn(List.of());

        Budget b = new Budget();
        b.setLimitAmount(BigDecimal.valueOf(5000));
        b.setCategory(mockLazyCategory);
        b.setUser(user);
        when(budgets.findByUser(user)).thenReturn(List.of(b));

        RecurringExpense r = new RecurringExpense();
        r.setDescription("Sub");
        r.setAmount(BigDecimal.valueOf(99));
        r.setCategory(mockLazyCategory);
        r.setUser(user);
        when(recurringExpenses.findByUser(user)).thenReturn(List.of(r));

        var response = controller.excel(16L, null, null, "INR");
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 2000);
    }

    @Test
    void pdfGracefullyHandlesLazyInitializationExceptionOnProxyCategory() {
        User user = user(17L, "Lazy User PDF");
        Category mockLazyCategory = mock(Category.class);
        when(mockLazyCategory.getName())
                .thenThrow(new LazyInitializationException("Could not initialize proxy - no session"));

        when(users.findById(17L)).thenReturn(Optional.of(user));
        when(expenses.findByUser(user))
                .thenReturn(List.of(expense(200, LocalDate.of(2026, 9, 2), "Coffee", mockLazyCategory)));
        when(incomes.findByUser(user)).thenReturn(List.of());
        when(savingsGoals.findByUser(user)).thenReturn(List.of());

        Budget b = new Budget();
        b.setLimitAmount(BigDecimal.valueOf(5000));
        b.setCategory(mockLazyCategory);
        b.setUser(user);
        when(budgets.findByUser(user)).thenReturn(List.of(b));

        RecurringExpense r = new RecurringExpense();
        r.setDescription("Sub");
        r.setAmount(BigDecimal.valueOf(99));
        r.setCategory(mockLazyCategory);
        r.setUser(user);
        when(recurringExpenses.findByUser(user)).thenReturn(List.of(r));

        var response = controller.pdf(17L, null, null, "INR");
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrue(response.getBody().length > 1000);
    }

    @Test
    void customReportExportStrategyWorksWithoutModifyingController() {
        User user = user(18L, "Extensible User");
        when(users.findById(18L)).thenReturn(Optional.of(user));
        when(expenses.findByUser(user)).thenReturn(List.of());
        when(incomes.findByUser(user)).thenReturn(List.of());
        when(savingsGoals.findByUser(user)).thenReturn(List.of());
        when(recurringExpenses.findByUser(user)).thenReturn(List.of());
        when(budgets.findByUser(user)).thenReturn(List.of());

        ReportExportStrategy csvStrategy = new ReportExportStrategy() {
            @Override public String format() { return "csv"; }
            @Override public MediaType mediaType() { return MediaType.TEXT_PLAIN; }
            @Override public String filename(ExecutiveReportDateRange range) { return "custom-report.csv"; }
            @Override public byte[] generate(
                    ExecutiveReportData data, ExecutiveReportDateRange range, String currency, String userName) {
                return ("user," + userName + ",currency," + currency).getBytes(StandardCharsets.UTF_8);
            }
        };
        RangeReportController extensibleController = new RangeReportController(
                new ExecutiveReportServiceImpl(expenses, incomes, savingsGoals, recurringExpenses, budgets),
                users,
                security,
                new ReportExportRegistry(List.of(csvStrategy)));

        var response = extensibleController.exportByFormat(18L, "csv", null, null, " usd ");
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("no-store", response.getHeaders().getFirst(HttpHeaders.CACHE_CONTROL));
        assertEquals("text/plain", response.getHeaders().getContentType().toString());
        assertEquals("attachment; filename=\"custom-report.csv\"",
                response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION));
        assertEquals("user,Extensible User,currency,USD",
                new String(response.getBody(), StandardCharsets.UTF_8));
    }

    @Test
    void unsupportedFormatIsRejectedBeforeUserLookupWithSanitizedMessage() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> controller.exportByFormat(19L, "bad\r\nfmt", null, null, "INR"));

        assertEquals("Unsupported report format: badfmt", ex.getMessage());
        assertFalse(ex.getMessage().contains("\r"));
        assertFalse(ex.getMessage().contains("\n"));
        verify(security).validateUserAccess(19L);
        verifyNoInteractions(users, expenses, incomes);
    }

    @Test
    void invalidCurrencyIsRejectedBeforeUserLookup() {
        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class,
                () -> controller.excel(20L, null, null, "US$1"));

        assertEquals("Currency must be a 3-letter ISO 4217 code", ex.getMessage());
        verify(security).validateUserAccess(20L);
        verifyNoInteractions(users, expenses, incomes);
    }

    @Test
    void foreignUserAccessDeniedBeforeValidationOrLookup() {
        doThrow(new AccessDeniedException("Access denied")).when(security).validateUserAccess(99L);

        assertThrows(AccessDeniedException.class,
                () -> controller.exportByFormat(99L, "excel", null, null, "INR"));

        verifyNoInteractions(users, expenses, incomes);
    }

    @Test
    void nullStrategyPayloadAndBlankFilenameUseSafeFallbacks() {
        User user = user(21L, "Fallback User");
        when(users.findById(21L)).thenReturn(Optional.of(user));
        when(expenses.findByUser(user)).thenReturn(List.of());
        when(incomes.findByUser(user)).thenReturn(List.of());
        when(savingsGoals.findByUser(user)).thenReturn(List.of());
        when(recurringExpenses.findByUser(user)).thenReturn(List.of());
        when(budgets.findByUser(user)).thenReturn(List.of());

        ReportExportStrategy emptyStrategy = new ReportExportStrategy() {
            @Override public String format() { return "csv"; }
            @Override public MediaType mediaType() { return MediaType.TEXT_PLAIN; }
            @Override public String filename(ExecutiveReportDateRange range) { return "   "; }
            @Override public byte[] generate(
                    ExecutiveReportData data, ExecutiveReportDateRange range, String currency, String userName) {
                return null;
            }
        };
        RangeReportController fallbackController = new RangeReportController(
                new ExecutiveReportServiceImpl(expenses, incomes, savingsGoals, recurringExpenses, budgets),
                users,
                security,
                new ReportExportRegistry(List.of(emptyStrategy)));

        var response = fallbackController.exportByFormat(21L, "csv", null, null, null);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals(0, response.getBody().length);
        assertEquals(0L, response.getHeaders().getContentLength());
        assertEquals("attachment; filename=\"executive-report.csv\"",
                response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION));
    }

    @Test
    void endpointsDeclareExpectedRateLimitsAndNoClassLevelTransactional() throws NoSuchMethodException {
        assertNull(RangeReportController.class.getAnnotation(Transactional.class));

        Method byFormat = RangeReportController.class.getMethod(
                "exportByFormat", Long.class, String.class, String.class, String.class, String.class);
        Method excel = RangeReportController.class.getMethod(
                "excel", Long.class, String.class, String.class, String.class);
        Method pdf = RangeReportController.class.getMethod(
                "pdf", Long.class, String.class, String.class, String.class);

        assertRateLimit(byFormat, "report-range-export", 10, 60);
        assertRateLimit(excel, "report-range-excel", 10, 60);
        assertRateLimit(pdf, "report-range-pdf", 10, 60);
    }

    private static void assertRateLimit(Method method, String key, int maxRequests, int windowSeconds) {
        RateLimited rl = method.getAnnotation(RateLimited.class);
        assertNotNull(rl);
        assertEquals(key, rl.key());
        assertEquals(maxRequests, rl.maxRequests());
        assertEquals(windowSeconds, rl.windowSeconds());
    }

    private static User user(Long id, String name) {
        User user = new User();
        user.setId(id);
        user.setName(name);
        return user;
    }

    private static Category category(String name) {
        Category category = new Category();
        category.setName(name);
        return category;
    }

    private static Expense expense(int amount, LocalDate date, String description, Category category) {
        Expense expense = new Expense();
        expense.setAmount(BigDecimal.valueOf(amount));
        expense.setExpenseDate(date);
        expense.setDescription(description);
        expense.setCategory(category);
        expense.setRecurring(false);
        return expense;
    }

    private static Income income(int amount, LocalDate date, String source) {
        Income income = new Income();
        income.setAmount(BigDecimal.valueOf(amount));
        income.setIncomeDate(date);
        income.setSource(source);
        return income;
    }
}
