package com.example.expensetracker.domain.income.service.excel;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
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
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFChart;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFSheet;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Writes the {@code Executive Overview} sheet with KPI strip, source breakdown, and native XDDF charts. */
@Slf4j
final class IncomeOverviewSheetWriter {

    private static final DateTimeFormatter HERO_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    void write(XSSFSheet sheet, IncomeExcelStylePalette styles, User user, List<Income> incomes,
               CurrencyFormats.Metadata curr, LocalDate today, int lastDataRow) {
        int[] widths = {24, 18, 13, 14, 4, 16, 16, 16, 16, 16};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }

        writeHeroBanner(sheet, styles, user, curr, today);
        writeKpiStrip(sheet, styles, curr, lastDataRow);
        writeSourceBreakdownAndCharts(sheet, styles, incomes, curr, lastDataRow);
    }

    private void writeHeroBanner(XSSFSheet sheet, IncomeExcelStylePalette styles, User user,
                                 CurrencyFormats.Metadata curr, LocalDate today) {
        Row r0 = sheet.createRow(0);
        r0.setHeightInPoints(30);
        Row r1 = sheet.createRow(1);
        r1.setHeightInPoints(20);
        for (int col = 0; col <= 9; col++) {
            r0.createCell(col).setCellStyle(styles.heroTitle);
            r1.createCell(col).setCellStyle(styles.heroSubtitle);
        }
        r0.getCell(0).setCellValue("EXPENSETRACKER PRO  ·  EXECUTIVE INCOME & INFLOW WORKBOOK");
        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        r1.getCell(0).setCellValue("Account: " + userName
                + (userEmail.isBlank() ? "" : " (" + userEmail + ")")
                + "   |   Currency: " + curr.code() + " (" + curr.symbol() + ")"
                + "   |   Generated: " + today.format(HERO_DATE_FMT));
        sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 9));
        sheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 9));

        Row accentRule = sheet.createRow(2);
        accentRule.setHeightInPoints(4);
        for (int col = 0; col <= 9; col++) {
            accentRule.createCell(col).setCellStyle(styles.heroAccentBar);
        }
    }

    private void writeKpiStrip(XSSFSheet sheet, IncomeExcelStylePalette styles,
                               CurrencyFormats.Metadata curr, int lastDataRow) {
        Row kpiLblRow = sheet.createRow(4);
        kpiLblRow.setHeightInPoints(18);
        Row kpiValRow = sheet.createRow(5);
        kpiValRow.setHeightInPoints(28);

        boolean hasData = lastDataRow > 1;
        String earnedFormula = hasData
                ? "SUMIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\",Incomes!$E$2:$E$" + lastDataRow + ")" : null;
        String custodyFormula = hasData
                ? "SUMIF(Incomes!$D$2:$D$" + lastDataRow + ",\"CUSTODY\",Incomes!$E$2:$E$" + lastDataRow + ")" : null;
        String countFormula = hasData
                ? "COUNTIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\")" : null;
        String recurringFormula = hasData
                ? "IF(COUNTIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\")>0,"
                  + "COUNTIFS(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\",Incomes!$G$2:$G$" + lastDataRow + ",\"YES\")/"
                  + "COUNTIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\"),0)" : null;

        addKpiCard(sheet, kpiLblRow, kpiValRow, 0, 1, "TOTAL EARNED INFLOW (" + curr.symbol() + ")",
                earnedFormula, 0.0, styles.kpiLblEmerald, styles.kpiValCur);
        addKpiCard(sheet, kpiLblRow, kpiValRow, 2, 3, "CUSTODY EXCLUDED (" + curr.symbol() + ")",
                custodyFormula, 0.0, styles.kpiLblAmber, styles.kpiValCur);
        addKpiCard(sheet, kpiLblRow, kpiValRow, 5, 6, "RECURRING RATIO",
                recurringFormula, 0.0, styles.kpiLblIndigo, styles.kpiValPct);
        addKpiCard(sheet, kpiLblRow, kpiValRow, 8, 9, "EARNED CREDITS",
                countFormula, 0.0, styles.kpiLblSlate, styles.kpiValInt);
    }

    private void writeSourceBreakdownAndCharts(XSSFSheet sheet, IncomeExcelStylePalette styles, List<Income> incomes,
                                               CurrencyFormats.Metadata curr, int lastDataRow) {
        Row secHdr = sheet.createRow(7);
        secHdr.setHeightInPoints(24);
        String[] srcHeaders = {"Income Source (Earned)", "Total (" + curr.symbol() + ")", "Credits", "Share %"};
        for (int i = 0; i < srcHeaders.length; i++) {
            Cell c = secHdr.createCell(i);
            c.setCellValue(srcHeaders[i]);
            c.setCellStyle(styles.slateHeader);
        }

        Map<String, BigDecimal> earnedBySource = new LinkedHashMap<>();
        for (Income inc : incomes) {
            if (!IncomeRules.countsTowardIncome(inc)) {
                continue;
            }
            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            earnedBySource.merge(IncomeLedgerSheetWriter.safeSourceName(inc), amt, BigDecimal::add);
        }

        List<Map.Entry<String, BigDecimal>> sortedSources = new ArrayList<>(earnedBySource.entrySet());
        sortedSources.sort((a, b) -> {
            int cmp = b.getValue().compareTo(a.getValue());
            return cmp != 0 ? cmp : a.getKey().compareToIgnoreCase(b.getKey());
        });

        int srcStartRow = 8;
        int srcEndRow = srcStartRow - 1;
        for (int idx = 0; idx < sortedSources.size(); idx++) {
            int rNum = srcStartRow + idx;
            Row r = sheet.createRow(rNum);
            r.setHeightInPoints(21);
            boolean z = (idx % 2 == 1);
            int excelRow = rNum + 1;

            Cell c0 = r.createCell(0);
            c0.setCellValue(sortedSources.get(idx).getKey());
            c0.setCellStyle(z ? styles.leftZeb : styles.leftRow);

            Cell c1 = r.createCell(1);
            c1.setCellFormula("SUMIFS(Incomes!$E$2:$E$" + lastDataRow
                    + ",Incomes!$C$2:$C$" + lastDataRow + ",A" + excelRow
                    + ",Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\")");
            c1.setCellStyle(z ? styles.curZeb : styles.curRow);

            Cell c2 = r.createCell(2);
            c2.setCellFormula("COUNTIFS(Incomes!$C$2:$C$" + lastDataRow + ",A" + excelRow
                    + ",Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\")");
            c2.setCellStyle(z ? styles.ctrZeb : styles.ctrRow);

            Cell c3 = r.createCell(3);
            c3.setCellFormula("IF($A$6>0,B" + excelRow + "/$A$6,0)");
            c3.setCellStyle(z ? styles.pctZeb : styles.pctRow);
            srcEndRow = rNum;
        }

        if (sortedSources.isEmpty()) {
            Row emptyRow = sheet.createRow(srcStartRow);
            emptyRow.setHeightInPoints(22);
            Cell emptyCell = emptyRow.createCell(0);
            emptyCell.setCellValue("No earned income streams recorded.");
            emptyCell.setCellStyle(styles.leftRow);
            sheet.addMergedRegion(new CellRangeAddress(srcStartRow, srcStartRow, 0, 3));
        } else {
            addOverviewCharts(sheet, curr, sortedSources.size(), srcStartRow, srcEndRow);
        }
    }

    private void addOverviewCharts(XSSFSheet sheet, CurrencyFormats.Metadata curr,
                                   int sourceCount, int srcStartRow, int srcEndRow) {
        if (sourceCount == 0) {
            return;
        }
        try {
            XSSFDrawing drawing = sheet.createDrawingPatriarch();
            int lastChartRow = srcStartRow + Math.min(sourceCount, 8) - 1;
            XDDFDataSource<String> srcNames = XDDFDataSourcesFactory.fromStringCellRange(
                    sheet, new CellRangeAddress(srcStartRow, lastChartRow, 0, 0));
            XDDFNumericalDataSource<Double> srcVals = XDDFDataSourcesFactory.fromNumericCellRange(
                    sheet, new CellRangeAddress(srcStartRow, lastChartRow, 1, 1));

            XSSFClientAnchor anchor1 = drawing.createAnchor(0, 0, 0, 0, 5, 7, 10, 20);
            XSSFChart barChart = drawing.createChart(anchor1);
            barChart.setTitleText("Top Earned Income Sources (" + curr.symbol() + ")");
            barChart.setTitleOverlay(false);
            XDDFCategoryAxis bAxis = barChart.createCategoryAxis(AxisPosition.BOTTOM);
            XDDFValueAxis lAxis = barChart.createValueAxis(AxisPosition.LEFT);
            XDDFBarChartData barData = (XDDFBarChartData) barChart.createData(ChartTypes.BAR, bAxis, lAxis);
            barData.setBarDirection(BarDirection.COL);
            XDDFChartData.Series s1 = barData.addSeries(srcNames, srcVals);
            s1.setTitle("Earned Inflow", null);
            XDDFShapeProperties barProps = new XDDFShapeProperties();
            barProps.setFillProperties(new XDDFSolidFillProperties(XDDFColor.from(new byte[]{4, 120, 87})));
            s1.setShapeProperties(barProps);
            barChart.plot(barData);

            int dStart = Math.max(srcEndRow + 3, 22);
            XSSFClientAnchor anchor2 = drawing.createAnchor(0, 0, 0, 0, 0, dStart, 4, dStart + 12);
            XSSFChart donutChart = drawing.createChart(anchor2);
            donutChart.setTitleText("Income Stream Mix");
            donutChart.setTitleOverlay(false);
            XDDFChartLegend leg = donutChart.getOrAddLegend();
            leg.setPosition(LegendPosition.RIGHT);
            XDDFDoughnutChartData donut = (XDDFDoughnutChartData) donutChart.createData(
                    ChartTypes.DOUGHNUT, null, null);
            donut.setHoleSize(56);
            donut.addSeries(srcNames, srcVals);
            donutChart.plot(donut);
        } catch (Exception chartEx) {
            log.debug("Income XDDF chart note: {}", LoggingUtils.sanitize(chartEx.getMessage()));
        }
    }

    private void addKpiCard(XSSFSheet sheet, Row lblRow, Row valRow, int colStart, int colEnd,
                            String label, String formula, double fallback,
                            XSSFCellStyle lblStyle, XSSFCellStyle valStyle) {
        for (int c = colStart; c <= colEnd; c++) {
            lblRow.createCell(c).setCellStyle(lblStyle);
            valRow.createCell(c).setCellStyle(valStyle);
        }
        lblRow.getCell(colStart).setCellValue(label);
        Cell vCell = valRow.getCell(colStart);
        if (formula != null) {
            vCell.setCellFormula(formula);
        } else {
            vCell.setCellValue(fallback);
        }
        sheet.addMergedRegion(new CellRangeAddress(lblRow.getRowNum(), lblRow.getRowNum(), colStart, colEnd));
        sheet.addMergedRegion(new CellRangeAddress(valRow.getRowNum(), valRow.getRowNum(), colStart, colEnd));
    }
}
