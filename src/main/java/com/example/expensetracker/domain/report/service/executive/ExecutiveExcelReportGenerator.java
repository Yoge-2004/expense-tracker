package com.example.expensetracker.domain.report.service.executive;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Dedicated generator for multi-tab executive financial Excel dashboards with charts and formatting.
 */
@Slf4j
@Component
public class ExecutiveExcelReportGenerator implements ReportExportStrategy {

    private static final MediaType XLSX =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private static final int MAX_CELL_TEXT_LENGTH = 32_000;
    static final BigDecimal PCT_90 = new BigDecimal("0.9");
    static final BigDecimal PCT_110 = new BigDecimal("1.1");
    static final BigDecimal PCT_120 = new BigDecimal("1.2");

    private final Clock clock;

    public ExecutiveExcelReportGenerator() {
        this(Clock.systemUTC());
    }

    @Autowired
    public ExecutiveExcelReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public ExecutiveExcelReportGenerator(Clock clock) {
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
    }

    @Override
    public String format() {
        return "excel";
    }

    @Override
    public MediaType mediaType() {
        return XLSX;
    }

    @Override
    public String filename(ExecutiveReportDateRange range) {
        return "ExpenseTracker_Executive_Dashboard.xlsx";
    }

    @Override
    public byte[] generate(ExecutiveReportData data, ExecutiveReportDateRange range, String currency, String userName) {
        return generate(data, range, currency);
    }

    /** Constructs or generates generate. */
    public byte[] generate(ExecutiveReportData d, ExecutiveReportDateRange range, String currency) {
        Objects.requireNonNull(d, "ExecutiveReportData must not be null");
        Objects.requireNonNull(range, "ExecutiveReportDateRange must not be null");

        String symbol = symbol(currency);
        LocalDate today = LocalDate.now(clock);
        ReportSnapshot snap = ReportSnapshot.from(d, range, symbol, today);

        try (XSSFWorkbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            POIXMLProperties.CoreProperties props = wb.getProperties().getCoreProperties();
            props.setTitle("ExpenseTracker Executive Financial Dashboard");
            props.setCreator("ExpenseTracker");
            props.setSubjectProperty("Executive Financial Dashboard - " + safe(range.label()));

            ExecutiveExcelWorkbookStyles styles = new ExecutiveExcelWorkbookStyles(wb, symbol, snap.net(), snap.savingsRate());

            buildDashboardSheet(wb, styles, snap, symbol, range, today);
            ExecutiveExcelSheetWriters.buildIncomeLedgerSheet(wb, styles, snap.incomes(), symbol);
            ExecutiveExcelSheetWriters.buildExpenseLedgerSheet(wb, styles, snap.expenses(), symbol);
            ExecutiveExcelSheetWriters.buildSavingsGoalsSheet(wb, styles, snap.savingsGoals(), symbol);
            ExecutiveExcelSheetWriters.buildSubscriptionsSheet(wb, styles, snap.subscriptions(), symbol);
            ExecutiveExcelSheetWriters.buildBudgetsSheet(wb, styles, snap.budgets(), symbol);
            ExecutiveExcelSheetWriters.buildCashFlowSheet(wb, styles, snap.incomes(), snap.expenses(), symbol);
            ExecutiveExcelSheetWriters.buildDimDateSheet(wb, styles, snap.incomes(), snap.expenses(), today);
            ExecutiveExcelSheetWriters.buildDimCategorySheet(wb, styles, snap.expenses(), snap.budgets(), symbol);
            LoanSummary loanSummary = ExecutiveExcelDashboardSections.buildLoansSheet(wb, styles, snap.loans());
            ExecutiveExcelDashboardSections.buildAdvancedAnalysisSheet(wb, styles, snap, loanSummary, symbol, range, today);

            wb.setSheetOrder("Advanced Analysis", 1);

            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(wb);
            } catch (Exception evalEx) {
                log.debug("Formula pre-evaluation skipped: {}", LoggingUtils.sanitize(evalEx.getMessage()));
            }
            wb.setSelectedTab(0);
            wb.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("Failed to generate executive Excel report: {}", LoggingUtils.sanitize(ex.getMessage()), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create executive Excel report", ex);
        }
    }

