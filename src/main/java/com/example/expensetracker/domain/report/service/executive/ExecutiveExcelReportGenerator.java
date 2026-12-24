package com.example.expensetracker.domain.report.service.executive;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.model.LoanType;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Currency;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xddf.usermodel.chart.AxisCrosses;
import org.apache.poi.xddf.usermodel.chart.AxisPosition;
import org.apache.poi.xddf.usermodel.chart.BarDirection;
import org.apache.poi.xddf.usermodel.chart.ChartTypes;
import org.apache.poi.xddf.usermodel.chart.LegendPosition;
import org.apache.poi.xddf.usermodel.chart.XDDFBarChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFCategoryAxis;
import org.apache.poi.xddf.usermodel.chart.XDDFChartLegend;
import org.apache.poi.xddf.usermodel.chart.XDDFDataSource;
import org.apache.poi.xddf.usermodel.chart.XDDFDataSourcesFactory;
import org.apache.poi.xddf.usermodel.chart.XDDFDoughnutChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFLineChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFNumericalDataSource;
import org.apache.poi.xddf.usermodel.chart.XDDFValueAxis;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFChart;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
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
    private static final BigDecimal PCT_90 = new BigDecimal("0.9");
    private static final BigDecimal PCT_110 = new BigDecimal("1.1");
    private static final BigDecimal PCT_120 = new BigDecimal("1.2");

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
            buildIncomeLedgerSheet(wb, styles, snap.incomes(), symbol);
            buildExpenseLedgerSheet(wb, styles, snap.expenses(), symbol);
            buildSavingsGoalsSheet(wb, styles, snap.savingsGoals(), symbol);
            buildSubscriptionsSheet(wb, styles, snap.subscriptions(), symbol);
            buildBudgetsSheet(wb, styles, snap.budgets(), symbol);
            buildCashFlowSheet(wb, styles, snap.incomes(), snap.expenses(), symbol);
            buildDimDateSheet(wb, styles, snap.incomes(), snap.expenses(), today);
            buildDimCategorySheet(wb, styles, snap.expenses(), snap.budgets(), symbol);
            LoanSummary loanSummary = buildLoansSheet(wb, styles, snap.loans());
            buildAdvancedAnalysisSheet(wb, styles, snap, loanSummary, symbol, range, today);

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

        addDashboardCharts(dashboard, symbol, sec2, Math.max(13, catEndRow - 1),
                chartRow1, chartRow1Height, chartRow2, chartRow2Height);

        addSensitivityMatrix(dashboard, styles, snap, chartRow2 + chartRow2Height + 2);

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
        String label = range.label() != null ? safe(range.label()).toUpperCase(Locale.ROOT) : "ALL TIME";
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

    private void addDashboardCharts(XSSFSheet dashboard, String symbol, TableBounds sec2, int catEndPlotRow,
                                    int chartRow1, int chartRow1Height, int chartRow2, int chartRow2Height) {
        try {
            XSSFDrawing drawing = dashboard.createDrawingPatriarch();

            XSSFClientAnchor anchor1 = drawing.createAnchor(0, 0, 0, 0, 0, chartRow1, 4, chartRow1 + chartRow1Height);
            XSSFChart chart1 = drawing.createChart(anchor1);
            chart1.setTitleText("CASH FLOW DYNAMICS & LIQUIDITY (" + symbol + ")");
            chart1.setTitleOverlay(false);
            XDDFChartLegend legend1 = chart1.getOrAddLegend();
            legend1.setPosition(LegendPosition.TOP_RIGHT);
            legend1.setOverlay(false);
            XDDFCategoryAxis bAxis1 = chart1.createCategoryAxis(AxisPosition.BOTTOM);
            XDDFValueAxis lAxis1 = chart1.createValueAxis(AxisPosition.LEFT);
            lAxis1.setCrosses(AxisCrosses.AUTO_ZERO);
            XDDFBarChartData barChart = (XDDFBarChartData) chart1.createData(ChartTypes.BAR, bAxis1, lAxis1);
            barChart.setBarDirection(BarDirection.COL);
            XDDFDataSource<String> cfCategories = XDDFDataSourcesFactory.fromStringCellRange(
                    dashboard, new CellRangeAddress(sec2.cfStartRow(), sec2.cfEndRow(), 0, 0));
            XDDFNumericalDataSource<Double> cfValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashboard, new CellRangeAddress(sec2.cfStartRow(), sec2.cfEndRow(), 1, 1));
            barChart.addSeries(cfCategories, cfValues).setTitle("Portfolio Dynamics (" + symbol + ")", null);
            chart1.plot(barChart);

            XSSFClientAnchor anchor2 = drawing.createAnchor(0, 0, 0, 0, 4, chartRow1, 8, chartRow1 + chartRow1Height);
            XSSFChart chart2 = drawing.createChart(anchor2);
            chart2.setTitleText("EXPENDITURE ALLOCATION & COST DRIVERS");
            chart2.setTitleOverlay(false);
            XDDFChartLegend legend2 = chart2.getOrAddLegend();
            legend2.setPosition(LegendPosition.RIGHT);
            legend2.setOverlay(false);
            XDDFDoughnutChartData donutChart = (XDDFDoughnutChartData) chart2.createData(ChartTypes.DOUGHNUT, null, null);
            donutChart.setHoleSize(55);
            donutChart.setVaryColors(true);
            XDDFDataSource<String> catCategories = XDDFDataSourcesFactory.fromStringCellRange(
                    dashboard, new CellRangeAddress(13, catEndPlotRow, 0, 0));
            XDDFNumericalDataSource<Double> catValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashboard, new CellRangeAddress(13, catEndPlotRow, 2, 2));
            donutChart.addSeries(catCategories, catValues).setTitle("Expenditure Breakdown", null);
            chart2.plot(donutChart);

            XSSFClientAnchor anchor3 = drawing.createAnchor(0, 0, 0, 0, 0, chartRow2, 8, chartRow2 + chartRow2Height);
            XSSFChart chart3 = drawing.createChart(anchor3);
            chart3.setTitleText("CHRONOLOGICAL DISBURSEMENT VELOCITY & RUN-RATE (" + symbol + ")");
            chart3.setTitleOverlay(false);
            XDDFChartLegend legend3 = chart3.getOrAddLegend();
            legend3.setPosition(LegendPosition.TOP_RIGHT);
            legend3.setOverlay(false);
            XDDFCategoryAxis bAxis3 = chart3.createCategoryAxis(AxisPosition.BOTTOM);
            XDDFValueAxis lAxis3 = chart3.createValueAxis(AxisPosition.LEFT);
            lAxis3.setCrosses(AxisCrosses.AUTO_ZERO);
            XDDFLineChartData lineChart = (XDDFLineChartData) chart3.createData(ChartTypes.LINE, bAxis3, lAxis3);
            lineChart.setVaryColors(false);
            XDDFDataSource<String> timeCategories = XDDFDataSourcesFactory.fromStringCellRange(
                    dashboard, new CellRangeAddress(sec2.timeStartRow(), sec2.timeEndRow(), 4, 4));
            XDDFNumericalDataSource<Double> timeValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashboard, new CellRangeAddress(sec2.timeStartRow(), sec2.timeEndRow(), 5, 5));
            lineChart.addSeries(timeCategories, timeValues).setTitle("Daily Outflow (" + symbol + ")", null);
            chart3.plot(lineChart);
        } catch (Exception chartEx) {
            log.warn("Executive Dashboard XDDF chart rendering note: {}", LoggingUtils.sanitize(chartEx.getMessage()), chartEx);
        }
    }

    private void addSensitivityMatrix(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap, int sensStartRow) {
        dashboard.createRow(sensStartRow).setHeightInPoints(10);
        int sensHeadRow = sensStartRow + 1;
        dashboard.addMergedRegion(new CellRangeAddress(sensHeadRow, sensHeadRow, 0, 7));
        put(dashboard, sensHeadRow, 0, "4. WHAT-IF SCENARIO & FINANCIAL SENSITIVITY MATRIX (POWER BI WHAT-IF PARAMETERS)", styles.tblHeader);
        for (int c = 1; c < 8; c++) {
            put(dashboard, sensHeadRow, c, "", styles.tblHeader);
        }

        int sensSubRow = sensHeadRow + 1;
        put(dashboard, sensSubRow, 0, "SPEND CUT / INFLOW SHOCK", styles.tblHeader);
        put(dashboard, sensSubRow, 1, "-10% REVENUE SHOCK", styles.tblHeaderRight);
        put(dashboard, sensSubRow, 2, "BASELINE REVENUE (0%)", styles.tblHeaderRight);
        put(dashboard, sensSubRow, 3, "+10% REVENUE EXPANSION", styles.tblHeaderRight);
        put(dashboard, sensSubRow, 4, "+20% REVENUE EXPANSION", styles.tblHeaderRight);
        put(dashboard, sensSubRow, 5, "SURPLUS / DEFICIT", styles.tblHeaderCenter);
        put(dashboard, sensSubRow, 6, "LIQUIDITY RUNWAY", styles.tblHeaderCenter);
        put(dashboard, sensSubRow, 7, "STRATEGIC POSTURE", styles.tblHeaderCenter);

        String[] cutLabels = {
                "Baseline Spend (0% Cut)", "Moderate Spend Cut (-10%)",
                "Aggressive Spend Cut (-20%)", "Austerity Spend Cut (-30%)"
        };
        BigDecimal[] spendFactors = {
                BigDecimal.ONE, new BigDecimal("0.90"), new BigDecimal("0.80"), new BigDecimal("0.70")
        };
        String[] postures = {"Status Quo", "Defensive Cushion", "Active Optimization", "Aggressive Wealth Building"};

        for (int i = 0; i < 4; i++) {
            int rIdx = sensSubRow + 1 + i;
            boolean z = (i % 2 == 1);
            BigDecimal factor = spendFactors[i];
            BigDecimal adjSpend = snap.spend().multiply(factor);
            BigDecimal revMinus10 = snap.income().multiply(PCT_90).subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);
            BigDecimal revBase = snap.income().subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);
            BigDecimal revPlus10 = snap.income().multiply(PCT_110).subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);
            BigDecimal revPlus20 = snap.income().multiply(PCT_120).subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);

            put(dashboard, rIdx, 0, cutLabels[i], z ? styles.dataLeftZebra : styles.dataLeft);
            put(dashboard, rIdx, 1, revMinus10, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(dashboard, rIdx, 2, revBase, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(dashboard, rIdx, 3, revPlus10, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(dashboard, rIdx, 4, revPlus20, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(dashboard, rIdx, 5, revBase.signum() >= 0 ? "SURPLUS" : "DEFICIT", z ? styles.dataCenterZebra : styles.dataCenter);
            put(dashboard, rIdx, 6, snap.runwayMonths() > 0
                    ? String.format(Locale.US, "%.1f Mo", snap.runwayMonths() / factor.doubleValue()) : "0.0 Mo",
                    z ? styles.dataCenterZebra : styles.dataCenter);
            put(dashboard, rIdx, 7, postures[i], z ? styles.dataCenterZebra : styles.dataCenter);
        }
    }

    private void buildIncomeLedgerSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<Income> incomes, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Income Ledger", "059669");
        String[] ih = {"Date", "Source", "Description", "Amount (" + symbol + ")", "Kind", "Frequency"};
        writeHeaderRow(sheet, ih, styles, 3);
        int row = 1;
        for (Income x : incomes) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            IncomeKind kind = IncomeRules.effectiveKind(x);
            String kindLabel = kind == IncomeKind.CUSTODY ? "CUSTODY (Excluded)" : kind.name();
            String freqRaw = safe(x.getFrequency());
            String freqLabel = !freqRaw.isBlank() ? freqRaw : (Boolean.TRUE.equals(x.getIsRecurring()) ? "RECURRING" : "ONE-TIME");
            put(sheet, row, 0, safeDate(x.getIncomeDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 1, safe(x.getSource()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 2, safe(x.getDescription()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 3, nz(x.getAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 4, kindLabel, z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 5, freqLabel, z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, ih.length - 1));
            sheet.createRow(row).setHeightInPoints(22);
            put(sheet, row, 2, "TOTAL INFLOW (" + symbol + "):", styles.totalLabel);
            putFormula(sheet, row, 3, "SUMIF(E2:E" + row + ",\"<>CUSTODY (Excluded)\",D2:D" + row + ")", styles.totalMoney);
        }
        widths(sheet, new int[]{16, 24, 42, 18, 22, 16});
    }

    private void buildExpenseLedgerSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<Expense> expenses, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Expense Ledger", "E11D48");
        String[] eh = {"Date", "Category", "Description", "Amount (" + symbol + ")", "Recurring", "Z-Score Outlier Tag"};
        writeHeaderRow(sheet, eh, styles, 3);

        int count = expenses.size();
        double mean = 0.0;
        double stdDev = 0.0;
        if (count >= 3) {
            double sum = 0.0;
            for (Expense ex : expenses) {
                sum += nz(ex.getAmount()).doubleValue();
            }
            mean = sum / count;
            double sumSq = 0.0;
            for (Expense ex : expenses) {
                double diff = nz(ex.getAmount()).doubleValue() - mean;
                sumSq += diff * diff;
            }
            stdDev = Math.sqrt(sumSq / (count - 1));
        }
        double outlierThreshold = mean + (2.0 * stdDev);

        int row = 1;
        for (Expense x : expenses) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            put(sheet, row, 0, safeDate(x.getExpenseDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 1, categoryName(x.getCategory()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 2, safe(x.getDescription()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 3, nz(x.getAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 4, x.isRecurring() ? "Yes" : "No", z ? styles.dataCenterZebra : styles.dataCenter);
            String tag = (count >= 3 && stdDev > 0.0001 && nz(x.getAmount()).doubleValue() > outlierThreshold)
                    ? "[STATISTICAL SURGE] (Z > 2.0)" : "NOMINAL";
            put(sheet, row, 5, tag, z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, eh.length - 1));
            sheet.createRow(row).setHeightInPoints(22);
            put(sheet, row, 2, "TOTAL OUTFLOW (" + symbol + "):", styles.totalLabel);
            putFormula(sheet, row, 3, "SUM(D2:D" + row + ")", styles.totalMoney);
        }
        widths(sheet, new int[]{16, 24, 46, 18, 14, 30});
    }

    private void buildSavingsGoalsSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<SavingsGoal> goals, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Savings Goals", "7C3AED");
        String[] sh = {"Goal", "Target Amount (" + symbol + ")", "Current Saved (" + symbol + ")", "Progress",
                "Target Date", "Status", "Recurring", "Next Due"};
        sheet.createRow(0).setHeightInPoints(24);
        for (int c = 0; c < sh.length; c++) {
            put(sheet, 0, c, sh[c], (c >= 1 && c <= 3) ? styles.tblHeaderRight : styles.tblHeader);
        }
        int row = 1;
        for (SavingsGoal x : goals) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            BigDecimal target = nz(x.getTargetAmount());
            BigDecimal saved = nz(x.getCurrentAmount());
            double pct = target.signum() > 0 ? saved.divide(target, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
            put(sheet, row, 0, safe(x.getName()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 1, target, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 2, saved, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 3, pct, z ? styles.dataPctZebra : styles.dataPct);
            put(sheet, row, 4, safeDate(x.getTargetDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 5, safe(x.getStatus()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 6, Boolean.TRUE.equals(x.getIsRecurring()) ? "Yes" : "No", z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 7, safeDate(x.getNextDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, sh.length - 1));
        }
        widths(sheet, new int[]{28, 20, 20, 14, 16, 16, 12, 16});
    }

    private void buildSubscriptionsSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<RecurringExpense> subs, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Subscriptions", "D97706");
        String[] rh = {"Subscription", "Amount (" + symbol + ")", "Frequency", "Next Due", "Category"};
        writeHeaderRow(sheet, rh, styles, 1);
        int row = 1;
        for (RecurringExpense x : subs) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            put(sheet, row, 0, safe(x.getDescription()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 1, nz(x.getAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 2, safe(x.getFrequency()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 3, safeDate(x.getNextDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 4, categoryName(x.getCategory()), z ? styles.dataLeftZebra : styles.dataLeft);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, rh.length - 1));
        }
        widths(sheet, new int[]{32, 18, 16, 16, 24});
    }

    private void buildBudgetsSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<Budget> budgets, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Budgets", "0D9488");
        String[] bh = {"Category", "Limit (" + symbol + ")", "Period", "Start Date", "End Date", "Interval Days"};
        writeHeaderRow(sheet, bh, styles, 1);
        int row = 1;
        for (Budget x : budgets) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            put(sheet, row, 0, categoryName(x.getCategory()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, row, 1, nz(x.getLimitAmount()), z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 2, safe(x.getPeriod()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 3, safeDate(x.getStartDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 4, safeDate(x.getEndDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 5, x.getIntervalDays() == null ? "" : x.getIntervalDays(), z ? styles.dataCenterZebra : styles.dataCenter);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, bh.length - 1));
        }
        widths(sheet, new int[]{24, 18, 16, 16, 16, 16});
    }

    private void buildCashFlowSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles,
                                    List<Income> incomes, List<Expense> expenses, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Cash Flow", "0284C7");
        String[] fh = {"Month", "Income (" + symbol + ")", "Spend (" + symbol + ")", "Net (" + symbol + ")"};
        sheet.createRow(0).setHeightInPoints(24);
        for (int c = 0; c < fh.length; c++) {
            put(sheet, 0, c, fh[c], c > 0 ? styles.tblHeaderRight : styles.tblHeader);
        }
        Map<String, BigDecimal> im = incomes.stream()
                .filter(x -> x.getIncomeDate() != null && IncomeRules.countsTowardIncome(x))
                .collect(Collectors.groupingBy(x -> x.getIncomeDate().withDayOfMonth(1).toString(),
                        Collectors.mapping(x -> nz(x.getAmount()), Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));
        Map<String, BigDecimal> em = expenses.stream()
                .filter(x -> x.getExpenseDate() != null)
                .collect(Collectors.groupingBy(x -> x.getExpenseDate().withDayOfMonth(1).toString(),
                        Collectors.mapping(x -> nz(x.getAmount()), Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));

        Set<String> months = new TreeSet<>();
        months.addAll(im.keySet());
        months.addAll(em.keySet());
        int row = 1;
        for (String m : months) {
            sheet.createRow(row).setHeightInPoints(20);
            boolean z = (row % 2 == 0);
            BigDecimal i = im.getOrDefault(m, BigDecimal.ZERO);
            BigDecimal e = em.getOrDefault(m, BigDecimal.ZERO);
            put(sheet, row, 0, m, z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, row, 1, i, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 2, e, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, row, 3, i.subtract(e), z ? styles.dataMoneyZebra : styles.dataMoney);
            row++;
        }
        if (row > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, row - 1, 0, fh.length - 1));
        }
        widths(sheet, new int[]{20, 20, 20, 20});
    }

    private void buildDimDateSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles,
                                   List<Income> incomes, List<Expense> expenses, LocalDate today) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Dim_Date", "475569");
        String[] ddh = {"DateKey", "FullDate", "Year", "Quarter", "Month", "MonthName", "DayOfWeek", "IsWeekend", "FiscalPeriod"};
        writeHeaderRow(sheet, ddh, styles, -1);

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
            put(sheet, dRow, 0, dateKey, z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, dRow, 1, dt.toString(), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, dRow, 2, dt.getYear(), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, dRow, 3, "Q" + qtr, z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, dRow, 4, dt.getMonthValue(), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, dRow, 5, dt.getMonth().name(), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, dRow, 6, dt.getDayOfWeek().name(), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, dRow, 7, isWknd ? "Yes" : "No", z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, dRow, 8, "FY" + dt.getYear() + "-P" + dt.getMonthValue(), z ? styles.dataCenterZebra : styles.dataCenter);
            dRow++;
        }
        sheet.setAutoFilter(new CellRangeAddress(0, dRow - 1, 0, ddh.length - 1));
        widths(sheet, new int[]{14, 16, 12, 12, 12, 18, 18, 14, 16});
    }

    private void buildDimCategorySheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles,
                                       List<Expense> expenses, List<Budget> budgets, String symbol) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Dim_Category", "64748B");
        String[] dch = {"CategoryKey", "CategoryName", "MacroClassification", "BudgetLimit (" + symbol + ")", "TargetBenchmark"};
        writeHeaderRow(sheet, dch, styles, 3);

        Map<String, BigDecimal> catBudgetMap = new HashMap<>();
        budgets.forEach(b -> catBudgetMap.put(categoryName(b.getCategory()), nz(b.getLimitAmount())));
        Set<String> allCategoryNames = new TreeSet<>();
        expenses.forEach(x -> allCategoryNames.add(categoryName(x.getCategory())));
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
            put(sheet, cRow, 0, cRow, z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, cRow, 1, cName, z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, cRow, 2, macro, z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, cRow, 3, catBudgetMap.getOrDefault(cName, BigDecimal.ZERO), z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, cRow, 4, target, z ? styles.dataCenterZebra : styles.dataCenter);
            cRow++;
        }
        sheet.setAutoFilter(new CellRangeAddress(0, cRow - 1, 0, dch.length - 1));
        widths(sheet, new int[]{16, 26, 28, 22, 24});
    }

    private LoanSummary buildLoansSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<LoanAdjustment> loans) {
        XSSFSheet sheet = createStandardSheet(wb, styles, "Loans & Adjustments", "BE4B56");
        String[] lh = {"Date", "Counterparty", "Type", "Amount", "Due Date", "Status", "Notes"};
        sheet.createRow(0).setHeightInPoints(26);
        for (int i = 0; i < lh.length; i++) {
            XSSFCellStyle hdr = i == 3 ? styles.tblHeaderRight
                    : (i == 0 || i == 2 || i == 4 || i == 5 ? styles.tblHeaderCenter : styles.tblHeader);
            put(sheet, 0, i, lh[i], hdr);
        }
        int lRow = 1;
        BigDecimal openLent = BigDecimal.ZERO;
        BigDecimal openBorrowed = BigDecimal.ZERO;
        for (LoanAdjustment ln : loans) {
            boolean z = (lRow % 2 == 0);
            sheet.createRow(lRow).setHeightInPoints(22);
            BigDecimal amt = nz(ln.getAmount());
            String typeStr = ln.getType() != null ? ln.getType().name() : "LENT";
            boolean settled = ln.isSettled();
            if (!settled) {
                if (ln.getType() == LoanType.BORROWED) {
                    openBorrowed = openBorrowed.add(amt);
                } else {
                    openLent = openLent.add(amt);
                }
            }
            put(sheet, lRow, 0, safeDate(ln.getAdjustmentDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, lRow, 1, safe(ln.getCounterparty()), z ? styles.dataLeftZebra : styles.dataLeft);
            put(sheet, lRow, 2, typeStr, z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, lRow, 3, amt, z ? styles.dataMoneyZebra : styles.dataMoney);
            put(sheet, lRow, 4, safeDate(ln.getDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, lRow, 5, settled ? "SETTLED" : "OPEN", z ? styles.dataCenterZebra : styles.dataCenter);
            put(sheet, lRow, 6, safe(ln.getNotes()), z ? styles.dataLeftZebra : styles.dataLeft);
            lRow++;
        }
        if (lRow == 1) {
            sheet.createRow(1).setHeightInPoints(22);
            put(sheet, 1, 0, "—", styles.dataCenter);
            put(sheet, 1, 1, "No peer loans or adjustments recorded", styles.dataLeft);
            put(sheet, 1, 2, "—", styles.dataCenter);
            put(sheet, 1, 3, BigDecimal.ZERO, styles.dataMoney);
            put(sheet, 1, 4, "—", styles.dataCenter);
            put(sheet, 1, 5, "—", styles.dataCenter);
            put(sheet, 1, 6, "", styles.dataLeft);
            lRow = 2;
        }
        int lastLoanRow = lRow;
        sheet.createRow(lRow).setHeightInPoints(24);
        put(sheet, lRow, 2, "OPEN RECEIVABLES (LENT)", styles.totalLabel);
        putFormula(sheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"LENT\",F2:F" + lastLoanRow + ",\"OPEN\")", styles.totalMoney);
        lRow++;
        sheet.createRow(lRow).setHeightInPoints(24);
        put(sheet, lRow, 2, "OPEN PAYABLES (BORROWED)", styles.totalLabel);
        putFormula(sheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"BORROWED\",F2:F" + lastLoanRow + ",\"OPEN\")", styles.totalMoney);
        lRow++;
        sheet.createRow(lRow).setHeightInPoints(24);
        put(sheet, lRow, 2, "NET LOAN POSITION", styles.totalLabel);
        putFormula(sheet, lRow, 3, "D" + (lastLoanRow + 1) + "-D" + (lastLoanRow + 2), styles.totalMoney);
        sheet.setAutoFilter(new CellRangeAddress(0, lastLoanRow - 1, 0, lh.length - 1));
        widths(sheet, new int[]{14, 24, 14, 18, 14, 14, 38});
        return new LoanSummary(openLent, openBorrowed);
    }

    private void buildAdvancedAnalysisSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, ReportSnapshot snap,
                                            LoanSummary loans, String symbol, ExecutiveReportDateRange range, LocalDate today) {
        XSSFSheet advSheet = wb.createSheet("Advanced Analysis");
        styles.setTab(advSheet, "D4AE6D");
        advSheet.setDisplayGridlines(false);
        for (int r = 0; r <= 1; r++) {
            advSheet.createRow(r).setHeightInPoints(r == 0 ? 26 : 18);
            for (int c = 0; c < 4; c++) {
                put(advSheet, r, c, "", r == 0 ? styles.hero : styles.subHero);
            }
        }
        advSheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 3));
        advSheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 3));
        put(advSheet, 0, 0, "ADVANCED FINANCIAL INTELLIGENCE & DIAGNOSTICS", styles.hero);
        put(advSheet, 1, 0, "Ratios, Burn-Rate, Budget Utilization, Savings Progress & Loan-Adjusted Liquidity  |  " + safe(range.label()), styles.subHero);

        advSheet.createRow(3).setHeightInPoints(26);
        String[] ah = {"Diagnostic Metric", "Value", "Benchmark / Signal", "Category"};
        for (int i = 0; i < ah.length; i++) {
            put(advSheet, 3, i, ah[i], i == 1 ? styles.tblHeaderRight : styles.tblHeader);
        }

        BigDecimal fixedSpend = snap.expenses().stream().filter(Expense::isRecurring)
                .map(x -> nz(x.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalBudgetCap = snap.budgets().stream()
                .map(b -> nz(b.getLimitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal goalSaved = snap.totalSaved();
        BigDecimal goalTarget = snap.savingsGoals().stream()
                .map(g -> nz(g.getTargetAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal netLoanPos = loans.openLent().subtract(loans.openBorrowed());
        BigDecimal adjLiquidity = snap.net().add(netLoanPos);
        BigDecimal advDailyBurn = snap.spend().divide(BigDecimal.valueOf(Math.max(1, today.getDayOfMonth())), 2, RoundingMode.HALF_UP);
        BigDecimal projected30d = advDailyBurn.multiply(BigDecimal.valueOf(30));
        double fixedRatio = snap.spend().signum() > 0 ? fixedSpend.divide(snap.spend(), 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
        double budgetUtil = totalBudgetCap.signum() > 0 ? snap.spend().divide(totalBudgetCap, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
        double goalPct = goalTarget.signum() > 0 ? goalSaved.divide(goalTarget, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;

        Object[][] advRows = {
                {"Total Verified Inflow", snap.income(), "Primary cash inflow", "Cash Flow", "MONEY"},
                {"Total Net Outflow", snap.spend(), "Expenses net of reimbursements", "Cash Flow", "MONEY"},
                {"Net Cash Surplus / Deficit", snap.net(), snap.net().signum() >= 0 ? "Positive retention" : "Overspending alert", "Cash Flow", "MONEY"},
                {"Capital Savings Rate", snap.savingsRate(), snap.savingsRate() >= 0.20 ? "Healthy (>= 20%)" : "Below 20% target", "Ratios", "PCT"},
                {"Fixed / Recurring Spend Share", fixedRatio, fixedRatio <= 0.50 ? "Within 50% Needs rule" : "High fixed burden", "Ratios", "PCT"},
                {"Daily Burn Rate", advDailyBurn, "Average daily outflow velocity", "Velocity", "MONEY"},
                {"30-Day Run-Rate Projection", projected30d, "Projected monthly spend at current pace", "Velocity", "MONEY"},
                {"Total Configured Budget Cap", totalBudgetCap, snap.budgets().size() + " active category limits", "Budgets", "MONEY"},
                {"Overall Budget Utilization", budgetUtil, budgetUtil <= 0.85 ? "On track" : "Approaching / over cap", "Budgets", "PCT"},
                {"Savings Goals Funded Progress", goalPct, symbol + " " + ExecutiveReportData.fmt(goalSaved) + " / " + symbol + " " + ExecutiveReportData.fmt(goalTarget), "Goals", "PCT"},
                {"Open Peer Receivables (Lent)", loans.openLent(), "Unsettled amounts owed to you", "Loans", "MONEY"},
                {"Open Peer Payables (Borrowed)", loans.openBorrowed(), "Unsettled amounts you owe", "Loans", "MONEY"},
                {"Net Peer Loan Position", netLoanPos, netLoanPos.signum() >= 0 ? "Net lender" : "Net borrower", "Loans", "MONEY"},
                {"Loan-Adjusted Net Liquidity", adjLiquidity, "Net cash flow + unsettled loan balance", "Net Worth", "MONEY"},
        };
        for (int i = 0; i < advRows.length; i++) {
            int r = 4 + i;
            boolean z = (i % 2 == 1);
            advSheet.createRow(r).setHeightInPoints(23);
            put(advSheet, r, 0, String.valueOf(advRows[i][0]), z ? styles.dataLeftZebra : styles.dataLeft);
            if ("PCT".equals(advRows[i][4])) {
                put(advSheet, r, 1, ((Number) advRows[i][1]).doubleValue(), z ? styles.dataPctZebra : styles.dataPct);
            } else {
                put(advSheet, r, 1, (BigDecimal) advRows[i][1], z ? styles.dataMoneyZebra : styles.dataMoney);
            }
            put(advSheet, r, 2, String.valueOf(advRows[i][2]), z ? styles.dataLeftZebra : styles.dataLeft);
            put(advSheet, r, 3, String.valueOf(advRows[i][3]), z ? styles.dataCenterZebra : styles.dataCenter);
        }
        widths(advSheet, new int[]{34, 20, 38, 16});
    }

    private static XSSFSheet createStandardSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, String name, String tabHex) {
        XSSFSheet sheet = wb.createSheet(name);
        styles.setTab(sheet, tabHex);
        sheet.setDisplayGridlines(true);
        sheet.createFreezePane(0, 1);
        return sheet;
    }

    private static void writeHeaderRow(XSSFSheet sheet, String[] headers, ExecutiveExcelWorkbookStyles styles, int rightAlignedCol) {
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

    private static String categoryName(Category cat) {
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

    private static String safeDate(LocalDate value) {
        return value == null ? "" : value.toString();
    }

    private static BigDecimal nz(BigDecimal value) {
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

    private static void put(Sheet sheet, int row, int column, Object value, CellStyle style) {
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

    private static void putFormula(Sheet sheet, int row, int column, String formula, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) {
            targetRow = sheet.createRow(row);
        }
        Cell cell = targetRow.createCell(column);
        cell.setCellFormula(formula);
        cell.setCellStyle(style);
    }

    private static void widths(Sheet sheet, int[] widths) {
        for (int c = 0; c < widths.length; c++) {
            sheet.setColumnWidth(c, widths[c] * 256);
        }
    }

    private static final class CategoryBucket {
        int count;
        BigDecimal total = BigDecimal.ZERO;
    }

    private record TableBounds(int cfStartRow, int cfEndRow, int timeStartRow, int timeEndRow, int tableEndRow) {}

    private record LoanSummary(BigDecimal openLent, BigDecimal openBorrowed) {}

    private record ReportSnapshot(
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
