package com.example.expensetracker.domain.report.service.monthly;


import com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportGenerator;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("MonthlyHtmlReportGenerator")
class MonthlyHtmlReportGeneratorTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-20T12:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("renders populated sections, custody badge, thresholds, and fixed-clock dates")
    void rendersPopulatedReportWithFixedClock() {
        MonthlyReportDto report = new MonthlyReportDto(
                "November 2026", 2026, 11,
                new BigDecimal("2450.50"), new BigDecimal("5000.00"), new BigDecimal("2549.50"),
                51.0, " USD ", 14,
                new BigDecimal("81.68"), new BigDecimal("950.00"), "Housing", new BigDecimal("120.00"),
                List.of("Strong savings discipline."), 88,
                List.of(new MonthlyReportDto.CategoryReportDto("Housing", new BigDecimal("950.00"), 38.8)),
                List.of(
                        new MonthlyReportDto.BudgetReportDto("Housing", new BigDecimal("950.00"), new BigDecimal("1000.00"), 95.0),
                        new MonthlyReportDto.BudgetReportDto("Dining", new BigDecimal("600.00"), new BigDecimal("500.00"), 120.0),
                        new MonthlyReportDto.BudgetReportDto("Utilities", new BigDecimal("100.00"), new BigDecimal("200.00"), 50.0)
                ),
                List.of(
                        new ExpenseDto(1L, new BigDecimal("950.00"), "Rent Payment", LocalDate.of(2026, 11, 1), 1L, "Housing")
                ),
                List.of(
                        new IncomeDto(1L, new BigDecimal("4500.00"), "Employer", "Salary", LocalDate.of(2026, 11, 1),
                                false, null, null, null, null, "SALARY", null, null),
                        new IncomeDto(2L, new BigDecimal("500.00"), "Family", "Held Cash", LocalDate.of(2026, 11, 5),
                                false, null, null, null, null, "CUSTODY", null, null)
                ),
                List.of(
                        new SavingsGoalDto(1L, "Emergency Fund", new BigDecimal("10000.00"), new BigDecimal("10000.00"),
                                LocalDate.of(2026, 12, 31), "COMPLETED", 100.0, false, null, null, null, null, null),
                        new SavingsGoalDto(2L, "Travel", new BigDecimal("2000.00"), new BigDecimal("500.00"),
                                LocalDate.of(2027, 6, 1), "ACTIVE", 25.0, false, null, null, null, null, null)
                )
        );

        MonthlyHtmlReportGenerator generator = new MonthlyHtmlReportGenerator(FIXED_CLOCK);
        String html = generator.buildMonthlyReportHtml("Yoge", report, 42L);

        assertTrue(html.contains("<html lang=\"en\">"));
        assertTrue(html.contains("ET-STMT-202611-0042"));
        assertTrue(html.contains("Issued: December 20, 2026"));
        assertTrue(html.contains("Generated: December 20, 2026"));
        assertTrue(html.contains("USD ($)"));
        assertTrue(html.contains("Near Limit (95.0%)"));
        assertTrue(html.contains("Exceeded (120.0%)"));
        assertTrue(html.contains("On Track (50.0%)"));
        assertTrue(html.contains("SAFEKEEPING"));
        assertTrue(html.contains("Achieved"));
        assertTrue(html.contains("Due 2027-06-01"));
        assertTrue(html.contains("Largest Outflow Transactions"));
        assertTrue(html.contains("Rent Payment"));
    }

    @Test
    @DisplayName("handles null lists, empty insights, negative userId, and non-finite/negative percentages safely")
    void handlesNullListsNegativeUserIdAndNonFinitePercentages() {
        MonthlyReportDto report = new MonthlyReportDto(
                "December 2026", 2026, 12,
                null, null, null,
                Double.NaN, null, 0,
                null, null, null, null,
                null, 0,
                null,
                List.of(
                        new MonthlyReportDto.BudgetReportDto("Negative", BigDecimal.ZERO, BigDecimal.TEN, -15.0),
                        new MonthlyReportDto.BudgetReportDto("Broken", BigDecimal.ZERO, BigDecimal.TEN, Double.NaN)
                ),
                null, null, null
        );

        MonthlyHtmlReportGenerator generator = new MonthlyHtmlReportGenerator(FIXED_CLOCK);
        String html = generator.buildMonthlyReportHtml(null, report, -5L);

        assertTrue(html.contains("ET-STMT-202612-9995"), "negative userId must wrap via floorMod without minus sign");
        assertTrue(html.contains("No automated insights generated for this period."));
        assertTrue(html.contains("No income recorded this month."));
        assertTrue(html.contains("No spending recorded this month."));
        assertTrue(html.contains("width: 0.0%;"), "negative and NaN widths must clamp to 0.0%");
        assertFalse(html.contains("NaN"));
        assertFalse(html.contains("Largest Outflow Transactions"));
    }

    @Test
    @DisplayName("produces locale-independent CSS dot decimals even under comma-decimal JVM default locale")
    void producesLocaleIndependentCssUnderCommaLocale() {
        Locale previous = Locale.getDefault();
        try {
            Locale.setDefault(Locale.GERMANY);
            MonthlyReportDto report = new MonthlyReportDto(
                    "November 2026", 2026, 11,
                    new BigDecimal("1234.56"), new BigDecimal("2500.00"), new BigDecimal("1265.44"),
                    50.6, "EUR", 5,
                    new BigDecimal("41.15"), new BigDecimal("400.00"), "Food", new BigDecimal("50.00"),
                    List.of("On budget."), 92,
                    List.of(new MonthlyReportDto.CategoryReportDto("Food", new BigDecimal("400.00"), 32.4)),
                    List.of(new MonthlyReportDto.BudgetReportDto("Food", new BigDecimal("400.00"), new BigDecimal("500.00"), 80.5)),
                    List.of(), List.of(), List.of()
            );

            String html = new MonthlyHtmlReportGenerator(FIXED_CLOCK).buildMonthlyReportHtml("Asha", report, 7L);

            assertTrue(html.contains("width: 80.5%;"));
            assertTrue(html.contains("32.4%"));
            assertTrue(html.contains("50.6%"));
            assertFalse(html.contains("width: 80,5%;"));
        } finally {
            Locale.setDefault(previous);
        }
    }

    @Test
    @DisplayName("strips control/bidi characters and truncates oversized text fields")
    void sanitizesControlBidiAndOversizedStrings() {
        String hostile = "Alert\u0000\u202E\u0007" + "X".repeat(600);
        MonthlyReportDto report = new MonthlyReportDto(
                "November 2026", 2026, 11,
                BigDecimal.TEN, BigDecimal.TEN, BigDecimal.ZERO,
                0.0, "INR", 1,
                BigDecimal.ONE, BigDecimal.TEN, "Misc", BigDecimal.ZERO,
                List.of(hostile), 100,
                List.of(), List.of(), List.of(), List.of(), List.of()
        );

        String html = new MonthlyHtmlReportGenerator(FIXED_CLOCK).buildMonthlyReportHtml("User", report, 1L);

        assertFalse(html.contains("\u0000"));
        assertFalse(html.contains("\u202E"));
        assertFalse(html.contains("\u0007"));
        assertTrue(html.contains("..."));
        assertFalse(html.contains("X".repeat(550)));
    }

    @Test
    @DisplayName("rejects null report or null clock")
    void rejectsNullArguments() {
        MonthlyHtmlReportGenerator generator = new MonthlyHtmlReportGenerator(FIXED_CLOCK);
        assertThrows(NullPointerException.class, () -> generator.buildMonthlyReportHtml("User", null, 1L));
        assertThrows(NullPointerException.class, () -> new MonthlyHtmlReportGenerator((Clock) null));
    }
}
