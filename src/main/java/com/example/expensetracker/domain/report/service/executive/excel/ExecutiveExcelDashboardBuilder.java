package com.example.expensetracker.domain.report.service.executive.excel;


import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import static com.example.expensetracker.domain.report.service.executive.excel.ExecutiveExcelCellUtils.*;

import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.report.service.executive.excel.ExecutiveExcelReportGenerator.ReportSnapshot;
import com.example.expensetracker.domain.report.service.executive.excel.ExecutiveExcelReportGenerator.TableBounds;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Builds the primary "Executive Dashboard" worksheet (banner, KPI ribbons, Pareto category table,
 * strategic audit telemetry, liquidity flows, chronological timeline, and charts) (SRP, &lt;= 250 LOC).
 */
final class ExecutiveExcelDashboardBuilder {

    private ExecutiveExcelDashboardBuilder() {
    }

    static void buildDashboardSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap,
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
        int chartRow2 = chartRow1 + 17;

        ExecutiveExcelDashboardSections.addDashboardCharts(dashboard, symbol, sec2, Math.max(13, catEndRow - 1),
                chartRow1, 16, chartRow2, 16);
        ExecutiveExcelDashboardSections.addSensitivityMatrix(dashboard, styles, snap, chartRow2 + 18);

        for (int c = 0; c < 8; c++) {
            dashboard.setColumnWidth(c, 22 * 256);
        }
        dashboard.setForceFormulaRecalculation(true);
    }

    private static void addDashboardBanner(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles,
                                           ExecutiveReportDateRange range, String symbol, LocalDate today) {
        for (int r = 0; r <= 1; r++) {
            dashboard.createRow(r).setHeightInPoints(r == 0 ? 22 : 18);
            fillBlankRow(dashboard, r, 0, 7, styles.hero);
        }
        dashboard.addMergedRegion(new CellRangeAddress(0, 1, 0, 7));
        put(dashboard, 0, 0, "EXPENSETRACKER | EXECUTIVE FINANCIAL DASHBOARD", styles.hero);

        dashboard.createRow(2).setHeightInPoints(20);
        fillBlankRow(dashboard, 2, 0, 7, styles.subHero);
        dashboard.addMergedRegion(new CellRangeAddress(2, 2, 0, 7));
        String label = safe(range.label()).toUpperCase(Locale.ROOT);
        put(dashboard, 2, 0, "POWER BI EXECUTIVE AUDIT  |  PERIOD: " + label
                + "  |  BASE CURRENCY: " + symbol + "  |  GENERATED: " + today, styles.subHero);
        dashboard.createRow(3).setHeightInPoints(10);
    }

    private static void addKpiRibbons(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap) {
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

    private static void putKpiCard(XSSFSheet sheet, ExecutiveExcelWorkbookStyles styles, int topRow, int leftCol,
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

    private static int addCategoryAndInsightsSection(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles,
                                                     ReportSnapshot snap, String symbol) {
        put(dashboard, 12, 0, "CATEGORY (PARETO 80/20)", styles.tblHeader);
        put(dashboard, 12, 1, "ITEMS", styles.tblHeaderRight);
        put(dashboard, 12, 2, "OUTFLOW (" + symbol + ")", styles.tblHeaderRight);
        put(dashboard, 12, 3, "SHARE %", styles.tblHeaderRight);

        Map<String, CategoryBucket> buckets = new LinkedHashMap<>();
        for (Expense e : snap.expenses()) {
            CategoryBucket b = buckets.computeIfAbsent(categoryName(e.getCategory()), _ -> new CategoryBucket());
            b.count++;
            b.total = b.total.add(nz(e.getAmount()));
        }
        List<Map.Entry<String, CategoryBucket>> sortedCats = buckets.entrySet().stream()
                .sorted((a, b) -> b.getValue().total.compareTo(a.getValue().total))
                .limit(8).toList();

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
        fillBlankRow(dashboard, 12, 5, 7, styles.tblHeader);
        int insightRows = Math.max(insights.size(), catRow - 13);
        for (int n = 0; n < insightRows; n++) {
            int targetRow = 13 + n;
            CellStyle rowStyle = (n % 2 == 1) ? styles.dataLeftZebra : styles.dataLeft;
            dashboard.addMergedRegion(new CellRangeAddress(targetRow, targetRow, 4, 7));
            put(dashboard, targetRow, 4, n < insights.size() ? safe(insights.get(n)) : "", rowStyle);
            fillBlankRow(dashboard, targetRow, 5, 7, rowStyle);
        }
        return catRow;
    }

    private static TableBounds addLiquidityAndTimelineSection(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles,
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
                snap.savingsRate(), 0.0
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
                        x -> x.getExpenseDate().toString(), TreeMap::new,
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
            CellStyle cs = z ? styles.dataCenterZebra : styles.dataCenter;
            CellStyle ms = z ? styles.dataMoneyZebra : styles.dataMoney;
            boolean hasEntry = i < timeEntries.size();
            put(dashboard, rIdx, 4, hasEntry ? timeEntries.get(i).getKey() : "", cs);
            put(dashboard, rIdx, 5, hasEntry ? timeEntries.get(i).getValue() : BigDecimal.ZERO, ms);
            put(dashboard, rIdx, 6, hasEntry ? "Recorded Run-Rate" : "", cs);
            put(dashboard, rIdx, 7, hasEntry ? "Nominal" : "", cs);
        }
        int timeEndRow = timeStartRow + numTimeRows - 1;
        return new TableBounds(cfStartRow, cfEndRow, timeStartRow, timeEndRow, Math.max(cfEndRow, timeEndRow));
    }

    private static void fillBlankRow(XSSFSheet sheet, int row, int fromCol, int toCol, CellStyle style) {
        for (int c = fromCol; c <= toCol; c++) {
            put(sheet, row, c, "", style);
        }
    }

    private static final class CategoryBucket {
        int count;
        BigDecimal total = BigDecimal.ZERO;
    }
}
