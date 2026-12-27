package com.example.expensetracker.domain.expense.service.transfer.excel;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xddf.usermodel.XDDFColor;
import org.apache.poi.xddf.usermodel.XDDFShapeProperties;
import org.apache.poi.xddf.usermodel.XDDFSolidFillProperties;
import org.apache.poi.xddf.usermodel.chart.AxisPosition;
import org.apache.poi.xddf.usermodel.chart.BarDirection;
import org.apache.poi.xddf.usermodel.chart.ChartTypes;
import org.apache.poi.xddf.usermodel.chart.LegendPosition;
import org.apache.poi.xddf.usermodel.chart.XDDFBarChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFCategoryAxis;
import org.apache.poi.xddf.usermodel.chart.XDDFChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFChartLegend;
import org.apache.poi.xddf.usermodel.chart.XDDFDataSource;
import org.apache.poi.xddf.usermodel.chart.XDDFDataSourcesFactory;
import org.apache.poi.xddf.usermodel.chart.XDDFDoughnutChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFNumericalDataSource;
import org.apache.poi.xddf.usermodel.chart.XDDFValueAxis;
import org.apache.poi.xssf.usermodel.XSSFChart;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFSheet;

/**
 * Builds the XDDF bar and doughnut charts for the Expense Excel Executive Summary sheet.
 */
@Slf4j
final class ExpenseExcelChartBuilder {

    private ExpenseExcelChartBuilder() {
    }

    static void addSummaryCharts(XSSFSheet sheet, CurrencyFormats.Metadata curr,
                                 int catCount, int catStartRow, int catEndRow) {
        if (catCount == 0) {
            return;
        }
        try {
            XSSFDrawing drawing = sheet.createDrawingPatriarch();
            int chartRows = Math.min(catCount, 8);
            int lastChartRow = catStartRow + chartRows - 1;

            XDDFDataSource<String> catsSrc = XDDFDataSourcesFactory.fromStringCellRange(
                    sheet, new CellRangeAddress(catStartRow, lastChartRow, 0, 0));
            XDDFNumericalDataSource<Double> valsSrc = XDDFDataSourcesFactory.fromNumericCellRange(
                    sheet, new CellRangeAddress(catStartRow, lastChartRow, 1, 1));

            XSSFClientAnchor anchor1 = drawing.createAnchor(0, 0, 0, 0, 6, 6, 10, 19);
            XSSFChart chart1 = drawing.createChart(anchor1);
            chart1.setTitleText("Top Outflow Categories (" + curr.symbol() + ")");
            chart1.setTitleOverlay(false);
            XDDFCategoryAxis bAxis = chart1.createCategoryAxis(AxisPosition.BOTTOM);
            XDDFValueAxis lAxis = chart1.createValueAxis(AxisPosition.LEFT);
            XDDFBarChartData barData = (XDDFBarChartData) chart1.createData(ChartTypes.BAR, bAxis, lAxis);
            barData.setBarDirection(BarDirection.COL);
            XDDFChartData.Series s1 = barData.addSeries(catsSrc, valsSrc);
            s1.setTitle("Spend", null);
            XDDFShapeProperties barProps = new XDDFShapeProperties();
            barProps.setFillProperties(new XDDFSolidFillProperties(XDDFColor.from(new byte[]{30, 58, 95})));
            s1.setShapeProperties(barProps);
            chart1.plot(barData);

            int dStart = Math.max(catEndRow + 3, 21);
            XSSFClientAnchor anchor2 = drawing.createAnchor(0, 0, 0, 0, 0, dStart, 5, dStart + 12);
            XSSFChart chart2 = drawing.createChart(anchor2);
            chart2.setTitleText("Category Allocation Share");
            chart2.setTitleOverlay(false);
            XDDFChartLegend leg2 = chart2.getOrAddLegend();
            leg2.setPosition(LegendPosition.RIGHT);
            XDDFDoughnutChartData donut = (XDDFDoughnutChartData) chart2.createData(ChartTypes.DOUGHNUT, null, null);
            donut.setHoleSize(56);
            donut.addSeries(catsSrc, valsSrc);
            chart2.plot(donut);
        } catch (Exception chartEx) {
            log.debug("XDDF chart note: {}", LoggingUtils.sanitize(chartEx.getMessage()));
        }
    }
}
