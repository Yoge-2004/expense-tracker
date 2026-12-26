package com.example.expensetracker.domain.income.service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ComparisonOperator;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PatternFormatting;
import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.usermodel.VerticalAlignment;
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
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFChart;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Executive 2-sheet Apache POI Excel workbook generator for income streams:
 * <ol>
 *   <li><b>Executive Overview</b> — Obsidian/Emerald hero banner, 4 live-formula KPI cards
 *       (Earned Inflow, Custody Excluded, Recurring Ratio, Active Streams), Source Breakdown
 *       table using {@code SUMIFS}/{@code COUNTIFS}, and embedded native XDDF column and
 *       doughnut charts.</li>
 *   <li><b>Incomes</b> — Frozen-header, AutoFiltered ledger with {@code Kind} classification
 *       ({@code EARNED}, {@code REIMBURSEMENT}, {@code CUSTODY}), amber safekeeping highlights,
 *       recurring conditional formatting, landscape print fit, and {@code SUMIF} totals.</li>
 * </ol>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class IncomeExcelReportGenerator implements CurrencyAwareDocumentExporter<User, List<Income>> {

    private static final int MAX_CELL_TEXT_LENGTH = 32_000;
    private static final DateTimeFormatter HERO_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private static final Color OBSIDIAN = new Color(15, 23, 42);
    private static final Color NAVY_SLATE = new Color(30, 41, 59);
    private static final Color EMERALD = new Color(16, 185, 129);
    private static final Color EMERALD_DARK = new Color(4, 120, 87);
    private static final Color GOLD = new Color(199, 154, 62);
    private static final Color AMBER_DARK = new Color(180, 83, 9);
    private static final Color AMBER_SOFT = new Color(254, 243, 199);
    private static final Color INDIGO = new Color(79, 70, 229);
    private static final Color INDIGO_SOFT = new Color(238, 242, 255);
    private static final Color PETROL = new Color(30, 58, 95);
    private static final Color TEXT_DARK = new Color(15, 23, 42);
    private static final Color TEXT_MUTED = new Color(100, 116, 139);
    private static final Color SURFACE_ALT = new Color(248, 250, 252);
    private static final Color SURFACE_TOTAL = new Color(241, 245, 249);
    private static final Color BORDER_LIGHT = new Color(226, 232, 240);

    private static final Comparator<Income> INCOME_COMPARATOR = Comparator
            .comparing(Income::getIncomeDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Income::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private final Clock clock;

    @Autowired
    public IncomeExcelReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public IncomeExcelReportGenerator() {
        this(Clock.systemUTC());
    }

    IncomeExcelReportGenerator(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public String getFormat() {
        return "EXCEL";
    }

    @Override
    public byte[] export(User user, String preferredCurrency, List<Income> incomes) {
        return generate(user, preferredCurrency, incomes);
    }

    public byte[] generate(User user, String preferredCurrency, List<Income> incomes) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        return generate(user, preferredCurrency, incomes, curr);
    }

    public byte[] generate(User user, String preferredCurrency, List<Income> rawIncomes,
                           CurrencyFormats.Metadata curr) {
        CurrencyFormats.Metadata resolvedCurr = curr != null
                ? curr
                : CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);

        List<Income> incomes = rawIncomes == null ? new ArrayList<>()
                : new ArrayList<>(rawIncomes.stream().filter(Objects::nonNull).toList());
        incomes.sort(INCOME_COMPARATOR);

        LocalDate today = LocalDate.now(clock);

        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            POIXMLProperties.CoreProperties coreProps = workbook.getProperties().getCoreProperties();
            coreProps.setCreator("ExpenseTracker PRO");
            coreProps.setTitle("Executive Income & Inflow Workbook");
            coreProps.setSubjectProperty("Income Ledger & Executive Overview (" + resolvedCurr.code() + ")");

            DefaultIndexedColorMap colorMap = new DefaultIndexedColorMap();
            StylePalette styles = new StylePalette(workbook, colorMap, resolvedCurr.excelFormat());

            XSSFSheet overviewSheet = workbook.createSheet("Executive Overview");
            overviewSheet.setTabColor(new XSSFColor(OBSIDIAN, colorMap));
            overviewSheet.setDisplayGridlines(false);
            overviewSheet.setForceFormulaRecalculation(true);
            configureLandscapePrint(overviewSheet, true);

            XSSFSheet ledgerSheet = workbook.createSheet("Incomes");
            ledgerSheet.setTabColor(new XSSFColor(EMERALD, colorMap));
            ledgerSheet.setDisplayGridlines(true);
            ledgerSheet.createFreezePane(0, 1);
            ledgerSheet.setForceFormulaRecalculation(true);
            configureLandscapePrint(ledgerSheet, false);

            int lastDataRow = buildIncomesLedgerSheet(ledgerSheet, styles, incomes, resolvedCurr);
            buildExecutiveOverviewSheet(overviewSheet, styles, user, incomes, resolvedCurr, today, lastDataRow);

            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(workbook);
            } catch (Exception evalEx) {
                log.debug("Income export formula evaluation note: {}", LoggingUtils.sanitize(evalEx.getMessage()));
            }

            workbook.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export incomes to Excel for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error exporting incomes to Excel", e);
        }
    }

    private int buildIncomesLedgerSheet(XSSFSheet sheet, StylePalette styles,
                                        List<Income> incomes, CurrencyFormats.Metadata curr) {
        Row headerRow = sheet.createRow(0);
        headerRow.setHeightInPoints(26);
        String[] headers = {
                "ID", "Date", "Source", "Kind", "Amount (" + curr.symbol() + ")", "Description", "Recurring"
        };
        for (int i = 0; i < headers.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(headers[i]);
            cell.setCellStyle(styles.ledgerHeader);
        }

        int rowIdx = 1;
        boolean hasCustody = false;
        for (Income inc : incomes) {
            Row row = sheet.createRow(rowIdx++);
            row.setHeightInPoints(21);
            boolean isZebra = (rowIdx % 2 == 0);
            IncomeKind kind = IncomeRules.effectiveKind(inc);
            String kindLabel = classifyKindLabel(kind);
            if (kind == IncomeKind.CUSTODY) {
                hasCustody = true;
            }

            XSSFCellStyle leftStyle = resolveRowStyle(kind, isZebra, styles.leftRow, styles.leftZeb,
                    styles.custodyLeft, styles.reimbLeft);
            XSSFCellStyle ctrStyle = resolveRowStyle(kind, isZebra, styles.ctrRow, styles.ctrZeb,
                    styles.custodyCtr, styles.reimbCtr);
            XSSFCellStyle curStyle = resolveRowStyle(kind, isZebra, styles.curRow, styles.curZeb,
                    styles.custodyCur, styles.reimbCur);

            Cell c0 = row.createCell(0);
            c0.setCellValue(inc.getId() != null ? inc.getId() : 0);
            c0.setCellStyle(ctrStyle);

            Cell c1 = row.createCell(1);
            c1.setCellValue(inc.getIncomeDate() != null ? inc.getIncomeDate().toString() : "");
            c1.setCellStyle(ctrStyle);

            Cell c2 = row.createCell(2);
            c2.setCellValue(safeSourceName(inc));
            c2.setCellStyle(leftStyle);

            Cell c3 = row.createCell(3);
            c3.setCellValue(kindLabel);
            c3.setCellStyle(ctrStyle);

            Cell c4 = row.createCell(4);
            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            c4.setCellValue(amt.doubleValue());
            c4.setCellStyle(curStyle);

            Cell c5 = row.createCell(5);
            c5.setCellValue(safeExcelText(inc.getDescription()));
            c5.setCellStyle(leftStyle);

            Cell c6 = row.createCell(6);
            c6.setCellValue(Boolean.TRUE.equals(inc.getIsRecurring()) ? "YES" : "NO");
            c6.setCellStyle(ctrStyle);
        }

        int lastDataRow = rowIdx; // 1-based Excel row index of last data row (= rowIdx because 0-based header is row 1)

        // Primary Totals Row: Earned Inflow only (excludes CUSTODY & REIMBURSEMENT)
        Row totalRow = sheet.createRow(rowIdx++);
        totalRow.setHeightInPoints(24);
        fillBlankTotalCells(totalRow, styles.totalLabel, 0, 6);

        Cell totalLabel = totalRow.createCell(3);
        totalLabel.setCellValue("TOTAL EARNED (" + curr.symbol() + "):");
        totalLabel.setCellStyle(styles.totalLabel);

        Cell totalVal = totalRow.createCell(4);
        if (lastDataRow > 1) {
            totalVal.setCellFormula("SUMIF(D2:D" + lastDataRow + ",\"EARNED\",E2:E" + lastDataRow + ")");
        } else {
            totalVal.setCellValue(0.0);
        }
        totalVal.setCellStyle(styles.totalVal);

        // Secondary Totals Row when custody safekeeping entries exist
        if (hasCustody && lastDataRow > 1) {
            Row custodyRow = sheet.createRow(rowIdx);
            custodyRow.setHeightInPoints(22);
            Cell custLabel = custodyRow.createCell(3);
            custLabel.setCellValue("CUSTODY EXCLUDED (" + curr.symbol() + "):");
            custLabel.setCellStyle(styles.custodyTotalLabel);

            Cell custVal = custodyRow.createCell(4);
            custVal.setCellFormula("SUMIF(D2:D" + lastDataRow + ",\"CUSTODY\",E2:E" + lastDataRow + ")");
            custVal.setCellStyle(styles.custodyTotalVal);
        }

        if (lastDataRow > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, lastDataRow - 1, 0, 6));

            SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
            ConditionalFormattingRule recurringRule =
                    scf.createConditionalFormattingRule(ComparisonOperator.EQUAL, "\"YES\"");
            PatternFormatting pf = recurringRule.createPatternFormatting();
            pf.setFillBackgroundColor(IndexedColors.LIGHT_GREEN.getIndex());
            pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
            scf.addConditionalFormatting(
                    new CellRangeAddress[]{new CellRangeAddress(1, lastDataRow - 1, 6, 6)}, recurringRule);
        }

        int[] columnWidths = {10, 14, 28, 16, 20, 48, 13};
        for (int i = 0; i < columnWidths.length; i++) {
            sheet.setColumnWidth(i, columnWidths[i] * 256);
        }
        return lastDataRow;
    }

    private void buildExecutiveOverviewSheet(XSSFSheet sheet, StylePalette styles, User user,
                                             List<Income> incomes, CurrencyFormats.Metadata curr,
                                             LocalDate today, int lastDataRow) {
        int[] widths = {24, 18, 13, 14, 4, 16, 16, 16, 16, 16};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }

        // 1. Hero Banner (Rows 0-2, A:J)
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

        // 2. KPI Strip (Rows 4-5, 4 spaced cards across A:J)
        Row kpiLblRow = sheet.createRow(4);
        kpiLblRow.setHeightInPoints(18);
        Row kpiValRow = sheet.createRow(5);
        kpiValRow.setHeightInPoints(28);

        boolean hasData = lastDataRow > 1;
        String earnedFormula = hasData
                ? "SUMIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\",Incomes!$E$2:$E$" + lastDataRow + ")"
                : null;
        String custodyFormula = hasData
                ? "SUMIF(Incomes!$D$2:$D$" + lastDataRow + ",\"CUSTODY\",Incomes!$E$2:$E$" + lastDataRow + ")"
                : null;
        String countFormula = hasData
                ? "COUNTIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\")"
                : null;
        String recurringFormula = hasData
                ? "IF(COUNTIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\")>0,"
                  + "COUNTIFS(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\",Incomes!$G$2:$G$" + lastDataRow + ",\"YES\")/"
                  + "COUNTIF(Incomes!$D$2:$D$" + lastDataRow + ",\"EARNED\"),0)"
                : null;

        addKpiCard(sheet, kpiLblRow, kpiValRow, 0, 1, "TOTAL EARNED INFLOW (" + curr.symbol() + ")",
                earnedFormula, 0.0, styles.kpiLblEmerald, styles.kpiValCur);
        addKpiCard(sheet, kpiLblRow, kpiValRow, 2, 3, "CUSTODY EXCLUDED (" + curr.symbol() + ")",
                custodyFormula, 0.0, styles.kpiLblAmber, styles.kpiValCur);
        addKpiCard(sheet, kpiLblRow, kpiValRow, 5, 6, "RECURRING RATIO",
                recurringFormula, 0.0, styles.kpiLblIndigo, styles.kpiValPct);
        addKpiCard(sheet, kpiLblRow, kpiValRow, 8, 9, "EARNED CREDITS",
                countFormula, 0.0, styles.kpiLblSlate, styles.kpiValInt);

        // 3. Source Breakdown Table (Row 7+, Columns A:D)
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
            earnedBySource.merge(safeSourceName(inc), amt, BigDecimal::add);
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
            int chartRows = Math.min(sourceCount, 8);
            int lastChartRow = srcStartRow + chartRows - 1;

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

    private static void fillBlankTotalCells(Row row, XSSFCellStyle style, int fromCol, int toCol) {
        for (int i = fromCol; i <= toCol; i++) {
            row.createCell(i).setCellStyle(style);
        }
    }

    private static void configureLandscapePrint(XSSFSheet sheet, boolean fitToOnePage) {
        sheet.setFitToPage(true);
        PrintSetup ps = sheet.getPrintSetup();
        ps.setLandscape(true);
        ps.setFitWidth((short) 1);
        ps.setFitHeight(fitToOnePage ? (short) 1 : (short) 0);
    }

    private static String classifyKindLabel(IncomeKind kind) {
        return switch (kind) {
            case CUSTODY -> "CUSTODY";
            case REIMBURSEMENT -> "REIMBURSEMENT";
            case SALARY, OTHER -> "EARNED";
        };
    }

    private static XSSFCellStyle resolveRowStyle(IncomeKind kind, boolean isZebra,
                                                 XSSFCellStyle normal, XSSFCellStyle zebra,
                                                 XSSFCellStyle custody, XSSFCellStyle reimb) {
        if (kind == IncomeKind.CUSTODY) {
            return custody;
        }
        if (kind == IncomeKind.REIMBURSEMENT) {
            return reimb;
        }
        return isZebra ? zebra : normal;
    }

    private static String safeSourceName(Income inc) {
        String raw = (inc.getSource() != null && !inc.getSource().isBlank())
                ? inc.getSource().trim() : "General Inflow";
        return safeExcelText(raw);
    }

    private static String safeExcelText(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String trimmed = raw.length() > MAX_CELL_TEXT_LENGTH ? raw.substring(0, MAX_CELL_TEXT_LENGTH) : raw;
        char first = trimmed.charAt(0);
        if (first == '=' || first == '+' || first == '-' || first == '@') {
            return "'" + trimmed;
        }
        return trimmed;
    }

    private static final class StylePalette {
        final XSSFCellStyle heroTitle;
        final XSSFCellStyle heroSubtitle;
        final XSSFCellStyle heroAccentBar;
        final XSSFCellStyle ledgerHeader;
        final XSSFCellStyle slateHeader;
        final XSSFCellStyle kpiLblEmerald;
        final XSSFCellStyle kpiLblAmber;
        final XSSFCellStyle kpiLblIndigo;
        final XSSFCellStyle kpiLblSlate;
        final XSSFCellStyle kpiValCur;
        final XSSFCellStyle kpiValPct;
        final XSSFCellStyle kpiValInt;
        final XSSFCellStyle leftRow;
        final XSSFCellStyle leftZeb;
        final XSSFCellStyle ctrRow;
        final XSSFCellStyle ctrZeb;
        final XSSFCellStyle curRow;
        final XSSFCellStyle curZeb;
        final XSSFCellStyle pctRow;
        final XSSFCellStyle pctZeb;
        final XSSFCellStyle custodyLeft;
        final XSSFCellStyle custodyCtr;
        final XSSFCellStyle custodyCur;
        final XSSFCellStyle reimbLeft;
        final XSSFCellStyle reimbCtr;
        final XSSFCellStyle reimbCur;
        final XSSFCellStyle totalLabel;
        final XSSFCellStyle totalVal;
        final XSSFCellStyle custodyTotalLabel;
        final XSSFCellStyle custodyTotalVal;

        StylePalette(XSSFWorkbook wb, DefaultIndexedColorMap cm, String curFmt) {
            DataFormat df = wb.createDataFormat();
            short curFmtIdx = df.getFormat(curFmt);
            short pctFmtIdx = df.getFormat("0.0%");
            short intFmtIdx = df.getFormat("#,##0");

            this.heroTitle = createBannerStyle(wb, cm, OBSIDIAN, Color.WHITE, 14, true);
            this.heroSubtitle = createBannerStyle(wb, cm, OBSIDIAN, new Color(203, 213, 225), 9, false);
            this.heroAccentBar = createSolidFill(wb, cm, EMERALD);
            this.ledgerHeader = createHeaderStyle(wb, cm, OBSIDIAN, EMERALD);
            this.slateHeader = createHeaderStyle(wb, cm, NAVY_SLATE, GOLD);

            this.kpiLblEmerald = createKpiLabelStyle(wb, cm, EMERALD_DARK);
            this.kpiLblAmber = createKpiLabelStyle(wb, cm, AMBER_DARK);
            this.kpiLblIndigo = createKpiLabelStyle(wb, cm, INDIGO);
            this.kpiLblSlate = createKpiLabelStyle(wb, cm, PETROL);

            this.kpiValCur = createKpiValueStyle(wb, cm, curFmtIdx);
            this.kpiValPct = createKpiValueStyle(wb, cm, pctFmtIdx);
            this.kpiValInt = createKpiValueStyle(wb, cm, intFmtIdx);

            this.leftRow = createDataStyle(wb, cm, Color.WHITE, TEXT_DARK, null, HorizontalAlignment.LEFT);
            this.leftZeb = createDataStyle(wb, cm, SURFACE_ALT, TEXT_DARK, null, HorizontalAlignment.LEFT);
            this.ctrRow = createDataStyle(wb, cm, Color.WHITE, TEXT_DARK, null, HorizontalAlignment.CENTER);
            this.ctrZeb = createDataStyle(wb, cm, SURFACE_ALT, TEXT_DARK, null, HorizontalAlignment.CENTER);
            this.curRow = createDataStyle(wb, cm, Color.WHITE, TEXT_DARK, curFmtIdx, HorizontalAlignment.RIGHT);
            this.curZeb = createDataStyle(wb, cm, SURFACE_ALT, TEXT_DARK, curFmtIdx, HorizontalAlignment.RIGHT);
            this.pctRow = createDataStyle(wb, cm, Color.WHITE, TEXT_MUTED, pctFmtIdx, HorizontalAlignment.RIGHT);
            this.pctZeb = createDataStyle(wb, cm, SURFACE_ALT, TEXT_MUTED, pctFmtIdx, HorizontalAlignment.RIGHT);

            this.custodyLeft = createDataStyle(wb, cm, AMBER_SOFT, AMBER_DARK, null, HorizontalAlignment.LEFT);
            this.custodyCtr = createDataStyle(wb, cm, AMBER_SOFT, AMBER_DARK, null, HorizontalAlignment.CENTER);
            this.custodyCur = createDataStyle(wb, cm, AMBER_SOFT, AMBER_DARK, curFmtIdx, HorizontalAlignment.RIGHT);

            this.reimbLeft = createDataStyle(wb, cm, INDIGO_SOFT, INDIGO, null, HorizontalAlignment.LEFT);
            this.reimbCtr = createDataStyle(wb, cm, INDIGO_SOFT, INDIGO, null, HorizontalAlignment.CENTER);
            this.reimbCur = createDataStyle(wb, cm, INDIGO_SOFT, INDIGO, curFmtIdx, HorizontalAlignment.RIGHT);

            this.totalLabel = createTotalStyle(wb, cm, SURFACE_TOTAL, TEXT_DARK, null, HorizontalAlignment.RIGHT);
            this.totalVal = createTotalStyle(wb, cm, SURFACE_TOTAL, EMERALD_DARK, curFmtIdx, HorizontalAlignment.RIGHT);
            this.custodyTotalLabel = createTotalStyle(wb, cm, AMBER_SOFT, AMBER_DARK, null, HorizontalAlignment.RIGHT);
            this.custodyTotalVal = createTotalStyle(wb, cm, AMBER_SOFT, AMBER_DARK, curFmtIdx, HorizontalAlignment.RIGHT);
        }

        private static XSSFCellStyle createBannerStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                                       Color bg, Color fg, int size, boolean bold) {
            XSSFCellStyle s = wb.createCellStyle();
            XSSFFont f = wb.createFont();
            f.setFontName("Segoe UI");
            f.setFontHeightInPoints((short) size);
            f.setBold(bold);
            f.setColor(new XSSFColor(fg, cm));
            s.setFont(f);
            s.setFillForegroundColor(new XSSFColor(bg, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.LEFT);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setIndention((short) 1);
            return s;
        }

        private static XSSFCellStyle createSolidFill(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color bg) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFillForegroundColor(new XSSFColor(bg, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            return s;
        }

        private static XSSFCellStyle createHeaderStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                                       Color bg, Color bottomAccent) {
            XSSFCellStyle s = wb.createCellStyle();
            XSSFFont f = wb.createFont();
            f.setFontName("Segoe UI");
            f.setFontHeightInPoints((short) 10);
            f.setBold(true);
            f.setColor(new XSSFColor(Color.WHITE, cm));
            s.setFont(f);
            s.setFillForegroundColor(new XSSFColor(bg, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.CENTER);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setBorderBottom(BorderStyle.MEDIUM);
            s.setBottomBorderColor(new XSSFColor(bottomAccent, cm));
            return s;
        }

        private static XSSFCellStyle createKpiLabelStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color accent) {
            XSSFCellStyle s = wb.createCellStyle();
            XSSFFont f = wb.createFont();
            f.setFontName("Segoe UI");
            f.setFontHeightInPoints((short) 8);
            f.setBold(true);
            f.setColor(new XSSFColor(accent, cm));
            s.setFont(f);
            s.setFillForegroundColor(new XSSFColor(SURFACE_ALT, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.LEFT);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setIndention((short) 1);
            s.setBorderTop(BorderStyle.MEDIUM);
            s.setTopBorderColor(new XSSFColor(accent, cm));
            XSSFColor bdr = new XSSFColor(BORDER_LIGHT, cm);
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(bdr);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(bdr);
            return s;
        }

        private static XSSFCellStyle createKpiValueStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, short fmtIdx) {
            XSSFCellStyle s = wb.createCellStyle();
            XSSFFont f = wb.createFont();
            f.setFontName("Segoe UI");
            f.setFontHeightInPoints((short) 13);
            f.setBold(true);
            f.setColor(new XSSFColor(OBSIDIAN, cm));
            s.setFont(f);
            s.setDataFormat(fmtIdx);
            s.setFillForegroundColor(new XSSFColor(SURFACE_ALT, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.LEFT);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setIndention((short) 1);
            XSSFColor bdr = new XSSFColor(BORDER_LIGHT, cm);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBottomBorderColor(bdr);
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(bdr);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(bdr);
            return s;
        }

        private static XSSFCellStyle createDataStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                                     Color bg, Color fg, Short fmtIdx, HorizontalAlignment align) {
            XSSFCellStyle s = wb.createCellStyle();
            XSSFFont f = wb.createFont();
            f.setFontName("Segoe UI");
            f.setFontHeightInPoints((short) 9);
            f.setColor(new XSSFColor(fg, cm));
            s.setFont(f);
            s.setFillForegroundColor(new XSSFColor(bg, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(align);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            XSSFColor bdr = new XSSFColor(BORDER_LIGHT, cm);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBottomBorderColor(bdr);
            s.setBorderTop(BorderStyle.THIN);
            s.setTopBorderColor(bdr);
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(bdr);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(bdr);
            if (fmtIdx != null) {
                s.setDataFormat(fmtIdx);
            }
            return s;
        }

        private static XSSFCellStyle createTotalStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                                      Color bg, Color fg, Short fmtIdx, HorizontalAlignment align) {
            XSSFCellStyle s = wb.createCellStyle();
            XSSFFont f = wb.createFont();
            f.setFontName("Segoe UI");
            f.setFontHeightInPoints((short) 10);
            f.setBold(true);
            f.setColor(new XSSFColor(fg, cm));
            s.setFont(f);
            s.setFillForegroundColor(new XSSFColor(bg, cm));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(align);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            XSSFColor bdr = new XSSFColor(BORDER_LIGHT, cm);
            s.setBorderTop(BorderStyle.THIN);
            s.setTopBorderColor(bdr);
            s.setBorderBottom(BorderStyle.DOUBLE);
            s.setBottomBorderColor(new XSSFColor(OBSIDIAN, cm));
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(bdr);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(bdr);
            if (fmtIdx != null) {
                s.setDataFormat(fmtIdx);
            }
            return s;
        }
    }
}
