package com.example.expensetracker.domain.report.service.statement.excel;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.ComparisonOperator;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PatternFormatting;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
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

/** Renders native XDDF charts and conditional-formatting highlight rules on the executive dashboard sheet. */
@Slf4j
final class FinancialStatementDashboardCharts {

    private FinancialStatementDashboardCharts() {
    }

    static void writeCharts(XSSFSheet dashSheet, CurrencyFormats.Metadata curr,
                            int cfStart, int cfEnd, int catStart, int catEnd, int timeStart, int timeEnd) {
        try {
            XSSFDrawing drawing = dashSheet.createDrawingPatriarch();

            XSSFClientAnchor anchor1 = drawing.createAnchor(0, 0, 0, 0, 0, 12, 4, 27);
            XSSFChart chart1 = drawing.createChart(anchor1);
            chart1.setTitleText("CASH FLOW DYNAMICS & LIQUIDITY (" + curr.symbol() + ")");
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
                    dashSheet, new CellRangeAddress(cfStart, cfEnd, 0, 0));
            XDDFNumericalDataSource<Double> cfValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashSheet, new CellRangeAddress(cfStart, cfEnd, 1, 1));
            barChart.addSeries(cfCategories, cfValues).setTitle("Portfolio Dynamics (" + curr.symbol() + ")", null);
            chart1.plot(barChart);

            XSSFClientAnchor anchor2 = drawing.createAnchor(0, 0, 0, 0, 4, 12, 8, 27);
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
                    dashSheet, new CellRangeAddress(catStart, catEnd, 0, 0));
            XDDFNumericalDataSource<Double> catValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashSheet, new CellRangeAddress(catStart, catEnd, 1, 1));
            donutChart.addSeries(catCategories, catValues).setTitle("Expenditure Breakdown", null);
            chart2.plot(donutChart);

            XSSFClientAnchor anchor3 = drawing.createAnchor(0, 0, 0, 0, 0, 28, 8, 41);
            XSSFChart chart3 = drawing.createChart(anchor3);
            chart3.setTitleText("DAILY DISBURSEMENT VELOCITY & RUN-RATE (" + curr.symbol() + ")");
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
                    dashSheet, new CellRangeAddress(timeStart, timeEnd, 0, 0));
            XDDFNumericalDataSource<Double> timeValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashSheet, new CellRangeAddress(timeStart, timeEnd, 1, 1));
            lineChart.addSeries(timeCategories, timeValues).setTitle("Daily Outflow (" + curr.symbol() + ")", null);
            chart3.plot(lineChart);
        } catch (Exception chartEx) {
            log.warn("Native XDDF Chart generation note: {}", LoggingUtils.sanitize(chartEx.getMessage()));
        }
    }

    static void applyConditionalFormatting(XSSFSheet dashSheet, CurrencyFormats.Metadata curr,
                                           FinancialStatementExcelStyles styles,
                                           int catStart, int catEnd, int timeStart, int timeEnd) {
        SheetConditionalFormatting dashScf = dashSheet.getSheetConditionalFormatting();

        addHighlightRule(dashScf, "1.0", IndexedColors.CORAL, catStart, catEnd, 5);
        addHighlightRule(dashScf, "0.30", IndexedColors.LIGHT_YELLOW, catStart, catEnd, 2);
        addHighlightRule(dashScf, styles.currencyAwareHighExpenseThreshold(curr), IndexedColors.LIGHT_YELLOW,
                timeStart, timeEnd, 1);
    }

    private static void addHighlightRule(SheetConditionalFormatting scf, String threshold,
                                         IndexedColors fill, int startRow, int endRow, int col) {
        ConditionalFormattingRule rule = scf.createConditionalFormattingRule(ComparisonOperator.GT, threshold);
        PatternFormatting pf = rule.createPatternFormatting();
        pf.setFillBackgroundColor(fill.getIndex());
        pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
        scf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(startRow, endRow, col, col)}, rule);
    }
}
