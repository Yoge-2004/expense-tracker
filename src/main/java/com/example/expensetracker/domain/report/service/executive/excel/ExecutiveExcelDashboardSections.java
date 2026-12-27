package com.example.expensetracker.domain.report.service.executive.excel;


import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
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
import org.apache.poi.xssf.usermodel.XSSFChart;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Package-private writers for executive dashboard XDDF charts and sensitivity matrix
 * (delegates loans and advanced analysis sheets to {@link ExecutiveExcelAnalysisSheets}).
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

    static ExecutiveExcelReportGenerator.LoanSummary buildLoansSheet(
            XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<LoanAdjustment> loans) {
        return ExecutiveExcelAnalysisSheets.buildLoansSheet(wb, styles, loans);
    }

    static void buildAdvancedAnalysisSheet(
            XSSFWorkbook wb,
            ExecutiveExcelWorkbookStyles styles,
            ExecutiveExcelReportGenerator.ReportSnapshot snap,
            ExecutiveExcelReportGenerator.LoanSummary loans,
            String symbol,
            ExecutiveReportDateRange range,
            LocalDate today) {
        ExecutiveExcelAnalysisSheets.buildAdvancedAnalysisSheet(wb, styles, snap, loans, symbol, range, today);
    }
}
