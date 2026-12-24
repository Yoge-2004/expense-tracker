package com.example.expensetracker.domain.report.service.statement;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("FinancialStatementAnalysisService Unit Tests")
class FinancialStatementAnalysisServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-06-15T10:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("Classifies dominant #1 category (>80% of spend) as Pareto TIER A, not TIER B")
    void dominantCategoryAbove80PercentIsTierA() {
        FinancialStatementAnalysisService service = new FinancialStatementAnalysisService(FIXED_CLOCK);

        Category rent = category(1L, "Rent");
        Category coffee = category(2L, "Coffee");
        Expense e1 = expense(1L, rent, "850.00", LocalDate.of(2026, 6, 1), true);
        Expense e2 = expense(2L, coffee, "150.00", LocalDate.of(2026, 6, 5), false);
        Income inc = income(1L, "2000.00", LocalDate.of(2026, 6, 1));

        FinancialStatementAnalysis result = service.analyze(
                user("USD"), "USD", List.of(e1, e2), List.of(inc), List.of(), List.of());

        assertEquals("TIER A (VITAL FEW — PARETO 80%)",
                result.categories().paretoTiers().get("Rent"));
        assertEquals("TIER B (USEFUL MANY)",
                result.categories().paretoTiers().get("Coffee"));
        assertEquals("Rent", result.categories().leadingCategory());
        assertEquals(85.0, result.categories().leadingCategorySharePercent(), 0.01);
    }

    @Test
    @DisplayName("Handles null clock, null user, null collections, and null elements safely")
    void handlesNullInputsSafely() {
        FinancialStatementAnalysisService service = new FinancialStatementAnalysisService(null);

        FinancialStatementAnalysis result = service.analyze(null, null, null, null, null, null);

        assertNotNull(result);
        assertEquals(0.0, result.cashFlow().income());
        assertEquals(0.0, result.cashFlow().expenses());
        assertEquals(3, result.cashFlow().activeDays());
        assertTrue(Double.isInfinite(result.cashFlow().runwayDays()));
        assertEquals("General Expenses", result.categories().leadingCategory());
    }

    @Test
    @DisplayName("Accumulates decimal amounts accurately and merges duplicate category budgets")
    void accumulatesWithBigDecimalPrecisionAndMergesDuplicateBudgets() {
        FinancialStatementAnalysisService service = new FinancialStatementAnalysisService(FIXED_CLOCK);

        Category food = category(1L, "Food");
        Expense e1 = expense(1L, food, "0.10", LocalDate.of(2026, 6, 1), false);
        Expense e2 = expense(2L, food, "0.20", LocalDate.of(2026, 6, 2), false);

        Budget b1 = new Budget();
        b1.setCategory(food);
        b1.setLimitAmount(new BigDecimal("100.00"));
        Budget b2 = new Budget();
        b2.setCategory(food);
        b2.setLimitAmount(new BigDecimal("50.00"));

        SavingsGoal goal = new SavingsGoal();
        goal.setName("Reserve");
        goal.setTargetAmount(new BigDecimal("1000.00"));
        goal.setCurrentAmount(new BigDecimal("250.00"));

        FinancialStatementAnalysis result = service.analyze(
                user("USD"), "USD",
                Arrays.asList(e1, null, e2),
                List.of(income(1L, "10.00", LocalDate.of(2026, 6, 1))),
                Arrays.asList(goal, null),
                Arrays.asList(b1, null, b2));

        assertEquals(0.30, result.cashFlow().expenses(), 1e-9);
        assertEquals(150.0, result.budgets().totalLimit(), 1e-9);
        assertEquals(150.0, result.budgets().limitsByCategory().get("Food"), 1e-9);
        assertEquals(25.0, result.goals().percentComplete(), 0.01);
    }

    private static User user(String currency) {
        User u = new User();
        u.setId(1L);
        u.setName("Test User");
        u.setCurrency(currency);
        return u;
    }

    private static Category category(Long id, String name) {
        Category c = new Category();
        c.setId(id);
        c.setName(name);
        return c;
    }

    private static Expense expense(Long id, Category category, String amount, LocalDate date, boolean recurring) {
        Expense e = new Expense();
        e.setId(id);
        e.setCategory(category);
        e.setAmount(new BigDecimal(amount));
        e.setExpenseDate(date);
        e.setRecurring(recurring);
        return e;
    }

    private static Income income(Long id, String amount, LocalDate date) {
        Income i = new Income();
        i.setId(id);
        i.setAmount(new BigDecimal(amount));
        i.setIncomeDate(date);
        i.setSource("Salary");
        return i;
    }
}