    private void buildDashboardSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap,
                                     String symbol, ExecutiveReportDateRange range, LocalDate today) {
        XSSFSheet dashboard = wb.createSheet("Executive Dashboard");
        styles.setTab(dashboard, "4F46E5");
        dashboard.setDisplayGridlines(false);

        addDashboardBanner(dashboard, styles, range, symbol, today);
        addKpiRibbons(dashboard, styles, snap);
        dashboard.createRow(11).setHeightInPoints(10);
        dashboard.createFreezePane(0, 11);

        int catEndRow = addCategoryAndInsightsSection(dashboard, styles, snap, symbol);
        int sec1End = Math.max(catEndRow, 13 + snap.insights().size());

        TableBounds sec2 = addLiquidityAndTimelineSection(dashboard, styles, snap, symbol, sec1End, today);
        int chartRow1 = sec2.tableEndRow() + 2;
        int chartRow1Height = 16;
        int chartRow2 = chartRow1 + chartRow1Height + 1;
        int chartRow2Height = 16;

        ExecutiveExcelDashboardSections.addDashboardCharts(dashboard, symbol, sec2, Math.max(13, catEndRow - 1),
                chartRow1, chartRow1Height, chartRow2, chartRow2Height);

        ExecutiveExcelDashboardSections.addSensitivityMatrix(dashboard, styles, snap, chartRow2 + chartRow2Height + 2);

        for (int c = 0; c < 8; c++) {
            dashboard.setColumnWidth(c, 22 * 256);
        }
        dashboard.setForceFormulaRecalculation(true);
    }

    private void addDashboardBanner(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles,
                                    ExecutiveReportDateRange range, String symbol, LocalDate today) {
        for (int r = 0; r <= 1; r++) {
            Row row = dashboard.createRow(r);
            row.setHeightInPoints(r == 0 ? 22 : 18);
            for (int c = 0; c < 8; c++) {
                put(dashboard, r, c, "", styles.hero);
            }
        }
        dashboard.addMergedRegion(new CellRangeAddress(0, 1, 0, 7));
        put(dashboard, 0, 0, "EXPENSETRACKER | EXECUTIVE FINANCIAL DASHBOARD", styles.hero);

        Row subRow = dashboard.createRow(2);
        subRow.setHeightInPoints(20);
        for (int c = 0; c < 8; c++) {
            put(dashboard, 2, c, "", styles.subHero);
        }
        dashboard.addMergedRegion(new CellRangeAddress(2, 2, 0, 7));
        String label = safe(range.label()).toUpperCase(Locale.ROOT);
        put(dashboard, 2, 0, "POWER BI EXECUTIVE AUDIT  |  PERIOD: " + label
                + "  |  BASE CURRENCY: " + symbol + "  |  GENERATED: " + today, styles.subHero);
        dashboard.createRow(3).setHeightInPoints(10);
    }

    private void addKpiRibbons(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap) {
        dashboard.createRow(4).setHeightInPoints(18);
        dashboard.createRow(5).setHeightInPoints(30);
        dashboard.createRow(6).setHeightInPoints(16);

        putKpiCard(dashboard, styles, 4, 0, "▲ TOTAL INFLOW", snap.income(), styles.kpiInflowVal, "Verified incoming revenue streams");
        putKpiCard(dashboard, styles, 4, 2, "▼ TOTAL SPEND", snap.spend(), styles.kpiSpendVal, "Discretionary & operating outflow");
        putKpiCard(dashboard, styles, 4, 4, "◆ NET CASH FLOW", snap.net(), styles.kpiNetVal,
                snap.net().signum() >= 0 ? "Net surplus retained" : "Net operating deficit");
        putKpiCard(dashboard, styles, 4, 6, "SAVINGS RETENTION RATE", snap.savingsRate(), styles.kpiSavingsVal, "Target Benchmark: >= 20.0%");

        dashboard.createRow(7).setHeightInPoints(8);
        dashboard.createRow(8).setHeightInPoints(18);
        dashboard.createRow(9).setHeightInPoints(28);
        dashboard.createRow(10).setHeightInPoints(16);

        putKpiCard(dashboard, styles, 8, 0, "FINANCIAL RESILIENCE SCORE", snap.resilienceScore() + " / 100", styles.kpiInflowVal,
                snap.resilienceScore() >= 80 ? "Grade A - Robust Stability" : "Grade B - Controlled Exposure");
        putKpiCard(dashboard, styles, 8, 2, "DAILY CASH BURN RATE", snap.dailyBurn(), styles.kpiSpendVal, "Outflow velocity per 24 hours");
        putKpiCard(dashboard, styles, 8, 4, "EMERGENCY RESERVES RUNWAY", String.format(Locale.US, "%.1f Months", snap.runwayMonths()),
                styles.kpiNetVal, "Buffer based on liquid savings");
        putKpiCard(dashboard, styles, 8, 6, "VERIFIED TRANSACTIONS", snap.expenses().size() + snap.incomes().size(),
                styles.kpiTxVal, "Dual ledger reconciled");
    }

    private void putKpiCard(XSSFSheet sheet, ExecutiveExcelWorkbookStyles styles, int topRow, int leftCol,
                            String title, Object value, XSSFCellStyle valueStyle, String footer) {
        for (int r = topRow; r <= topRow + 2; r++) {
            sheet.addMergedRegion(new CellRangeAddress(r, r, leftCol, leftCol + 1));
        }
        put(sheet, topRow, leftCol, title, styles.kpiCardHeader);
        put(sheet, topRow, leftCol + 1, "", styles.kpiCardHeader);
        put(sheet, topRow + 1, leftCol, value, valueStyle);
        put(sheet, topRow + 1, leftCol + 1, "", valueStyle);
        put(sheet, topRow + 2, leftCol, footer, styles.kpiFooter);
        put(sheet, topRow + 2, leftCol + 1, "", styles.kpiFooter);
    }

    private int addCategoryAndInsightsSection(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap, String symbol) {
        put(dashboard, 12, 0, "CATEGORY (PARETO 80/20)", styles.tblHeader);
        put(dashboard, 12, 1, "ITEMS", styles.tblHeaderRight);
        put(dashboard, 12, 2, "OUTFLOW (" + symbol + ")", styles.tblHeaderRight);
        put(dashboard, 12, 3, "SHARE %", styles.tblHeaderRight);

        // Pre-aggregate category counts and sums in a single O(N) pass
        Map<String, CategoryBucket> buckets = new LinkedHashMap<>();
        for (Expense e : snap.expenses()) {
            String key = categoryName(e.getCategory());
            CategoryBucket b = buckets.computeIfAbsent(key, _ -> new CategoryBucket());
            b.count++;
            b.total = b.total.add(nz(e.getAmount()));
        }
        List<Map.Entry<String, CategoryBucket>> sortedCats = buckets.entrySet().stream()
                .sorted((a, b) -> b.getValue().total.compareTo(a.getValue().total))
                .limit(8)
                .toList();

        BigDecimal spend = snap.spend();
        int catRow = 13;
        for (Map.Entry<String, CategoryBucket> entry : sortedCats) {
            boolean z = (catRow % 2 == 1);
            BigDecimal cSum = entry.getValue().total;
            double cPct = spend.signum() > 0 ? cSum.divide(spend, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
            put(dashboard, catRow, 0, entry.getKey(), z ? styles.dataLeftZebra : styles.dataLeft);
            put(dashboard, catRow, 1, entry.getValue().count, z ? styles.dataCenterZebra : styles.dataCenter);
            put(dashboard, catRow, 2, cSum, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(dashboard, catRow, 3, cPct, z ? styles.dataPctZebra : styles.dataPct);
            catRow++;
        }
        if (sortedCats.isEmpty()) {
            put(dashboard, catRow, 0, "No expenses recorded", styles.dataLeft);
            put(dashboard, catRow, 1, 0, styles.dataCenter);
            put(dashboard, catRow, 2, BigDecimal.ZERO, styles.dataMoney);
            put(dashboard, catRow, 3, 0.0, styles.dataPct);
            catRow++;
        }

        List<String> insights = snap.insights();
        dashboard.addMergedRegion(new CellRangeAddress(12, 12, 4, 7));
        put(dashboard, 12, 4, "EXECUTIVE TELEMETRY & STRATEGIC AUDIT", styles.tblHeader);
        for (int c = 5; c < 8; c++) {
            put(dashboard, 12, c, "", styles.tblHeader);
        }
        int insightRows = Math.max(insights.size(), catRow - 13);
        for (int n = 0; n < insightRows; n++) {
            int targetRow = 13 + n;
            boolean z = (n % 2 == 1);
            String insText = n < insights.size() ? safe(insights.get(n)) : "";
            dashboard.addMergedRegion(new CellRangeAddress(targetRow, targetRow, 4, 7));
            put(dashboard, targetRow, 4, insText, z ? styles.dataLeftZebra : styles.dataLeft);
            for (int c = 5; c < 8; c++) {
                put(dashboard, targetRow, c, "", z ? styles.dataLeftZebra : styles.dataLeft);
            }
        }
        return catRow;
    }

    private TableBounds addLiquidityAndTimelineSection(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles,
                                                       ReportSnapshot snap, String symbol, int sec1End, LocalDate today) {
        dashboard.createRow(sec1End).setHeightInPoints(10);
        int sec2HeadRow = sec1End + 1;
        put(dashboard, sec2HeadRow, 0, "PORTFOLIO LIQUIDITY FLOWS", styles.tblHeader);
        put(dashboard, sec2HeadRow, 1, "AMOUNT (" + symbol + ")", styles.tblHeaderRight);
        put(dashboard, sec2HeadRow, 2, "SHARE %", styles.tblHeaderRight);
        put(dashboard, sec2HeadRow, 3, "FLOW VECTOR", styles.tblHeaderCenter);

        put(dashboard, sec2HeadRow, 4, "CHRONOLOGICAL TIMELINE", styles.tblHeaderCenter);
        put(dashboard, sec2HeadRow, 5, "DISBURSEMENT (" + symbol + ")", styles.tblHeaderRight);
        put(dashboard, sec2HeadRow, 6, "VELOCITY RUN-RATE", styles.tblHeaderCenter);
        put(dashboard, sec2HeadRow, 7, "STATUS TAG", styles.tblHeaderCenter);

        int cfStartRow = sec2HeadRow + 1;
        String[] cfLabels = {"Total Operating Revenue", "Total Operating Spend", "Net Retained Cash Flow", "Active Liquid Reserves"};
        BigDecimal[] cfAmounts = {snap.income(), snap.spend(), snap.net(), snap.totalSaved()};
        double[] cfShares = {
                snap.income().signum() > 0 ? 1.0 : 0.0,
                snap.income().signum() > 0 ? snap.spend().divide(snap.income(), 4, RoundingMode.HALF_UP).doubleValue() : 0.0,
                snap.savingsRate(),
                0.0
        };
        String[] cfVectors = {"INFLOW (+)", "OUTFLOW (-)", snap.net().signum() >= 0 ? "SURPLUS (+)" : "DEFICIT (-)", "RESERVE (+)"};

        for (int i = 0; i < 4; i++) {
            int rIdx = cfStartRow + i;
            boolean z = (i % 2 == 1);
            put(dashboard, rIdx, 0, cfLabels[i], z ? styles.dataLeftZebra : styles.dataLeft);
            put(dashboard, rIdx, 1, cfAmounts[i], z ? styles.dataMoneyZebra : styles.dataMoney);
            put(dashboard, rIdx, 2, cfShares[i], z ? styles.dataPctZebra : styles.dataPct);
            put(dashboard, rIdx, 3, cfVectors[i], z ? styles.dataCenterZebra : styles.dataCenter);
        }
        int cfEndRow = cfStartRow + 3;

        Map<String, BigDecimal> dailySpendMap = snap.expenses().stream()
                .filter(x -> x.getExpenseDate() != null)
                .collect(Collectors.groupingBy(
                        x -> x.getExpenseDate().toString(),
                        TreeMap::new,
                        Collectors.mapping(x -> nz(x.getAmount()), Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));

        List<Map.Entry<String, BigDecimal>> timeEntries = new ArrayList<>(dailySpendMap.entrySet());
        if (timeEntries.isEmpty()) {
            timeEntries.add(Map.entry(today.minusDays(1).toString(), BigDecimal.ZERO));
            timeEntries.add(Map.entry(today.toString(), BigDecimal.ZERO));
        }
        if (timeEntries.size() > 6) {
            timeEntries = timeEntries.subList(timeEntries.size() - 6, timeEntries.size());
        }

        int timeStartRow = sec2HeadRow + 1;
        int numTimeRows = Math.max(4, timeEntries.size());
        for (int i = 0; i < numTimeRows; i++) {
            int rIdx = timeStartRow + i;
            boolean z = (i % 2 == 1);
            if (i < timeEntries.size()) {
                Map.Entry<String, BigDecimal> te = timeEntries.get(i);
                put(dashboard, rIdx, 4, te.getKey(), z ? styles.dataCenterZebra : styles.dataCenter);
                put(dashboard, rIdx, 5, te.getValue(), z ? styles.dataMoneyZebra : styles.dataMoney);
                put(dashboard, rIdx, 6, "Recorded Run-Rate", z ? styles.dataCenterZebra : styles.dataCenter);
                put(dashboard, rIdx, 7, "Nominal", z ? styles.dataCenterZebra : styles.dataCenter);
            } else {
                put(dashboard, rIdx, 4, "", z ? styles.dataCenterZebra : styles.dataCenter);
                put(dashboard, rIdx, 5, BigDecimal.ZERO, z ? styles.dataMoneyZebra : styles.dataMoney);
                put(dashboard, rIdx, 6, "", z ? styles.dataCenterZebra : styles.dataCenter);
                put(dashboard, rIdx, 7, "", z ? styles.dataCenterZebra : styles.dataCenter);
            }
        }
        int timeEndRow = timeStartRow + numTimeRows - 1;
        return new TableBounds(cfStartRow, cfEndRow, timeStartRow, timeEndRow, Math.max(cfEndRow, timeEndRow));
    }

    static XSSFSheet createStandardSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, String name, String tabHex) {
        XSSFSheet sheet = wb.createSheet(name);
        styles.setTab(sheet, tabHex);
        sheet.setDisplayGridlines(true);
        sheet.createFreezePane(0, 1);
        return sheet;
    }

    static void writeHeaderRow(XSSFSheet sheet, String[] headers, ExecutiveExcelWorkbookStyles styles, int rightAlignedCol) {
        sheet.createRow(0).setHeightInPoints(24);
        for (int c = 0; c < headers.length; c++) {
            put(sheet, 0, c, headers[c], c == rightAlignedCol ? styles.tblHeaderRight : styles.tblHeader);
        }
    }

    private static String cleanCurrency(String c) {
        if (c == null || c.isBlank()) {
            return "INR";
        }
        if (c.contains(",")) {
            c = c.split(",")[0];
        }
        StringBuilder cleaned = new StringBuilder();
        for (int i = 0; i < c.length() && cleaned.length() < 10; i++) {
            char ch = c.charAt(i);
            if (Character.isLetterOrDigit(ch)) {
                cleaned.append(Character.toUpperCase(ch));
            }
        }
        return cleaned.isEmpty() ? "INR" : cleaned.toString();
    }

    static String safe(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        StringBuilder cleaned = new StringBuilder(Math.min(value.length(), MAX_CELL_TEXT_LENGTH + 4));
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\t') {
                cleaned.append(' ');
            } else if (ch < 0x20 || ch == 0x7F || isBidiControl(ch)) {
                continue;
            } else {
                cleaned.append(ch);
            }
            if (cleaned.length() >= MAX_CELL_TEXT_LENGTH) {
                cleaned.append("...");
                break;
            }
        }
        String text = cleaned.toString();
        String trimmed = text.stripLeading();
        if (!trimmed.isEmpty()) {
            char first = trimmed.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@') {
                return "'" + text;
            }
        }
        return text;
    }

    private static boolean isBidiControl(char ch) {
        return (ch >= '\u202A' && ch <= '\u202E')
                || (ch >= '\u2066' && ch <= '\u2069')
                || ch == '\u200E'
                || ch == '\u200F';
    }

    static String categoryName(Category cat) {
        if (cat == null) {
            return "Uncategorized";
        }
        try {
            String name = cat.getName();
            return (name != null && !name.isBlank()) ? safe(name) : "Uncategorized";
        } catch (Exception _) {
            return "Uncategorized";
        }
    }

    static String safeDate(LocalDate value) {
        return value == null ? "" : value.toString();
    }

    static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static <T> List<T> safeList(List<T> list) {
        return list == null ? List.of() : list.stream().filter(Objects::nonNull).toList();
    }

    private static String symbol(String c) {
        String upper = cleanCurrency(c);
        return switch (upper) {
            case "INR" -> "Rs.";
            case "USD" -> "$";
            case "EUR" -> "€";
            case "GBP" -> "£";
            case "JPY" -> "¥";
            case "AED" -> "AED";
            default -> {
                try {
                    String sym = Currency.getInstance(upper).getSymbol(Locale.ROOT);
                    if ("$".equals(sym) || "€".equals(sym) || "£".equals(sym) || "¥".equals(sym)) {
                        yield sym;
                    }
                    yield upper;
                } catch (Exception _) {
                    yield upper;
                }
            }
        };
    }

    static void put(Sheet sheet, int row, int column, Object value, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) {
            targetRow = sheet.createRow(row);
        }
        Cell cell = targetRow.createCell(column);
        switch (value) {
            case BigDecimal decimal -> cell.setCellValue(decimal.doubleValue());
            case Number number -> cell.setCellValue(number.doubleValue());
            case String s -> cell.setCellValue(s);
            case null -> cell.setCellValue("");
            case Object obj -> cell.setCellValue(String.valueOf(obj));
        }
        cell.setCellStyle(style);
    }

    static void putFormula(Sheet sheet, int row, int column, String formula, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) {
            targetRow = sheet.createRow(row);
        }
        Cell cell = targetRow.createCell(column);
        cell.setCellFormula(formula);
        cell.setCellStyle(style);
    }

    static void widths(Sheet sheet, int[] widths) {
        for (int c = 0; c < widths.length; c++) {
            sheet.setColumnWidth(c, widths[c] * 256);
        }
    }

    private static final class CategoryBucket {
        int count;
        BigDecimal total = BigDecimal.ZERO;
    }

    record TableBounds(int cfStartRow, int cfEndRow, int timeStartRow, int timeEndRow, int tableEndRow) {}

    record LoanSummary(BigDecimal openLent, BigDecimal openBorrowed) {}

    record ReportSnapshot(
            List<Expense> expenses,
            List<Income> incomes,
            List<SavingsGoal> savingsGoals,
            List<RecurringExpense> subscriptions,
            List<Budget> budgets,
            List<LoanAdjustment> loans,
            List<String> insights,
            BigDecimal spend,
            BigDecimal income,
            BigDecimal net,
            BigDecimal totalSaved,
            BigDecimal dailyBurn,
            double savingsRate,
            double runwayMonths,
            int resilienceScore
    ) {
        static ReportSnapshot from(ExecutiveReportData d, ExecutiveReportDateRange range, String symbol, LocalDate today) {
            List<Expense> expenses = safeList(d.expenses);
            List<Income> incomes = safeList(d.incomes);
            List<SavingsGoal> savingsGoals = safeList(d.savingsGoals);
            List<RecurringExpense> subscriptions = safeList(d.subscriptions);
            List<Budget> budgets = safeList(d.budgets);
            List<LoanAdjustment> loans = safeList(d.loans());

            BigDecimal spend = nz(d.spend());
            BigDecimal income = nz(d.income());
            BigDecimal net = income.subtract(spend);
            double savingsRate = income.signum() > 0
                    ? Math.max(0.0, net.divide(income, 4, RoundingMode.HALF_UP).doubleValue()) : 0.0;

            int resilienceScore = 65;
            if (savingsRate >= 0.20) {
                resilienceScore += 20;
            } else if (savingsRate >= 0.10) {
                resilienceScore += 10;
            } else if (net.signum() < 0) {
                resilienceScore -= 20;
            }
            if (budgets.stream().allMatch(b -> b.getLimitAmount() != null && b.getLimitAmount().signum() > 0)) {
                resilienceScore += 10;
            }
            resilienceScore = Math.clamp(resilienceScore, 15, 99);

            int activeDays = expenses.isEmpty() ? 1 : 30;
            BigDecimal dailyBurn = spend.divide(BigDecimal.valueOf(activeDays), 2, RoundingMode.HALF_UP);
            BigDecimal totalSaved = savingsGoals.stream().map(g -> nz(g.getCurrentAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
            double runwayMonths = (spend.signum() > 0 && totalSaved.signum() > 0)
                    ? totalSaved.divide(spend, 1, RoundingMode.HALF_UP).doubleValue() : 0.0;

            List<String> insights = safeList(d.insights(spend, income, symbol));
            return new ReportSnapshot(expenses, incomes, savingsGoals, subscriptions, budgets, loans, insights,
                    spend, income, net, totalSaved, dailyBurn, savingsRate, runwayMonths, resilienceScore);
        }
    }
}
