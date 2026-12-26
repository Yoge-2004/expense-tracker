package com.example.expensetracker.domain.report.service.executive;

import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import com.example.expensetracker.domain.loan.model.LoanType;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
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
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Package-private writers for executive dashboard XDDF charts, sensitivity matrix,
 * loans ledger, and advanced diagnostics tab (SRP extraction from {@link ExecutiveExcelReportGenerator}).
 */
@Slf4j
final class ExecutiveExcelDashboardSections {

    private ExecutiveExcelDashboardSections() {}

    static void addDashboardCharts(XSSFSheet dashboard, String symbol, ExecutiveExcelReportGenerator.TableBounds sec2, int catEndPlotRow,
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

    static void addSensitivityMatrix(XSSFSheet dashboard, ExecutiveExcelWorkbookStyles styles, ExecutiveExcelReportGenerator.ReportSnapshot snap, int sensStartRow) {
        dashboard.createRow(sensStartRow).setHeightInPoints(10);
        int sensHeadRow = sensStartRow + 1;
        dashboard.addMergedRegion(new CellRangeAddress(sensHeadRow, sensHeadRow, 0, 7));
        ExecutiveExcelReportGenerator.put(dashboard, sensHeadRow, 0, "4. WHAT-IF SCENARIO & FINANCIAL SENSITIVITY MATRIX (POWER BI WHAT-IF PARAMETERS)", styles.tblHeader);
        for (int c = 1; c < 8; c++) {
            ExecutiveExcelReportGenerator.put(dashboard, sensHeadRow, c, "", styles.tblHeader);
        }

        int sensSubRow = sensHeadRow + 1;
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 0, "SPEND CUT / INFLOW SHOCK", styles.tblHeader);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 1, "-10% REVENUE SHOCK", styles.tblHeaderRight);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 2, "BASELINE REVENUE (0%)", styles.tblHeaderRight);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 3, "+10% REVENUE EXPANSION", styles.tblHeaderRight);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 4, "+20% REVENUE EXPANSION", styles.tblHeaderRight);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 5, "SURPLUS / DEFICIT", styles.tblHeaderCenter);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 6, "LIQUIDITY RUNWAY", styles.tblHeaderCenter);
        ExecutiveExcelReportGenerator.put(dashboard, sensSubRow, 7, "STRATEGIC POSTURE", styles.tblHeaderCenter);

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
            BigDecimal revMinus10 = snap.income().multiply(ExecutiveExcelReportGenerator.PCT_90).subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);
            BigDecimal revBase = snap.income().subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);
            BigDecimal revPlus10 = snap.income().multiply(ExecutiveExcelReportGenerator.PCT_110).subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);
            BigDecimal revPlus20 = snap.income().multiply(ExecutiveExcelReportGenerator.PCT_120).subtract(adjSpend).setScale(2, RoundingMode.HALF_UP);

            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 0, cutLabels[i], z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 1, revMinus10, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 2, revBase, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 3, revPlus10, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 4, revPlus20, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 5, revBase.signum() >= 0 ? "SURPLUS" : "DEFICIT", z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 6, snap.runwayMonths() > 0
                    ? String.format(Locale.US, "%.1f Mo", snap.runwayMonths() / factor.doubleValue()) : "0.0 Mo",
                    z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(dashboard, rIdx, 7, postures[i], z ? styles.dataCenterZebra : styles.dataCenter);
        }
    }

    static ExecutiveExcelReportGenerator.LoanSummary buildLoansSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<LoanAdjustment> loans) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Loans & Adjustments", "BE4B56");
        String[] lh = {"Date", "Counterparty", "Type", "Amount", "Due Date", "Status", "Notes"};
        sheet.createRow(0).setHeightInPoints(26);
        for (int i = 0; i < lh.length; i++) {
            XSSFCellStyle hdr = i == 3 ? styles.tblHeaderRight
                    : (i == 0 || i == 2 || i == 4 || i == 5 ? styles.tblHeaderCenter : styles.tblHeader);
            ExecutiveExcelReportGenerator.put(sheet, 0, i, lh[i], hdr);
        }
        int lRow = 1;
        BigDecimal openLent = BigDecimal.ZERO;
        BigDecimal openBorrowed = BigDecimal.ZERO;
        for (LoanAdjustment ln : loans) {
            boolean z = (lRow % 2 == 0);
            sheet.createRow(lRow).setHeightInPoints(22);
            BigDecimal amt = ExecutiveExcelReportGenerator.nz(ln.getAmount());
            String typeStr = ln.getType() != null ? ln.getType().name() : "LENT";
            boolean settled = ln.isSettled();
            if (!settled) {
                if (ln.getType() == LoanType.BORROWED) {
                    openBorrowed = openBorrowed.add(amt);
                } else {
                    openLent = openLent.add(amt);
                }
            }
            ExecutiveExcelReportGenerator.put(sheet, lRow, 0, ExecutiveExcelReportGenerator.safeDate(ln.getAdjustmentDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 1, ExecutiveExcelReportGenerator.safe(ln.getCounterparty()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 2, typeStr, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 3, amt, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 4, ExecutiveExcelReportGenerator.safeDate(ln.getDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 5, settled ? "SETTLED" : "OPEN", z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 6, ExecutiveExcelReportGenerator.safe(ln.getNotes()), z ? styles.dataLeftZebra : styles.dataLeft);
            lRow++;
        }
        if (lRow == 1) {
            sheet.createRow(1).setHeightInPoints(22);
            ExecutiveExcelReportGenerator.put(sheet, 1, 0, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 1, "No peer loans or adjustments recorded", styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, 1, 2, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 3, BigDecimal.ZERO, styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, 1, 4, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 5, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 6, "", styles.dataLeft);
            lRow = 2;
        }
        int lastLoanRow = lRow;
        sheet.createRow(lRow).setHeightInPoints(24);
        ExecutiveExcelReportGenerator.put(sheet, lRow, 2, "OPEN RECEIVABLES (LENT)", styles.totalLabel);
        ExecutiveExcelReportGenerator.putFormula(sheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"LENT\",F2:F" + lastLoanRow + ",\"OPEN\")", styles.totalMoney);
        lRow++;
        sheet.createRow(lRow).setHeightInPoints(24);
        ExecutiveExcelReportGenerator.put(sheet, lRow, 2, "OPEN PAYABLES (BORROWED)", styles.totalLabel);
        ExecutiveExcelReportGenerator.putFormula(sheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"BORROWED\",F2:F" + lastLoanRow + ",\"OPEN\")", styles.totalMoney);
        lRow++;
        sheet.createRow(lRow).setHeightInPoints(24);
        ExecutiveExcelReportGenerator.put(sheet, lRow, 2, "NET LOAN POSITION", styles.totalLabel);
        ExecutiveExcelReportGenerator.putFormula(sheet, lRow, 3, "D" + (lastLoanRow + 1) + "-D" + (lastLoanRow + 2), styles.totalMoney);
        sheet.setAutoFilter(new CellRangeAddress(0, lastLoanRow - 1, 0, lh.length - 1));
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{14, 24, 14, 18, 14, 14, 38});
        return new ExecutiveExcelReportGenerator.LoanSummary(openLent, openBorrowed);
    }

    static void buildAdvancedAnalysisSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, ExecutiveExcelReportGenerator.ReportSnapshot snap,
                                            ExecutiveExcelReportGenerator.LoanSummary loans, String symbol, ExecutiveReportDateRange range, LocalDate today) {
        XSSFSheet advSheet = wb.createSheet("Advanced Analysis");
        styles.setTab(advSheet, "D4AE6D");
        advSheet.setDisplayGridlines(false);
        for (int r = 0; r <= 1; r++) {
            advSheet.createRow(r).setHeightInPoints(r == 0 ? 26 : 18);
            for (int c = 0; c < 4; c++) {
                ExecutiveExcelReportGenerator.put(advSheet, r, c, "", r == 0 ? styles.hero : styles.subHero);
            }
        }
        advSheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 3));
        advSheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 3));
        ExecutiveExcelReportGenerator.put(advSheet, 0, 0, "ADVANCED FINANCIAL INTELLIGENCE & DIAGNOSTICS", styles.hero);
        ExecutiveExcelReportGenerator.put(advSheet, 1, 0, "Ratios, Burn-Rate, Budget Utilization, Savings Progress & Loan-Adjusted Liquidity  |  " + ExecutiveExcelReportGenerator.safe(range.label()), styles.subHero);

        advSheet.createRow(3).setHeightInPoints(26);
        String[] ah = {"Diagnostic Metric", "Value", "Benchmark / Signal", "Category"};
        for (int i = 0; i < ah.length; i++) {
            ExecutiveExcelReportGenerator.put(advSheet, 3, i, ah[i], i == 1 ? styles.tblHeaderRight : styles.tblHeader);
        }

        BigDecimal fixedSpend = snap.expenses().stream().filter(Expense::isRecurring)
                .map(x -> ExecutiveExcelReportGenerator.nz(x.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalBudgetCap = snap.budgets().stream()
                .map(b -> ExecutiveExcelReportGenerator.nz(b.getLimitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal goalSaved = snap.totalSaved();
        BigDecimal goalTarget = snap.savingsGoals().stream()
                .map(g -> ExecutiveExcelReportGenerator.nz(g.getTargetAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal netLoanPos = loans.openLent().subtract(loans.openBorrowed());
        BigDecimal adjLiquidity = snap.net().add(netLoanPos);
        BigDecimal advDailyBurn = snap.spend().divide(BigDecimal.valueOf(today.getDayOfMonth()), 2, RoundingMode.HALF_UP);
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
            ExecutiveExcelReportGenerator.put(advSheet, r, 0, String.valueOf(advRows[i][0]), z ? styles.dataLeftZebra : styles.dataLeft);
            if ("PCT".equals(advRows[i][4])) {
                ExecutiveExcelReportGenerator.put(advSheet, r, 1, ((Number) advRows[i][1]).doubleValue(), z ? styles.dataPctZebra : styles.dataPct);
            } else {
                ExecutiveExcelReportGenerator.put(advSheet, r, 1, (BigDecimal) advRows[i][1], z ? styles.dataMoneyZebra : styles.dataMoney);
            }
            ExecutiveExcelReportGenerator.put(advSheet, r, 2, String.valueOf(advRows[i][2]), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(advSheet, r, 3, String.valueOf(advRows[i][3]), z ? styles.dataCenterZebra : styles.dataCenter);
        }
        ExecutiveExcelReportGenerator.widths(advSheet, new int[]{34, 20, 38, 16});
    }
}
