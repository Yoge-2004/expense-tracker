package com.example.expensetracker.domain.report.service.statement;


import com.example.expensetracker.domain.report.service.statement.excel.FinancialStatementDashboardSheetWriter;
import com.example.expensetracker.domain.report.service.statement.excel.FinancialStatementExcelStyles;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("FinancialStatementDashboardSheetWriter")
class FinancialStatementDashboardSheetWriterTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-20T12:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("writes populated dashboard with fixed-clock date, charts, conditional formatting, and evaluable formulas")
    void writesPopulatedDashboardCleanly() throws Exception {
        User user = new User();
        user.setName("Yoge");
        user.setEmail("yoge@example.com");

        TreeMap<String, Double> daily = new TreeMap<>();
        daily.put("2026-12-01", 200.0);
        daily.put("2026-12-05", 300.0);

        CurrencyFormats.Metadata curr = CurrencyFormats.resolve("USD", "USD");
        FinancialStatementAnalysis analysis = new FinancialStatementAnalysis(
                curr,
                new FinancialStatementTotals(new BigDecimal("5000.00"), new BigDecimal("500.00"), BigDecimal.ZERO),
                new FinancialStatementAnalysis.BudgetAnalysis(Map.of("Groceries", 400.0), 400.0),
                new FinancialStatementAnalysis.CategoryAnalysis(
                        List.of(Map.entry("Groceries", 300.0), Map.entry("Dining", 200.0)),
                        Map.of("Groceries", "TIER A (CORE)"), "Groceries", 300.0, 60.0, 50.0),
                new FinancialStatementAnalysis.CashFlow(daily, 30, 5000.0, 500.0, 4500.0, 0.9, 16.67, 500.0, 270.0, 9.0),
                new FinancialStatementAnalysis.Allocation(300.0, 200.0, 0.06, 0.04, 0.90),
                new FinancialStatementAnalysis.Health(92, "Grade A+", "Optimal"),
                new FinancialStatementAnalysis.GoalProgress(10000.0, 5000.0, 0.5),
                new FinancialStatementAnalysis.Recommendations("Keep costs low.", "Strong runway.", "Great balance.", "On track.")
        );

        FinancialStatementWorkbookData data = new FinancialStatementWorkbookData(user, List.of(), List.of(), List.of(), analysis);
        FinancialStatementExcelStyles styles = new FinancialStatementExcelStyles();
        FinancialStatementDashboardSheetWriter writer = new FinancialStatementDashboardSheetWriter(styles, FIXED_CLOCK);

        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            DefaultIndexedColorMap cm = new DefaultIndexedColorMap();
            XSSFSheet dash = wb.createSheet("Executive Dashboard");
            wb.createSheet("Expenses");
            FinancialStatementExcelStyles.RowStyles rowStyles = styles.createRowStyles(wb, cm, curr.excelFormat());

            writer.write(wb, cm, dash, data, rowStyles);
            XSSFFormulaEvaluator.evaluateAllFormulaCells(wb);

            String sub = dash.getRow(2).getCell(0).getStringCellValue();
            assertTrue(sub.contains("Yoge (yoge@example.com)"));
            assertTrue(sub.contains("GENERATED: 2026-12-20"));
            assertEquals(3, dash.getSheetConditionalFormatting().getNumConditionalFormattings());
            assertEquals(3, dash.createDrawingPatriarch().getCharts().size());
        }
    }

    @Test
    @DisplayName("handles empty categories, empty daily totals, null user, and null recommendations without crashing")
    void handlesEmptyCollectionsAndNullsWithoutCrash() throws Exception {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve("INR", "INR");
        FinancialStatementAnalysis analysis = new FinancialStatementAnalysis(
                curr,
                new FinancialStatementTotals(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO),
                new FinancialStatementAnalysis.BudgetAnalysis(Map.of(), 0.0),
                new FinancialStatementAnalysis.CategoryAnalysis(List.of(), Map.of(), "None", 0.0, 0.0, 0.0),
                new FinancialStatementAnalysis.CashFlow(new TreeMap<>(), 0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, Double.POSITIVE_INFINITY, Double.POSITIVE_INFINITY),
                new FinancialStatementAnalysis.Allocation(0.0, 0.0, 0.0, 0.0, 0.0),
                new FinancialStatementAnalysis.Health(50, "Grade C", "Neutral"),
                new FinancialStatementAnalysis.GoalProgress(0.0, 0.0, 0.0),
                new FinancialStatementAnalysis.Recommendations(null, null, null, null)
        );

        FinancialStatementWorkbookData data = new FinancialStatementWorkbookData(null, List.of(), List.of(), List.of(), analysis);
        FinancialStatementExcelStyles styles = new FinancialStatementExcelStyles();
        FinancialStatementDashboardSheetWriter writer = new FinancialStatementDashboardSheetWriter(styles, FIXED_CLOCK);

        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            DefaultIndexedColorMap cm = new DefaultIndexedColorMap();
            XSSFSheet dash = wb.createSheet("Executive Dashboard");
            wb.createSheet("Expenses");
            FinancialStatementExcelStyles.RowStyles rowStyles = styles.createRowStyles(wb, cm, curr.excelFormat());

            writer.write(wb, cm, dash, data, rowStyles);
            XSSFFormulaEvaluator.evaluateAllFormulaCells(wb);

            assertTrue(dash.getRow(2).getCell(0).getStringCellValue().contains("USER: Account Holder"));
            assertEquals("No expenditures recorded", dash.getRow(52).getCell(0).getStringCellValue());
            assertEquals(3, dash.getSheetConditionalFormatting().getNumConditionalFormattings());
        }
    }

    @Test
    @DisplayName("neutralizes formula injection, truncates >32,767-char text, and clamps prescription row height")
    void sanitizesFormulaInjectionOversizedTextAndRowHeight() throws Exception {
        User user = new User();
        user.setName("=HYPERLINK(\"http://evil\")");
        user.setEmail("+bad@example.com");

        String hugeRec = "@cmd\u0000\u202E" + "R".repeat(35_000);
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve("USD", "USD");
        FinancialStatementAnalysis analysis = new FinancialStatementAnalysis(
                curr,
                new FinancialStatementTotals(BigDecimal.TEN, BigDecimal.ONE, BigDecimal.ZERO),
                new FinancialStatementAnalysis.BudgetAnalysis(Map.of(), 0.0),
                new FinancialStatementAnalysis.CategoryAnalysis(
                        List.of(Map.entry("=SUM(1,2)", 1.0)), Map.of("=SUM(1,2)", "-TIER"), "=SUM(1,2)", 1.0, 100.0, 0.0),
                new FinancialStatementAnalysis.CashFlow(new TreeMap<>(Map.of("2026-12-01", 1.0)), 1, 10.0, 1.0, 9.0, 0.9, 1.0, 30.0, 10.0, 0.3),
                new FinancialStatementAnalysis.Allocation(1.0, 0.0, 0.1, 0.0, 0.9),
                new FinancialStatementAnalysis.Health(80, "A", "Good"),
                new FinancialStatementAnalysis.GoalProgress(0.0, 0.0, 0.0),
                new FinancialStatementAnalysis.Recommendations(hugeRec, "+ok", "-ok", "=ok")
        );

        FinancialStatementWorkbookData data = new FinancialStatementWorkbookData(user, List.of(), List.of(), List.of(), analysis);
        FinancialStatementExcelStyles styles = new FinancialStatementExcelStyles();
        FinancialStatementDashboardSheetWriter writer = new FinancialStatementDashboardSheetWriter(styles, FIXED_CLOCK);

        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            DefaultIndexedColorMap cm = new DefaultIndexedColorMap();
            XSSFSheet dash = wb.createSheet("Executive Dashboard");
            wb.createSheet("Expenses");
            FinancialStatementExcelStyles.RowStyles rowStyles = styles.createRowStyles(wb, cm, curr.excelFormat());

            writer.write(wb, cm, dash, data, rowStyles);

            assertTrue(dash.getRow(52).getCell(0).getStringCellValue().startsWith("'="));
            assertTrue(dash.getRow(52).getCell(3).getStringCellValue().startsWith("'-"));

            // Find first prescription row (4 rows from bottom)
            int firstAiRow = dash.getLastRowNum() - 3;
            String recCell = dash.getRow(firstAiRow).getCell(1).getStringCellValue();
            assertTrue(recCell.startsWith("'@"));
            assertFalse(recCell.contains("\u0000"));
            assertFalse(recCell.contains("\u202E"));
            assertTrue(recCell.length() < 32_767);
            assertTrue(dash.getRow(firstAiRow).getHeightInPoints() <= 409.0f);
        }
    }

    @Test
    @DisplayName("rejects null constructor or write arguments")
    void rejectsNullArguments() {
        FinancialStatementExcelStyles styles = new FinancialStatementExcelStyles();
        assertThrows(NullPointerException.class, () -> new FinancialStatementDashboardSheetWriter(null, FIXED_CLOCK));
        assertThrows(NullPointerException.class, () -> new FinancialStatementDashboardSheetWriter(styles, null));

        FinancialStatementDashboardSheetWriter writer = new FinancialStatementDashboardSheetWriter(styles, FIXED_CLOCK);
        assertThrows(NullPointerException.class, () -> writer.write(null, null, null, null, null));
    }
}
