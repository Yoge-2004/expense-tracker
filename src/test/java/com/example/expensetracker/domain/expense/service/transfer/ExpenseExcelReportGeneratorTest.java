package com.example.expensetracker.domain.expense.service.transfer;


import com.example.expensetracker.domain.expense.service.transfer.excel.ExpenseExcelReportGenerator;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ExpenseExcelReportGenerator")
class ExpenseExcelReportGeneratorTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-20T12:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("builds 3-sheet workbook with live formulas, metadata, and fixed-clock dates")
    void buildsPopulatedWorkbookWithFormulasMetadataAndFixedClock() throws Exception {
        User user = new User();
        user.setId(7L);
        user.setName("Yoge");
        user.setCurrency("USD");

        Category food = new Category();
        food.setName("Food");
        Category bills = new Category();
        bills.setName("Bills");

        Expense e1 = new Expense();
        e1.setId(1L);
        e1.setExpenseDate(LocalDate.of(2026, 12, 1));
        e1.setCategory(food);
        e1.setAmount(new BigDecimal("120.50"));
        e1.setDescription("Groceries");
        e1.setRecurring(false);

        Expense e2 = new Expense();
        e2.setId(2L);
        e2.setExpenseDate(LocalDate.of(2026, 12, 5));
        e2.setCategory(bills);
        e2.setAmount(new BigDecimal("300.00"));
        e2.setDescription("Internet");
        e2.setRecurring(true);

        ExpenseExcelReportGenerator generator = new ExpenseExcelReportGenerator(FIXED_CLOCK);
        byte[] bytes = generator.export(user, "USD", List.of(e1, e2));

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            assertEquals(3, wb.getNumberOfSheets());
            assertEquals("Executive Summary", wb.getSheetName(0));
            assertEquals("Expenses", wb.getSheetName(1));
            assertEquals("Import Template", wb.getSheetName(2));

            assertEquals("ExpenseTracker Executive Outflow Report", wb.getProperties().getCoreProperties().getTitle());
            assertEquals("ExpenseTracker", wb.getProperties().getCoreProperties().getCreator());

            XSSFSheet dash = wb.getSheet("Executive Summary");
            String subtitle = dash.getRow(1).getCell(0).getStringCellValue();
            assertTrue(subtitle.contains("Prepared for Yoge"));
            assertTrue(subtitle.contains("Generated: 2026-12-20"));

            assertEquals(CellType.FORMULA, dash.getRow(4).getCell(0).getCellType());
            assertEquals("SUM(Expenses!D2:D3)", dash.getRow(4).getCell(0).getCellFormula());
            assertEquals(420.50, dash.getRow(4).getCell(0).getNumericCellValue(), 0.01);
            assertEquals(2.0, dash.getRow(4).getCell(2).getNumericCellValue(), 0.01);

            // Categories sorted descending by BigDecimal total: Bills (300) before Food (120.50)
            assertEquals("Bills", dash.getRow(7).getCell(0).getStringCellValue());
            assertEquals("Food", dash.getRow(8).getCell(0).getStringCellValue());
            assertEquals(300.0, dash.getRow(7).getCell(1).getNumericCellValue(), 0.01);

            XSSFSheet exp = wb.getSheet("Expenses");
            assertEquals("SUM(D2:D3)", exp.getRow(3).getCell(3).getCellFormula());
            assertEquals(420.50, exp.getRow(3).getCell(3).getNumericCellValue(), 0.01);

            XSSFSheet tpl = wb.getSheet("Import Template");
            assertEquals("2026-12-20", tpl.getRow(1).getCell(0).getStringCellValue());
        }
    }

    @Test
    @DisplayName("neutralizes formula injection, strips control/bidi chars, and truncates strings exceeding 32,767 chars")
    void neutralizesFormulaInjectionAndTruncatesOversizedText() throws Exception {
        Category hostileCat = new Category();
        hostileCat.setName("=HYPERLINK(\"http://evil\",\"Click\")");

        Expense e = new Expense();
        e.setId(10L);
        e.setExpenseDate(LocalDate.of(2026, 12, 10));
        e.setCategory(hostileCat);
        e.setAmount(new BigDecimal("50.00"));
        e.setDescription("+1+2\u0000\u202E" + "A".repeat(35_000));

        User user = new User();
        user.setName("@cmd|' /C calc'!A0");

        byte[] bytes = new ExpenseExcelReportGenerator(FIXED_CLOCK).export(user, "INR", List.of(e));

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            XSSFSheet exp = wb.getSheet("Expenses");
            String catCell = exp.getRow(1).getCell(2).getStringCellValue();
            String descCell = exp.getRow(1).getCell(4).getStringCellValue();

            assertTrue(catCell.startsWith("'="), "leading '=' must be neutralized");
            assertTrue(descCell.startsWith("'+"), "leading '+' must be neutralized");
            assertFalse(descCell.contains("\u0000"));
            assertFalse(descCell.contains("\u202E"));
            assertTrue(descCell.length() < 32_767, "cell text must stay below Excel 32,767-char limit");
            assertTrue(descCell.endsWith("..."));

            XSSFSheet dash = wb.getSheet("Executive Summary");
            assertEquals(catCell, dash.getRow(7).getCell(0).getStringCellValue(),
                    "category name must match identically so SUMIF/COUNTIF reconcile");
            assertEquals(50.0, dash.getRow(7).getCell(1).getNumericCellValue(), 0.01);
        }
    }

    @Test
    @DisplayName("handles empty list, null elements, and null category names consistently")
    void handlesEmptyAndNullElementsSafely() throws Exception {
        Category unnamedCat = new Category();
        unnamedCat.setName(null);

        Expense e = new Expense();
        e.setId(5L);
        e.setCategory(unnamedCat);
        e.setAmount(new BigDecimal("75.00"));

        ExpenseExcelReportGenerator generator = new ExpenseExcelReportGenerator(FIXED_CLOCK);

        byte[] emptyBytes = generator.export(null, null, null);
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(emptyBytes))) {
            XSSFSheet dash = wb.getSheet("Executive Summary");
            assertEquals(0.0, dash.getRow(4).getCell(0).getNumericCellValue(), 0.01);
            assertNotNull(wb.getSheet("Expenses").getRow(1));
        }

        byte[] mixedBytes = generator.export(null, "INR", Arrays.asList(null, e));
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(mixedBytes))) {
            assertEquals("Uncategorized", wb.getSheet("Expenses").getRow(1).getCell(2).getStringCellValue());
            assertEquals("Uncategorized", wb.getSheet("Executive Summary").getRow(7).getCell(0).getStringCellValue());
            assertEquals(75.0, wb.getSheet("Executive Summary").getRow(7).getCell(1).getNumericCellValue(), 0.01);
        }
    }

    @Test
    @DisplayName("rejects null currency metadata or null clock")
    void rejectsNullCurrencyMetadataOrClock() {
        ExpenseExcelReportGenerator generator = new ExpenseExcelReportGenerator(FIXED_CLOCK);
        assertThrows(NullPointerException.class, () -> generator.generate(null, "INR", List.of(), (CurrencyFormats.Metadata) null));
        assertThrows(NullPointerException.class, () -> new ExpenseExcelReportGenerator((Clock) null));
    }
}
