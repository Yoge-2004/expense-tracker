package com.example.expensetracker.domain.report.service.executive.pdf;

import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;


import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.openpdf.text.pdf.PdfReader;
import org.openpdf.text.pdf.parser.PdfTextExtractor;
import org.springframework.http.MediaType;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DisplayName("ExecutivePdfReportGenerator")
class ExecutivePdfReportGeneratorTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-10-15T09:30:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("EXPDF-001 & EXPDF-002: generates valid PDF with populated ledgers, metadata, and fixed-clock footer date")
    void generatesValidPdfWithPopulatedLedgersAndFixedClock() throws Exception {
        ExecutivePdfReportGenerator generator = new ExecutivePdfReportGenerator(FIXED_CLOCK);

        Category food = new Category();
        food.setName("Food");

        Income inc = new Income();
        inc.setIncomeDate(LocalDate.of(2026, 10, 1));
        inc.setSource("Salary");
        inc.setDescription("October payroll");
        inc.setAmount(new BigDecimal("5000.00"));

        Expense exp = new Expense();
        exp.setExpenseDate(LocalDate.of(2026, 10, 5));
        exp.setCategory(food);
        exp.setDescription("Team lunch");
        exp.setAmount(new BigDecimal("125.50"));

        SavingsGoal goal = new SavingsGoal();
        goal.setName("Emergency Fund");
        goal.setTargetAmount(new BigDecimal("10000.00"));
        goal.setCurrentAmount(new BigDecimal("2500.00"));
        goal.setStatus("ACTIVE");

        RecurringExpense sub = new RecurringExpense();
        sub.setDescription("Cloud Hosting");
        sub.setAmount(new BigDecimal("49.99"));
        sub.setFrequency("MONTHLY");
        sub.setNextDueDate(LocalDate.of(2026, 11, 1));
        sub.setCategory(food);

        Budget budget = new Budget();
        budget.setCategory(food);
        budget.setLimitAmount(new BigDecimal("600.00"));
        budget.setPeriod("MONTHLY");
        budget.setStartDate(LocalDate.of(2026, 10, 1));
        budget.setEndDate(LocalDate.of(2026, 10, 31));

        ExecutiveReportData data = new ExecutiveReportData(
                List.of(exp), List.of(inc), List.of(goal), List.of(sub), List.of(budget));
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(
                LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31));

        byte[] pdf = generator.generate(data, range, "USD", "Asha");
        assertTrue(pdf.length > 100);
        assertEquals("%PDF-", new String(pdf, 0, 5));

        try (PdfReader reader = new PdfReader(pdf)) {
            assertTrue(reader.getNumberOfPages() >= 1);
            assertEquals("ExpenseTracker Executive Financial Statement", reader.getInfo().get("Title"));
            assertEquals("ExpenseTracker", reader.getInfo().get("Creator"));

            StringBuilder allText = new StringBuilder();
            PdfTextExtractor extractor = new PdfTextExtractor(reader);
            for (int p = 1; p <= reader.getNumberOfPages(); p++) {
                allText.append(extractor.getTextFromPage(p)).append('\n');
            }
            String text = allText.toString();
            assertTrue(text.contains("Generated: 2026-10-15"), "footer should reflect injected clock date");
            assertTrue(text.contains("October payroll"));
            assertTrue(text.contains("Team lunch"));
            assertTrue(text.contains("Emergency Fund"));
            assertTrue(text.contains("25.0%"));
            assertTrue(text.contains("2026-10-01 to 2026-10-31"));
        }
    }

    @Test
    @DisplayName("EXPDF-005: generates valid PDF with empty ledgers")
    void generatesValidPdfWithEmptyLedgers() throws Exception {
        ExecutivePdfReportGenerator generator = new ExecutivePdfReportGenerator(FIXED_CLOCK);
        ExecutiveReportData empty = new ExecutiveReportData(List.of(), List.of(), List.of(), List.of(), List.of());
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(
                LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31));

        byte[] pdf = generator.generate(empty, range, null, null);
        assertEquals("%PDF-", new String(pdf, 0, 5));

        try (PdfReader reader = new PdfReader(pdf)) {
            String text = new PdfTextExtractor(reader).getTextFromPage(1);
            assertTrue(text.contains("No income streams recorded in this audit period."));
            assertTrue(text.contains("No expense disbursements recorded in this audit period."));
        }
    }

    @Test
    @DisplayName("EXPDF-005: normalizes currency codes and symbols cleanly")
    void normalizesCurrencyCodesAndSymbols() {
        assertEquals("INR", ExecutivePdfReportGenerator.cleanCurrency(null));
        assertEquals("INR", ExecutivePdfReportGenerator.cleanCurrency("   "));
        assertEquals("USD", ExecutivePdfReportGenerator.cleanCurrency("USD,INR"));
        assertEquals("Rs.", ExecutivePdfReportGenerator.symbol("INR"));
        assertEquals("$", ExecutivePdfReportGenerator.symbol("USD"));
        assertEquals("\u20AC", ExecutivePdfReportGenerator.symbol("eur"));
        assertEquals("AED", ExecutivePdfReportGenerator.symbol("AED"));
    }

    @Test
    @DisplayName("EXPDF-002: sanitizes control/bidi characters and bounds overlong PDF cell strings")
    void sanitizesControlCharsAndBoundsLongText() {
        String dirty = "Lunch\r\nwith\tteam\u0000\u202Esecret";
        String clean = ExecutivePdfReportGenerator.safe(dirty);
        assertEquals("Lunch  with teamsecret", clean);
        assertFalse(clean.contains("\n"));
        assertFalse(clean.contains("\u0000"));
        assertFalse(clean.contains("\u202E"));

        String huge = "A".repeat(1_000);
        String bounded = ExecutivePdfReportGenerator.safe(huge);
        assertTrue(bounded.endsWith("..."));
        assertEquals(503, bounded.length());
    }

    @Test
    @DisplayName("EXPDF-001 & EXPDF-005: rejects null data/range and exposes strategy metadata")
    void rejectsNullArgumentsAndExposesMetadata() {
        ExecutivePdfReportGenerator generator = new ExecutivePdfReportGenerator(FIXED_CLOCK);
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(
                LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 31));
        ExecutiveReportData empty = new ExecutiveReportData(List.of(), List.of(), List.of(), List.of(), List.of());

        assertThrows(NullPointerException.class, () -> generator.generate(null, range, "INR", "User"));
        assertThrows(NullPointerException.class, () -> generator.generate(empty, null, "INR", "User"));
        assertEquals("pdf", generator.format());
        assertEquals(MediaType.APPLICATION_PDF, generator.mediaType());
        assertEquals("ExpenseTracker_Executive_Statement.pdf", generator.filename(range));
    }
}
