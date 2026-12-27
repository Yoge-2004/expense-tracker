package com.example.expensetracker.domain.report.service.statement.pdf;


import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfReportGenerator;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.service.pdf.IncomePdfReportGenerator;
import com.example.expensetracker.domain.user.model.User;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@DisplayName("PDF Report Generators Unit Tests")
class PdfReportGeneratorsTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-06-15T10:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("FinancialStatementPdfGenerator generates valid PDF for populated and null/empty inputs")
    void financialStatementPdfGeneratesValidOutput() {
        FinancialStatementPdfGenerator generator = new FinancialStatementPdfGenerator(FIXED_CLOCK);

        User user = sampleUser();
        Category food = new Category();
        food.setName("Food");
        Expense e1 = new Expense();
        e1.setId(1L);
        e1.setCategory(food);
        e1.setAmount(new BigDecimal("42.50"));
        e1.setExpenseDate(LocalDate.of(2026, 6, 10));
        e1.setDescription("Lunch");

        SavingsGoal goal = new SavingsGoal();
        goal.setName(null);
        goal.setTargetAmount(new BigDecimal("500.00"));
        goal.setCurrentAmount(new BigDecimal("125.00"));

        byte[] populated = generator.generate(user, "USD", Arrays.asList(e1, null), List.of(), Arrays.asList(goal, null));
        byte[] empty = generator.generate(null, null, null, null, null);

        assertValidPdf(populated);
        assertValidPdf(empty);
    }

    @Test
    @DisplayName("ExpensePdfReportGenerator generates valid PDF with Clock provider, null elements, and empty ledger")
    @SuppressWarnings("unchecked")
    void expensePdfGeneratesValidOutput() {
        ObjectProvider<Clock> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable(any())).thenReturn(FIXED_CLOCK);
        ExpensePdfReportGenerator generator = new ExpensePdfReportGenerator(provider);

        Category rent = new Category();
        rent.setName("Rent");
        Expense e1 = new Expense();
        e1.setId(1L);
        e1.setCategory(rent);
        e1.setAmount(new BigDecimal("1200.00"));
        e1.setExpenseDate(LocalDate.of(2026, 6, 1));
        e1.setDescription("Monthly Rent");
        e1.setRecurring(true);

        byte[] populated = generator.generate(sampleUser(), "USD", Arrays.asList(e1, null));
        byte[] empty = generator.generate(null, null, null, null, null);

        assertValidPdf(populated);
        assertValidPdf(empty);
    }

    @Test
    @DisplayName("IncomePdfReportGenerator generates valid PDF with Clock provider, null elements, and empty ledger")
    @SuppressWarnings("unchecked")
    void incomePdfGeneratesValidOutput() {
        ObjectProvider<Clock> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable(any())).thenReturn(FIXED_CLOCK);
        IncomePdfReportGenerator generator = new IncomePdfReportGenerator(provider);

        Income inc = new Income();
        inc.setId(1L);
        inc.setSource("Salary");
        inc.setDescription("June Payroll");
        inc.setAmount(new BigDecimal("5000.00"));
        inc.setIncomeDate(LocalDate.of(2026, 6, 1));
        inc.setIsRecurring(true);

        byte[] populated = generator.generate(sampleUser(), "USD", Arrays.asList(inc, null));
        byte[] empty = generator.generate(null, null, null, null, null);

        assertValidPdf(populated);
        assertValidPdf(empty);
    }

    private static User sampleUser() {
        User u = new User();
        u.setId(1L);
        u.setName("Alice Walker");
        u.setEmail("alice@example.com");
        u.setCurrency("USD");
        return u;
    }

    private static void assertValidPdf(byte[] bytes) {
        assertTrue(bytes != null && bytes.length > 100, "PDF output should be non-empty");
        String header = new String(bytes, 0, 5, StandardCharsets.US_ASCII);
        assertTrue(header.startsWith("%PDF-"), "Expected %PDF- header, got: " + header);
    }
}
