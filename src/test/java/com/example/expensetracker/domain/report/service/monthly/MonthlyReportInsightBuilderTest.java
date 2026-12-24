package com.example.expensetracker.domain.report.service.monthly;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.user.model.User;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("MonthlyReportInsightBuilder Unit Tests")
class MonthlyReportInsightBuilderTest {

    private final MonthlyReportInsightBuilder builder = new MonthlyReportInsightBuilder();

    @Test
    @DisplayName("Handles null user, null lists, null fields, and null category names without NPE")
    void handlesNullsGracefully() {
        Category unnamedCategory = new Category();
        unnamedCategory.setId(10L);
        unnamedCategory.setName(null);

        Expense nullFieldExpense = new Expense();
        nullFieldExpense.setId(1L);
        nullFieldExpense.setCategory(unnamedCategory);
        nullFieldExpense.setAmount(null);

        Income nullDateIncome = new Income();
        nullDateIncome.setId(2L);
        nullDateIncome.setAmount(null);
        nullDateIncome.setIncomeDate(null);

        Budget nullLimitBudget = new Budget();
        nullLimitBudget.setCategory(unnamedCategory);
        nullLimitBudget.setLimitAmount(null);

        MonthlyReportDto dto = builder.buildReport(
                null, 2026, 6,
                Arrays.asList(nullFieldExpense, null),
                Arrays.asList(nullDateIncome, null),
                null,
                Arrays.asList(nullLimitBudget, null));

        assertNotNull(dto);
        assertEquals("INR", dto.currency());
        assertEquals(BigDecimal.ZERO, dto.totalOutflow());
        assertEquals(BigDecimal.ZERO, dto.totalIncome());
        assertEquals(1, dto.transactionCount());
    }

    @Test
    @DisplayName("Applies reimbursement category offset in O(E) and formats insights with Locale.ROOT")
    void offsetsReimbursedCategoryAndFormatsWithRootLocale() {
        Locale previousDefault = Locale.getDefault();
        try {
            Locale.setDefault(Locale.GERMANY);

            User user = new User();
            user.setCurrency("USD");

            Category travel = new Category();
            travel.setId(7L);
            travel.setName("Travel");
            Category rent = new Category();
            rent.setId(8L);
            rent.setName("Rent");

            Expense e1 = new Expense();
            e1.setId(1L);
            e1.setCategory(travel);
            e1.setAmount(new BigDecimal("400.00"));
            e1.setExpenseDate(LocalDate.of(2026, 6, 10));
            e1.setDescription("Flight");

            Expense e2 = new Expense();
            e2.setId(2L);
            e2.setCategory(rent);
            e2.setAmount(new BigDecimal("600.00"));
            e2.setExpenseDate(LocalDate.of(2026, 6, 1));
            e2.setDescription("Apartment");
            e2.setRecurring(true);

            Income salary = new Income();
            salary.setId(1L);
            salary.setKind("SALARY");
            salary.setAmount(new BigDecimal("2000.00"));
            salary.setIncomeDate(LocalDate.of(2026, 6, 1));
            salary.setSource("Employer");

            Income reimbursement = new Income();
            reimbursement.setId(2L);
            reimbursement.setKind("REIMBURSEMENT");
            reimbursement.setReimbursedCategoryId(7L);
            reimbursement.setAmount(new BigDecimal("300.00"));
            reimbursement.setIncomeDate(LocalDate.of(2026, 6, 12));
            reimbursement.setSource("Expense Claim");

            SavingsGoal goal = new SavingsGoal();
            goal.setName("Emergency");
            goal.setTargetAmount(new BigDecimal("1000.00"));
            goal.setCurrentAmount(new BigDecimal("1000.00"));
            goal.setStatus("COMPLETED");

            MonthlyReportDto dto = builder.buildReport(
                    user, 2026, 6,
                    List.of(e1, e2),
                    List.of(salary, reimbursement),
                    List.of(goal),
                    List.of());

            assertEquals(new BigDecimal("700.00"), dto.totalOutflow());
            assertEquals(new BigDecimal("300.00"), dto.totalReimbursed());
            assertEquals(new BigDecimal("2000.00"), dto.totalIncome());
            assertEquals(65.0, dto.savingsRate(), 0.01);

            MonthlyReportDto.CategoryReportDto travelCat = dto.categoryBreakdown().stream()
                    .filter(c -> "Travel".equals(c.categoryName()))
                    .findFirst()
                    .orElseThrow();
            assertEquals(new BigDecimal("100.00"), travelCat.totalAmount());

            // Insights must use '.' decimal separator even under Locale.GERMANY
            assertTrue(dto.insights().stream().anyMatch(s -> s.contains("65.0%")));
            assertFalse(dto.insights().stream().anyMatch(s -> s.contains("65,0%")));
        } finally {
            Locale.setDefault(previousDefault);
        }
    }
}
