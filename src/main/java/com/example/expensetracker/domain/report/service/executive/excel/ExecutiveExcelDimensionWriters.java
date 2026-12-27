package com.example.expensetracker.domain.report.service.executive.excel;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.model.Income;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Star-schema dimension tab writers ({@code Dim_Date} and {@code Dim_Category})
 * extracted from {@link ExecutiveExcelSheetWriters}.
 */
final class ExecutiveExcelDimensionWriters {

    private ExecutiveExcelDimensionWriters() {
    }

    static void buildDimDateSheet(
            XSSFWorkbook wb,
            ExecutiveExcelWorkbookStyles styles,
            List<Income> incomes,
            List<Expense> expenses,
            LocalDate today) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Dim_Date", "475569");
        String[] ddh = {"DateKey", "FullDate", "Year", "Quarter", "Month", "MonthName", "DayOfWeek", "IsWeekend", "FiscalPeriod"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, ddh, styles, -1);

        Set<LocalDate> distinctDates = new TreeSet<>();
        expenses.forEach(x -> {
            if (x.getExpenseDate() != null) {
                distinctDates.add(x.getExpenseDate());
            }
        });
        incomes.forEach(x -> {
            if (x.getIncomeDate() != null) {
                distinctDates.add(x.getIncomeDate());
            }
        });
        if (distinctDates.isEmpty()) {
            distinctDates.add(today);
        }
        int dRow = 1;
        for (LocalDate dt : distinctDates) {
            sheet.createRow(dRow).setHeightInPoints(20);
            boolean z = (dRow % 2 == 0);
            int dateKey = dt.getYear() * 10000 + dt.getMonthValue() * 100 + dt.getDayOfMonth();
            int qtr = (dt.getMonthValue() - 1) / 3 + 1;
            boolean isWknd = dt.getDayOfWeek().getValue() >= 6;
            ExecutiveExcelReportGenerator.put(sheet, dRow, 0, dateKey, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 1, dt.toString(), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 2, dt.getYear(), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 3, "Q" + qtr, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 4, dt.getMonthValue(), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 5, dt.getMonth().name(), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 6, dt.getDayOfWeek().name(), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 7, isWknd ? "Yes" : "No", z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, dRow, 8, "FY" + dt.getYear() + "-P" + dt.getMonthValue(), z ? styles.dataCenterZebra : styles.dataCenter);
            dRow++;
        }
        sheet.setAutoFilter(new CellRangeAddress(0, dRow - 1, 0, ddh.length - 1));
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{14, 16, 12, 12, 12, 18, 18, 14, 16});
    }

    static void buildDimCategorySheet(
            XSSFWorkbook wb,
            ExecutiveExcelWorkbookStyles styles,
            List<Expense> expenses,
            List<Budget> budgets,
            String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Dim_Category", "64748B");
        String[] dch = {"CategoryKey", "CategoryName", "MacroClassification", "BudgetLimit (" + symbol + ")", "TargetBenchmark"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, dch, styles, 3);

        Map<String, BigDecimal> catBudgetMap = new HashMap<>();
        budgets.forEach(b -> catBudgetMap.put(
                ExecutiveExcelReportGenerator.categoryName(b.getCategory()),
                ExecutiveExcelReportGenerator.nz(b.getLimitAmount())));
        Set<String> allCategoryNames = new TreeSet<>();
        expenses.forEach(x -> allCategoryNames.add(ExecutiveExcelReportGenerator.categoryName(x.getCategory())));
        allCategoryNames.addAll(catBudgetMap.keySet());
        if (allCategoryNames.isEmpty()) {
            allCategoryNames.add("General Expenses");
        }
        int cRow = 1;
        for (String cName : allCategoryNames) {
            sheet.createRow(cRow).setHeightInPoints(20);
            boolean z = (cRow % 2 == 0);
            String lower = cName.toLowerCase(Locale.ROOT);
            String macro;
            String target;
            if (lower.contains("grocer") || lower.contains("rent") || lower.contains("util")
                    || lower.contains("bill") || lower.contains("health") || lower.contains("transport")) {
                macro = "ESSENTIAL NEED (50%)";
                target = "50% Income Ceiling";
            } else if (lower.contains("saving") || lower.contains("invest") || lower.contains("retire") || lower.contains("emergency")) {
                macro = "CAPITAL RETENTION (20%)";
                target = ">= 20% Income Floor";
            } else {
                macro = "DISCRETIONARY WANT (30%)";
                target = "30% Income Ceiling";
            }
            ExecutiveExcelReportGenerator.put(sheet, cRow, 0, cRow, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, cRow, 1, cName, z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, cRow, 2, macro, z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, cRow, 3, catBudgetMap.getOrDefault(cName, BigDecimal.ZERO), z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, cRow, 4, target, z ? styles.dataCenterZebra : styles.dataCenter);
            cRow++;
        }
        sheet.setAutoFilter(new CellRangeAddress(0, cRow - 1, 0, dch.length - 1));
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{16, 26, 28, 22, 24});
    }
}
