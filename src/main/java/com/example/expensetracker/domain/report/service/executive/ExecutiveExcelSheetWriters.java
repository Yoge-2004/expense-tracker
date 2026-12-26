package com.example.expensetracker.domain.report.service.executive;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Package-private sheet writers for the executive Excel workbook's ledger, planning,
 * cash-flow, and star-schema dimension tabs (SRP extraction from {@link ExecutiveExcelReportGenerator}).
 */
final class ExecutiveExcelSheetWriters {

    private ExecutiveExcelSheetWriters() {}

    static void buildIncomeLedgerSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<Income> incomes, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Income Ledger", "059669");
        String[] ih = {"Date", "Source", "Description", "Amount (" + symbol + ")", "Kind", "Frequency"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, ih, styles, 3);
        int row = 1;
        for (Income x : incomes) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            IncomeKind kind = IncomeRules.effectiveKind(x);
            String kindLabel = kind == IncomeKind.CUSTODY ? "CUSTODY (Excluded)" : kind.name();
            String freqRaw = ExecutiveExcelReportGenerator.safe(x.getFrequency());
            String freqLabel = !freqRaw.isBlank() ? freqRaw : (Boolean.TRUE.equals(x.getIsRecurring()) ? "RECURRING" : "ONE-TIME");
            ExecutiveExcelReportGenerator.put(sheet, row, 0, ExecutiveExcelReportGenerator.safeDate(x.getIncomeDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 1, ExecutiveExcelReportGenerator.safe(x.getSource()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, ExecutiveExcelReportGenerator.safe(x.getDescription()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 3, ExecutiveExcelReportGenerator.nz(x.getAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 4, kindLabel, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 5, freqLabel, z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, ih.length - 1));
            sheet.createRow(row).setHeightInPoints(22);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, "TOTAL INFLOW (" + symbol + "):", styles.totalLabel);
            ExecutiveExcelReportGenerator.putFormula(sheet, row, 3, "SUMIF(E2:E" + row + ",\"<>CUSTODY (Excluded)\",D2:D" + row + ")", styles.totalMoney);
        }
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{16, 24, 42, 18, 22, 16});
    }

    static void buildExpenseLedgerSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<Expense> expenses, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Expense Ledger", "E11D48");
        String[] eh = {"Date", "Category", "Description", "Amount (" + symbol + ")", "Recurring", "Z-Score Outlier Tag"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, eh, styles, 3);

        int count = expenses.size();
        double mean = 0.0;
        double stdDev = 0.0;
        if (count >= 3) {
            double sum = 0.0;
            for (Expense ex : expenses) {
                sum += ExecutiveExcelReportGenerator.nz(ex.getAmount()).doubleValue();
            }
            mean = sum / count;
            double sumSq = 0.0;
            for (Expense ex : expenses) {
                double diff = ExecutiveExcelReportGenerator.nz(ex.getAmount()).doubleValue() - mean;
                sumSq += diff * diff;
            }
            stdDev = Math.sqrt(sumSq / (count - 1));
        }
        double outlierThreshold = mean + (2.0 * stdDev);

        int row = 1;
        for (Expense x : expenses) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            ExecutiveExcelReportGenerator.put(sheet, row, 0, ExecutiveExcelReportGenerator.safeDate(x.getExpenseDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 1, ExecutiveExcelReportGenerator.categoryName(x.getCategory()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, ExecutiveExcelReportGenerator.safe(x.getDescription()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 3, ExecutiveExcelReportGenerator.nz(x.getAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 4, x.isRecurring() ? "Yes" : "No", z ? styles.dataCenterZebra : styles.dataCenter);
            String tag = (count >= 3 && stdDev > 0.0001 && ExecutiveExcelReportGenerator.nz(x.getAmount()).doubleValue() > outlierThreshold)
                    ? "[STATISTICAL SURGE] (Z > 2.0)" : "NOMINAL";
            ExecutiveExcelReportGenerator.put(sheet, row, 5, tag, z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, eh.length - 1));
            sheet.createRow(row).setHeightInPoints(22);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, "TOTAL OUTFLOW (" + symbol + "):", styles.totalLabel);
            ExecutiveExcelReportGenerator.putFormula(sheet, row, 3, "SUM(D2:D" + row + ")", styles.totalMoney);
        }
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{16, 24, 46, 18, 14, 30});
    }

    static void buildSavingsGoalsSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<SavingsGoal> goals, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Savings Goals", "7C3AED");
        String[] sh = {"Goal", "Target Amount (" + symbol + ")", "Current Saved (" + symbol + ")", "Progress",
                "Target Date", "Status", "Recurring", "Next Due"};
        sheet.createRow(0).setHeightInPoints(24);
        for (int c = 0; c < sh.length; c++) {
            ExecutiveExcelReportGenerator.put(sheet, 0, c, sh[c], (c >= 1 && c <= 3) ? styles.tblHeaderRight : styles.tblHeader);
        }
        int row = 1;
        for (SavingsGoal x : goals) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            BigDecimal target = ExecutiveExcelReportGenerator.nz(x.getTargetAmount());
            BigDecimal saved = ExecutiveExcelReportGenerator.nz(x.getCurrentAmount());
            double pct = target.signum() > 0 ? saved.divide(target, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
            ExecutiveExcelReportGenerator.put(sheet, row, 0, ExecutiveExcelReportGenerator.safe(x.getName()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 1, target, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, saved, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 3, pct, z ? styles.dataPctZebra : styles.dataPct);
            ExecutiveExcelReportGenerator.put(sheet, row, 4, ExecutiveExcelReportGenerator.safeDate(x.getTargetDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 5, ExecutiveExcelReportGenerator.safe(x.getStatus()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 6, Boolean.TRUE.equals(x.getIsRecurring()) ? "Yes" : "No", z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 7, ExecutiveExcelReportGenerator.safeDate(x.getNextDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, sh.length - 1));
        }
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{28, 20, 20, 14, 16, 16, 12, 16});
    }

    static void buildSubscriptionsSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<RecurringExpense> subs, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Subscriptions", "D97706");
        String[] rh = {"Subscription", "Amount (" + symbol + ")", "Frequency", "Next Due", "Category"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, rh, styles, 1);
        int row = 1;
        for (RecurringExpense x : subs) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            ExecutiveExcelReportGenerator.put(sheet, row, 0, ExecutiveExcelReportGenerator.safe(x.getDescription()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 1, ExecutiveExcelReportGenerator.nz(x.getAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, ExecutiveExcelReportGenerator.safe(x.getFrequency()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 3, ExecutiveExcelReportGenerator.safeDate(x.getNextDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 4, ExecutiveExcelReportGenerator.categoryName(x.getCategory()), z ? styles.dataLeftZebra : styles.dataLeft);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, rh.length - 1));
        }
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{32, 18, 16, 16, 24});
    }

    static void buildBudgetsSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<Budget> budgets, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Budgets", "0D9488");
        String[] bh = {"Category", "Limit (" + symbol + ")", "Period", "Start Date", "End Date", "Interval Days"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, bh, styles, 1);
        int row = 1;
        for (Budget x : budgets) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            ExecutiveExcelReportGenerator.put(sheet, row, 0, ExecutiveExcelReportGenerator.categoryName(x.getCategory()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, row, 1, ExecutiveExcelReportGenerator.nz(x.getLimitAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, ExecutiveExcelReportGenerator.safe(x.getPeriod()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 3, ExecutiveExcelReportGenerator.safeDate(x.getStartDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 4, ExecutiveExcelReportGenerator.safeDate(x.getEndDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 5, x.getIntervalDays() == null ? "" : x.getIntervalDays(), z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, bh.length - 1));
        }
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{24, 18, 16, 16, 16, 16});
    }

    static void buildCashFlowSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles,
                                    List<Income> incomes, List<Expense> expenses, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Cash Flow", "0284C7");
        String[] fh = {"Month", "Income (" + symbol + ")", "Spend (" + symbol + ")", "Net (" + symbol + ")"};
        sheet.createRow(0).setHeightInPoints(24);
        for (int c = 0; c < fh.length; c++) {
            ExecutiveExcelReportGenerator.put(sheet, 0, c, fh[c], c > 0 ? styles.tblHeaderRight : styles.tblHeader);
        }
        Map<String, BigDecimal> im = incomes.stream()
                .filter(x -> x.getIncomeDate() != null && IncomeRules.countsTowardIncome(x))
                .collect(Collectors.groupingBy(x -> x.getIncomeDate().withDayOfMonth(1).toString(),
                        Collectors.mapping(x -> ExecutiveExcelReportGenerator.nz(x.getAmount()), Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));
        Map<String, BigDecimal> em = expenses.stream()
                .filter(x -> x.getExpenseDate() != null)
                .collect(Collectors.groupingBy(x -> x.getExpenseDate().withDayOfMonth(1).toString(),
                        Collectors.mapping(x -> ExecutiveExcelReportGenerator.nz(x.getAmount()), Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));

        Set<String> months = new TreeSet<>();
        months.addAll(im.keySet());
        months.addAll(em.keySet());
        int row = 1;
        for (String m : months) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            BigDecimal i = im.getOrDefault(m, BigDecimal.ZERO);
            BigDecimal e = em.getOrDefault(m, BigDecimal.ZERO);
            ExecutiveExcelReportGenerator.put(sheet, row, 0, m, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, row, 1, i, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 2, e, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, row, 3, i.subtract(e), z ? styles.dataMoneyZebra : styles.dataMoney);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, fh.length - 1));
        }
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{20, 20, 20, 20});
    }

    static void buildDimDateSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles,
                                   List<Income> incomes, List<Expense> expenses, LocalDate today) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Dim_Date", "475569");
        String[] ddh = {"DateKey", "FullDate", "Year", "Quarter", "Month", "MonthName", "DayOfWeek", "IsWeekend", "FiscalPeriod"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, ddh, styles, -1);

        Set<LocalDate> distinctDates = new TreeSet<>();
        expenses.forEach(x -> { if (x.getExpenseDate() != null) distinctDates.add(x.getExpenseDate()); });
        incomes.forEach(x -> { if (x.getIncomeDate() != null) distinctDates.add(x.getIncomeDate()); });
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

    static void buildDimCategorySheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles,
                                       List<Expense> expenses, List<Budget> budgets, String symbol) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Dim_Category", "64748B");
        String[] dch = {"CategoryKey", "CategoryName", "MacroClassification", "BudgetLimit (" + symbol + ")", "TargetBenchmark"};
        ExecutiveExcelReportGenerator.writeHeaderRow(sheet, dch, styles, 3);

        Map<String, BigDecimal> catBudgetMap = new HashMap<>();
        budgets.forEach(b -> catBudgetMap.put(ExecutiveExcelReportGenerator.categoryName(b.getCategory()), ExecutiveExcelReportGenerator.nz(b.getLimitAmount())));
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
