package com.example.expensetracker.domain.report.service.executive;


import com.example.expensetracker.domain.report.service.executive.excel.ExecutiveExcelReportGenerator;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.model.LoanType;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ExecutiveExcelReportGenerator")
class ExecutiveExcelReportGeneratorTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-20T12:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("builds all 11 sheets in expected order with metadata, fixed-clock dates, and evaluated formulas")
    void buildsElevenSheetsWithMetadataFormulasAndFixedClock() throws Exception {
        Category food = new Category();
        food.setName("Groceries");

        Expense e1 = new Expense();
        e1.setExpenseDate(LocalDate.of(2026, 12, 1));
        e1.setCategory(food);
        e1.setAmount(new BigDecimal("100.00"));
        e1.setDescription("Market");
        e1.setRecurring(false);

        Expense e2 = new Expense();
        e2.setExpenseDate(LocalDate.of(2026, 12, 2));
        e2.setCategory(food);
        e2.setAmount(new BigDecimal("110.00"));
        e2.setDescription("Supermarket");
        e2.setRecurring(true);

        Expense e3 = new Expense();
        e3.setExpenseDate(LocalDate.of(2026, 12, 3));
        e3.setCategory(food);
        e3.setAmount(new BigDecimal("120.00"));
        e3.setDescription("Bulk Buy");
        e3.setRecurring(false);

        Income sal = new Income();
        sal.setIncomeDate(LocalDate.of(2026, 12, 1));
        sal.setSource("Employer");
        sal.setDescription("Salary");
        sal.setAmount(new BigDecimal("5000.00"));
        sal.setKind("SALARY");

        Income custody = new Income();
        custody.setIncomeDate(LocalDate.of(2026, 12, 4));
        custody.setSource("Friend");
        custody.setDescription("Held Cash");
        custody.setAmount(new BigDecimal("900.00"));
        custody.setKind("CUSTODY");

        LoanAdjustment lent = new LoanAdjustment();
        lent.setAdjustmentDate(LocalDate.of(2026, 12, 5));
        lent.setCounterparty("Arun");
        lent.setType(LoanType.LENT);
        lent.setAmount(new BigDecimal("400.00"));

        ExecutiveReportData data = new ExecutiveReportData(
                List.of(e1, e2, e3), List.of(sal, custody), List.of(), List.of(), List.of(), List.of(lent));
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(
                LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31));

        byte[] bytes = new ExecutiveExcelReportGenerator(FIXED_CLOCK).generate(data, range, "USD", "Yoge");

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            assertEquals(11, wb.getNumberOfSheets());
            assertEquals("Executive Dashboard", wb.getSheetName(0));
            assertEquals("Advanced Analysis", wb.getSheetName(1));
            assertEquals("Income Ledger", wb.getSheetName(2));
            assertEquals("Loans & Adjustments", wb.getSheetName(10));

            assertEquals("ExpenseTracker Executive Financial Dashboard", wb.getProperties().getCoreProperties().getTitle());
            assertEquals("ExpenseTracker", wb.getProperties().getCoreProperties().getCreator());

            XSSFSheet dash = wb.getSheet("Executive Dashboard");
            assertTrue(dash.getRow(2).getCell(0).getStringCellValue().contains("GENERATED: 2026-12-20"));

            // Income Ledger SUMIF excludes CUSTODY (900) and evaluates to 5000
            XSSFSheet incSheet = wb.getSheet("Income Ledger");
            assertEquals(5000.0, incSheet.getRow(3).getCell(3).getNumericCellValue(), 0.01);

            // Loans & Adjustments net loan position evaluates to 400
            XSSFSheet loanSheet = wb.getSheet("Loans & Adjustments");
            assertEquals(400.0, loanSheet.getRow(2).getCell(3).getNumericCellValue(), 0.01);
            assertEquals(400.0, loanSheet.getRow(4).getCell(3).getNumericCellValue(), 0.01);
        }
    }

    @Test
    @DisplayName("handles null Budget.limitAmount and null SavingsGoal.isRecurring without NPE")
    void handlesNullableBudgetLimitAndSavingsGoalRecurring() throws Exception {
        Budget nullLimitBudget = new Budget();
        nullLimitBudget.setLimitAmount(null);
        nullLimitBudget.setPeriod("MONTHLY");

        SavingsGoal nullRecurringGoal = new SavingsGoal();
        nullRecurringGoal.setName("House");
        nullRecurringGoal.setTargetAmount(new BigDecimal("1000.00"));
        nullRecurringGoal.setCurrentAmount(new BigDecimal("250.00"));
        nullRecurringGoal.setIsRecurring(null);

        ExecutiveReportData data = new ExecutiveReportData(
                List.of(), List.of(), List.of(nullRecurringGoal), List.of(), List.of(nullLimitBudget), List.of());
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(null, null);

        byte[] bytes = new ExecutiveExcelReportGenerator(FIXED_CLOCK).generate(data, range, "INR", "User");

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            XSSFSheet goals = wb.getSheet("Savings Goals");
            assertEquals("No", goals.getRow(1).getCell(6).getStringCellValue());
            XSSFSheet dimDate = wb.getSheet("Dim_Date");
            assertEquals("2026-12-20", dimDate.getRow(1).getCell(1).getStringCellValue());
        }
    }

    @Test
    @DisplayName("neutralizes formula injection, truncates >32,767-char strings, and strips quotes from currency")
    void sanitizesFormulaInjectionOversizedStringsAndHostileCurrency() throws Exception {
        Category cat = new Category();
        cat.setName("=SUM(1,2)");

        Expense exp = new Expense();
        exp.setExpenseDate(LocalDate.of(2026, 12, 10));
        exp.setCategory(cat);
        exp.setAmount(new BigDecimal("99.00"));
        exp.setDescription("@cmd\u0000\u202E" + "Z".repeat(34_000));

        RecurringExpense sub = new RecurringExpense();
        sub.setDescription("+BAD");
        sub.setAmount(new BigDecimal("10.00"));

        ExecutiveReportData data = new ExecutiveReportData(
                List.of(exp), List.of(), List.of(), List.of(sub), List.of(), List.of());
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(null, null);

        byte[] bytes = new ExecutiveExcelReportGenerator(FIXED_CLOCK).generate(data, range, "US\"D;0", "User");

        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            XSSFSheet expSheet = wb.getSheet("Expense Ledger");
            String catCell = expSheet.getRow(1).getCell(1).getStringCellValue();
            String descCell = expSheet.getRow(1).getCell(2).getStringCellValue();

            assertTrue(catCell.startsWith("'="));
            assertTrue(descCell.startsWith("'@"));
            assertFalse(descCell.contains("\u0000"));
            assertFalse(descCell.contains("\u202E"));
            assertTrue(descCell.length() < 32_767);
            assertTrue(descCell.endsWith("..."));

            XSSFSheet subSheet = wb.getSheet("Subscriptions");
            assertTrue(subSheet.getRow(1).getCell(0).getStringCellValue().startsWith("'+"));
        }
    }

    @Test
    @DisplayName("rejects null data, range, or clock")
    void rejectsNullArguments() {
        ExecutiveExcelReportGenerator gen = new ExecutiveExcelReportGenerator(FIXED_CLOCK);
        ExecutiveReportDateRange range = new ExecutiveReportDateRange(null, null);
        ExecutiveReportData data = new ExecutiveReportData(List.of(), List.of(), List.of(), List.of(), List.of(), List.of());

        assertThrows(NullPointerException.class, () -> gen.generate(null, range, "INR"));
        assertThrows(NullPointerException.class, () -> gen.generate(data, null, "INR"));
        assertThrows(NullPointerException.class, () -> new ExecutiveExcelReportGenerator((Clock) null));
    }
}
