package com.example.expensetracker.domain.expense.service.transfer;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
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

/**
 * Executive 3-Sheet Apache POI Excel Workbook Generator for Expense Transactions (v103):
 *  1) Executive Summary — Balanced 10-column (A:J) Obsidian-Gold Hero Banner, 5 even 2-column
 *     Live-Formula KPI Cards, Category SUMIF/COUNTIF Breakdown, and 2 grid-aligned XDDF Charts.
 *  2) Expenses — Frozen-header, AutoFiltered, soft-zebra Ledger with pastel data bars,
 *     subtle emerald recurring badges, landscape print fit, and live SUM footer.
 *  3) Import Template — Clean re-import template with sample rows.
 */
@Slf4j
@Component
public class ExpenseExcelReportGenerator implements CurrencyAwareDocumentExporter<User, List<Expense>> {

    private static final int MAX_CELL_TEXT_LENGTH = 32_000;

    private static final Color INK_PRIMARY    = new Color(15, 23, 42);    // #0F172A
    private static final Color INK_MUTED      = new Color(100, 116, 139); // #64748B
    private static final Color NAVY_HEADER    = new Color(17, 24, 39);    // #111827
    private static final Color SLATE_SUBHDR   = new Color(30, 41, 59);    // #1E293B
    private static final Color GOLD_ACCENT    = new Color(212, 174, 109); // #D4AE6D
    private static final Color PETROL_ACCENT  = new Color(30, 58, 95);    // #1E3A5F
    private static final Color INDIGO_ACCENT  = new Color(79, 70, 229);   // #4F46E5
    private static final Color CORAL_ACCENT   = new Color(190, 75, 86);   // #BE4B56
    private static final Color EMERALD_ACCENT = new Color(22, 101, 52);   // #166534
    private static final Color SOFT_ZEBRA     = new Color(248, 250, 252); // #F8FAFC
    private static final Color SOFT_CARD_BG   = new Color(255, 255, 255); // #FFFFFF
    private static final Color SOFT_BORDER    = new Color(226, 232, 240); // #E2E8F0
    private static final Color PASTEL_BAR     = new Color(191, 219, 254); // #BFDBFE
    private static final Color EMERALD_TINT   = new Color(220, 252, 231); // #DCFCE7

    private final Clock clock;

    public ExpenseExcelReportGenerator() {
        this(Clock.systemUTC());
    }

    @Autowired
    public ExpenseExcelReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public ExpenseExcelReportGenerator(Clock clock) {
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
    }

    @Override
    public String getFormat() {
        return "EXCEL";
    }

    @Override
    public byte[] export(User user, String preferredCurrency, List<Expense> expenses) {
        return generate(user, preferredCurrency, expenses);
    }

    public byte[] generate(User user, String preferredCurrency, List<Expense> expenses) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);
        return generate(user, preferredCurrency, expenses, curr);
    }

    public byte[] generate(User user, String preferredCurrency, List<Expense> expenses, CurrencyFormats.Metadata curr) {
        Objects.requireNonNull(curr, "CurrencyFormats.Metadata must not be null");
        List<Expense> safeExpenses = expenses == null ? List.of() : expenses.stream().filter(Objects::nonNull).toList();
        LocalDate today = LocalDate.now(clock);

        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            POIXMLProperties.CoreProperties props = workbook.getProperties().getCoreProperties();
            props.setTitle("ExpenseTracker Executive Outflow Report");
            props.setCreator("ExpenseTracker");
            props.setSubjectProperty("Expense Ledger & Executive Summary (" + curr.code() + ")");

            StylePalette styles = new StylePalette(workbook, curr.excelFormat());

            XSSFSheet dashSheet = workbook.createSheet("Executive Summary");
            XSSFSheet expSheet  = workbook.createSheet("Expenses");
            XSSFSheet tplSheet  = workbook.createSheet("Import Template");

            dashSheet.setTabColor(styles.color(GOLD_ACCENT));
            expSheet.setTabColor(styles.color(PETROL_ACCENT));
            tplSheet.setTabColor(styles.color(EMERALD_ACCENT));

            int lastExpRow = buildExpensesSheet(expSheet, styles, curr, safeExpenses);
            buildExecutiveSummarySheet(dashSheet, styles, curr, user, safeExpenses, lastExpRow, today);
            buildImportTemplateSheet(tplSheet, styles, today);

            workbook.setActiveSheet(0);
            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(workbook);
            } catch (Exception evalEx) {
                log.debug("Expense export formula evaluation note: {}", LoggingUtils.sanitize(evalEx.getMessage()));
            }

            workbook.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export expenses to Excel for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error exporting expenses to Excel", e);
        }
    }

    private int buildExpensesSheet(XSSFSheet sheet, StylePalette styles, CurrencyFormats.Metadata curr, List<Expense> expenses) {
        sheet.setDisplayGridlines(true);
        sheet.createFreezePane(0, 1);
        sheet.setForceFormulaRecalculation(true);
        configureLandscapePrint(sheet, false);

        Row headerRow = sheet.createRow(0);
        headerRow.setHeightInPoints(30);
        String[] headers = {"ID", "Date", "Category", "Amount (" + curr.symbol() + ")", "Description", "Recurring"};
        for (int i = 0; i < headers.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(headers[i]);
            cell.setCellStyle(styles.navyHeader);
        }

        int rowIdx = 1;
        for (Expense exp : expenses) {
            Row row = sheet.createRow(rowIdx++);
            row.setHeightInPoints(23);
            boolean z = (rowIdx % 2 == 0);

            Cell c0 = row.createCell(0);
            c0.setCellValue(exp.getId() != null ? exp.getId() : 0);
            c0.setCellStyle(z ? styles.ctrZeb : styles.ctrRow);

            Cell c1 = row.createCell(1);
            c1.setCellValue(exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "");
            c1.setCellStyle(z ? styles.ctrZeb : styles.ctrRow);

            Cell c2 = row.createCell(2);
            c2.setCellValue(safeCategoryName(exp));
            c2.setCellStyle(z ? styles.leftZeb : styles.leftRow);

            Cell amtCell = row.createCell(3);
            BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
            amtCell.setCellValue(amt.doubleValue());
            amtCell.setCellStyle(z ? styles.curZeb : styles.curRow);

            Cell c4 = row.createCell(4);
            c4.setCellValue(safeExcelText(exp.getDescription()));
            c4.setCellStyle(z ? styles.leftZeb : styles.leftRow);

            Cell c5 = row.createCell(5);
            boolean isRec = exp.isRecurring();
            c5.setCellValue(isRec ? "YES" : "NO");
            c5.setCellStyle(isRec ? styles.recurYes : (z ? styles.ctrZeb : styles.ctrRow));
        }

        Row totalRow = sheet.createRow(rowIdx);
        totalRow.setHeightInPoints(28);
        for (int i = 0; i < headers.length; i++) {
            totalRow.createCell(i).setCellStyle(styles.totalLabel);
        }
        totalRow.getCell(2).setCellValue("TOTAL OUTFLOW (" + curr.symbol() + ")");
        Cell totalVal = totalRow.getCell(3);
        if (rowIdx > 1) {
            totalVal.setCellFormula("SUM(D2:D" + rowIdx + ")");
        } else {
            totalVal.setCellValue(0.0);
        }
        totalVal.setCellStyle(styles.totalVal);

        if (rowIdx > 1) {
            SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
            ConditionalFormattingRule dataBarRule = scf.createConditionalFormattingRule(styles.color(PASTEL_BAR));
            scf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(1, rowIdx - 1, 3, 3)}, dataBarRule);
            sheet.setAutoFilter(new CellRangeAddress(0, rowIdx - 1, 0, headers.length - 1));
        }

        int[] columnWidths = {10, 15, 24, 20, 48, 14};
        for (int i = 0; i < columnWidths.length; i++) {
            sheet.setColumnWidth(i, columnWidths[i] * 256);
        }
        return rowIdx;
    }

    private void buildExecutiveSummarySheet(XSSFSheet sheet, StylePalette styles, CurrencyFormats.Metadata curr,
                                            User user, List<Expense> expenses, int lastExpRow, LocalDate today) {
        sheet.setDisplayGridlines(false);
        sheet.setForceFormulaRecalculation(true);
        configureLandscapePrint(sheet, true);

        addHeroBanner(sheet, styles, curr, user, today);
        addKpiCards(sheet, styles, lastExpRow);
        List<Map.Entry<String, BigDecimal>> sortedCats = aggregateCategories(expenses);
        int catEndRow = addCategoryBreakdown(sheet, styles, sortedCats, lastExpRow);
        addSummaryCharts(sheet, curr, sortedCats.size(), 7, catEndRow);
        addTopExpensesSpotlight(sheet, styles, expenses, Math.max(catEndRow + 3, 21));

        int[] widths = {22, 16, 12, 14, 12, 12, 24, 15, 13, 16};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }
    }

    private void addHeroBanner(XSSFSheet sheet, StylePalette styles, CurrencyFormats.Metadata curr, User user, LocalDate today) {
        Row r0 = sheet.createRow(0);
        r0.setHeightInPoints(34);
        Row r1 = sheet.createRow(1);
        r1.setHeightInPoints(22);
        for (int c = 0; c <= 9; c++) {
            r0.createCell(c).setCellStyle(styles.heroTitle);
            r1.createCell(c).setCellStyle(styles.heroSub);
        }
        r0.getCell(0).setCellValue("EXPENSETRACKER PRO  ·  EXECUTIVE OUTFLOW REPORT");
        String owner = user != null && user.getName() != null && !user.getName().isBlank()
                ? safeExcelText(user.getName()) : "Account Holder";
        r1.getCell(0).setCellValue("Prepared for " + owner + "   |   Currency: " + curr.code()
                + " (" + curr.symbol() + ")   |   Generated: " + today.format(DateTimeFormatter.ISO_DATE));
        sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 9));
        sheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 9));
    }

    private void addKpiCards(XSSFSheet sheet, StylePalette styles, int lastExpRow) {
        sheet.createRow(2).setHeightInPoints(10);
        Row kpiL = sheet.createRow(3);
        kpiL.setHeightInPoints(20);
        Row kpiV = sheet.createRow(4);
        kpiV.setHeightInPoints(32);

        String[] kpiTitles = {"TOTAL OUTFLOW", "TRANSACTIONS", "AVERAGE SPEND", "PEAK EXPENSE", "RECURRING SHARE"};
        Color[] kpiAccents = {GOLD_ACCENT, PETROL_ACCENT, INDIGO_ACCENT, CORAL_ACCENT, EMERALD_ACCENT};
        boolean hasRows = lastExpRow > 1;

        for (int i = 0; i < 5; i++) {
            int colStart = i * 2;
            int colEnd = colStart + 1;
            XSSFCellStyle lblStyle = styles.createKpiLabelStyle(kpiAccents[i]);
            XSSFCellStyle valStyle = (i == 1) ? styles.kpiValInt : (i == 4 ? styles.kpiValPct : styles.kpiValCur);

            Cell l0 = kpiL.createCell(colStart);
            l0.setCellValue(kpiTitles[i]);
            l0.setCellStyle(lblStyle);
            kpiL.createCell(colEnd).setCellStyle(lblStyle);
            sheet.addMergedRegion(new CellRangeAddress(3, 3, colStart, colEnd));

            Cell v0 = kpiV.createCell(colStart);
            v0.setCellStyle(valStyle);
            kpiV.createCell(colEnd).setCellStyle(valStyle);
            sheet.addMergedRegion(new CellRangeAddress(4, 4, colStart, colEnd));

            if (!hasRows) {
                v0.setCellValue(0);
            } else {
                switch (i) {
                    case 0 -> v0.setCellFormula("SUM(Expenses!D2:D" + lastExpRow + ")");
                    case 1 -> v0.setCellFormula("COUNTA(Expenses!A2:A" + lastExpRow + ")");
                    case 2 -> v0.setCellFormula("AVERAGE(Expenses!D2:D" + lastExpRow + ")");
                    case 3 -> v0.setCellFormula("MAX(Expenses!D2:D" + lastExpRow + ")");
                    case 4 -> v0.setCellFormula("IF(A5>0,SUMIF(Expenses!F2:F" + lastExpRow + ",\"YES\",Expenses!D2:D" + lastExpRow + ")/A5,0)");
                    default -> {}
                }
            }
        }
    }

    private List<Map.Entry<String, BigDecimal>> aggregateCategories(List<Expense> expenses) {
        Map<String, BigDecimal> catTotals = new LinkedHashMap<>();
        for (Expense e : expenses) {
            String cname = safeCategoryName(e);
            BigDecimal amt = e.getAmount() != null ? e.getAmount() : BigDecimal.ZERO;
            catTotals.merge(cname, amt, BigDecimal::add);
        }
        List<Map.Entry<String, BigDecimal>> sorted = new ArrayList<>(catTotals.entrySet());
        sorted.sort((a, b) -> b.getValue().compareTo(a.getValue()));
        return sorted;
    }

    private int addCategoryBreakdown(XSSFSheet sheet, StylePalette styles,
                                     List<Map.Entry<String, BigDecimal>> sortedCats, int lastExpRow) {
        sheet.createRow(5).setHeightInPoints(12);
        Row catHdr = sheet.createRow(6);
        catHdr.setHeightInPoints(26);
        String[] catCols = {"Category", "Total Spend", "Txns", "% Share"};
        for (int i = 0; i < catCols.length; i++) {
            Cell c = catHdr.createCell(i);
            c.setCellValue(catCols[i]);
            c.setCellStyle(styles.slateHeader);
        }

        int catStartRow = 7;
        int catEndRow = catStartRow;
        for (int idx = 0; idx < sortedCats.size(); idx++) {
            int rNum = catStartRow + idx;
            boolean z = (idx % 2 == 1);
            Row r = sheet.createRow(rNum);
            r.setHeightInPoints(22);

            Cell c0 = r.createCell(0);
            c0.setCellValue(sortedCats.get(idx).getKey());
            c0.setCellStyle(z ? styles.leftZeb : styles.leftRow);

            Cell c1 = r.createCell(1);
            c1.setCellFormula("SUMIF(Expenses!$C$2:$C$" + lastExpRow + ",A" + (rNum + 1) + ",Expenses!$D$2:$D$" + lastExpRow + ")");
            c1.setCellStyle(z ? styles.curZeb : styles.curRow);

            Cell c2 = r.createCell(2);
            c2.setCellFormula("COUNTIF(Expenses!$C$2:$C$" + lastExpRow + ",A" + (rNum + 1) + ")");
            c2.setCellStyle(z ? styles.intZeb : styles.intRow);

            Cell c3 = r.createCell(3);
            c3.setCellFormula("IF($A$5>0,B" + (rNum + 1) + "/$A$5,0)");
            c3.setCellStyle(z ? styles.pctZeb : styles.pctRow);
            catEndRow = rNum;
        }
        return catEndRow;
    }

    private void addSummaryCharts(XSSFSheet sheet, CurrencyFormats.Metadata curr, int catCount, int catStartRow, int catEndRow) {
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

    private void addTopExpensesSpotlight(XSSFSheet sheet, StylePalette styles, List<Expense> expenses, int spotRow) {
        Row sh = sheet.getRow(spotRow) != null ? sheet.getRow(spotRow) : sheet.createRow(spotRow);
        sh.setHeightInPoints(25);
        String[] spotHdrs = {"Top Expense", "Category", "Date", "Amount"};
        for (int i = 0; i < spotHdrs.length; i++) {
            Cell c = sh.createCell(6 + i);
            c.setCellValue(spotHdrs[i]);
            c.setCellStyle(styles.slateHeader);
        }

        List<Expense> top5 = new ArrayList<>(expenses);
        top5.sort((a, b) -> {
            BigDecimal aa = a.getAmount() != null ? a.getAmount() : BigDecimal.ZERO;
            BigDecimal bb = b.getAmount() != null ? b.getAmount() : BigDecimal.ZERO;
            return bb.compareTo(aa);
        });
        int tLimit = Math.min(top5.size(), 5);
        for (int i = 0; i < tLimit; i++) {
            int rIdx = spotRow + 1 + i;
            Row r = sheet.getRow(rIdx) != null ? sheet.getRow(rIdx) : sheet.createRow(rIdx);
            r.setHeightInPoints(22);
            boolean z = (i % 2 == 1);
            Expense e = top5.get(i);
            String desc = e.getDescription() != null && !e.getDescription().isBlank()
                    ? safeExcelText(e.getDescription()) : "Expense";
            String cat = safeCategoryName(e);
            String dt = e.getExpenseDate() != null ? e.getExpenseDate().toString() : "—";
            double amt = e.getAmount() != null ? e.getAmount().doubleValue() : 0.0;

            Cell c0 = r.createCell(6); c0.setCellValue(desc); c0.setCellStyle(z ? styles.leftZeb : styles.leftRow);
            Cell c1 = r.createCell(7); c1.setCellValue(cat);  c1.setCellStyle(z ? styles.leftZeb : styles.leftRow);
            Cell c2 = r.createCell(8); c2.setCellValue(dt);   c2.setCellStyle(z ? styles.intZeb : styles.intRow);
            Cell c3 = r.createCell(9); c3.setCellValue(amt);  c3.setCellStyle(z ? styles.curZeb : styles.curRow);
        }
    }

    private void buildImportTemplateSheet(XSSFSheet sheet, StylePalette styles, LocalDate today) {
        sheet.setDisplayGridlines(true);
        configureLandscapePrint(sheet, true);

        Row h = sheet.createRow(0);
        h.setHeightInPoints(28);
        String[] cols = {"Date", "Category", "Amount", "Description", "Recurring"};
        for (int i = 0; i < cols.length; i++) {
            Cell c = h.createCell(i);
            c.setCellValue(cols[i]);
            c.setCellStyle(styles.emeraldHeader);
        }
        String sampleDate = today.toString();
        Object[][] samples = {
                {sampleDate, "FOOD", 450.00, "Swiggy Dinner (Sample — replace or delete)", "NO"},
                {sampleDate, "BILLS", 1499.00, "Fiber Broadband (Sample — replace or delete)", "YES"}
        };
        for (int r = 0; r < samples.length; r++) {
            Row row = sheet.createRow(r + 1);
            row.setHeightInPoints(23);
            for (int c = 0; c < samples[r].length; c++) {
                Cell cell = row.createCell(c);
                if (samples[r][c] instanceof Double d) {
                    cell.setCellValue(d);
                    cell.setCellStyle(styles.curRow);
                } else {
                    cell.setCellValue(String.valueOf(samples[r][c]));
                    cell.setCellStyle(styles.leftRow);
                }
            }
        }
        int[] widths = {16, 20, 16, 48, 14};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }
    }

    private static void configureLandscapePrint(XSSFSheet sheet, boolean fitOnePageTall) {
        sheet.setFitToPage(true);
        PrintSetup ps = sheet.getPrintSetup();
        ps.setLandscape(true);
        ps.setFitWidth((short) 1);
        ps.setFitHeight((short) (fitOnePageTall ? 1 : 0));
    }

    private static String safeCategoryName(Expense exp) {
        if (exp.getCategory() == null || exp.getCategory().getName() == null || exp.getCategory().getName().isBlank()) {
            return "Uncategorized";
        }
        return safeExcelText(exp.getCategory().getName());
    }

    static String safeExcelText(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        StringBuilder cleaned = new StringBuilder(Math.min(raw.length(), MAX_CELL_TEXT_LENGTH + 4));
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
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

    private static final class StylePalette {
        private final XSSFWorkbook wb;
        private final DefaultIndexedColorMap cm = new DefaultIndexedColorMap();
        private final XSSFColor softBorder = new XSSFColor(SOFT_BORDER, cm);
        private final XSSFColor goldAccent = new XSSFColor(GOLD_ACCENT, cm);
        private final XSSFFont bodyFont;
        private final XSSFFont headerFont;
        private final XSSFFont kpiLabelFont;
        private final XSSFFont kpiValueFont;

        final XSSFCellStyle heroTitle;
        final XSSFCellStyle heroSub;
        final XSSFCellStyle navyHeader;
        final XSSFCellStyle slateHeader;
        final XSSFCellStyle emeraldHeader;
        final XSSFCellStyle leftRow;
        final XSSFCellStyle leftZeb;
        final XSSFCellStyle ctrRow;
        final XSSFCellStyle ctrZeb;
        final XSSFCellStyle curRow;
        final XSSFCellStyle curZeb;
        final XSSFCellStyle intRow;
        final XSSFCellStyle intZeb;
        final XSSFCellStyle pctRow;
        final XSSFCellStyle pctZeb;
        final XSSFCellStyle recurYes;
        final XSSFCellStyle totalLabel;
        final XSSFCellStyle totalVal;
        final XSSFCellStyle kpiValCur;
        final XSSFCellStyle kpiValInt;
        final XSSFCellStyle kpiValPct;

        StylePalette(XSSFWorkbook wb, String curFmt) {
            this.wb = wb;
            DataFormat df = wb.createDataFormat();
            short fmtCur = df.getFormat(curFmt);
            short fmtInt = df.getFormat("#,##0");
            short fmtPct = df.getFormat("0.0%");

            this.bodyFont     = font(INK_PRIMARY, 10, false);
            this.headerFont   = font(Color.WHITE, 10, true);
            this.kpiLabelFont = font(INK_MUTED, 8, true);
            this.kpiValueFont = font(INK_PRIMARY, 14, true);

            this.heroTitle     = bannerStyle(NAVY_HEADER, Color.WHITE, 15, true, false);
            this.heroSub       = bannerStyle(NAVY_HEADER, GOLD_ACCENT, 9, false, true);
            this.navyHeader    = tableHeaderStyle(NAVY_HEADER);
            this.slateHeader   = tableHeaderStyle(SLATE_SUBHDR);
            this.emeraldHeader = tableHeaderStyle(EMERALD_ACCENT);

            this.leftRow = dataRowStyle(false, null, HorizontalAlignment.LEFT);
            this.leftZeb = dataRowStyle(true, null, HorizontalAlignment.LEFT);
            this.ctrRow  = dataRowStyle(false, null, HorizontalAlignment.CENTER);
            this.ctrZeb  = dataRowStyle(true, null, HorizontalAlignment.CENTER);
            this.curRow  = dataRowStyle(false, fmtCur, HorizontalAlignment.RIGHT);
            this.curZeb  = dataRowStyle(true, fmtCur, HorizontalAlignment.RIGHT);
            this.intRow  = dataRowStyle(false, fmtInt, HorizontalAlignment.CENTER);
            this.intZeb  = dataRowStyle(true, fmtInt, HorizontalAlignment.CENTER);
            this.pctRow  = dataRowStyle(false, fmtPct, HorizontalAlignment.RIGHT);
            this.pctZeb  = dataRowStyle(true, fmtPct, HorizontalAlignment.RIGHT);

            this.recurYes   = badgeStyle(EMERALD_TINT, EMERALD_ACCENT);
            this.totalLabel = totalStyle(null);
            this.totalVal   = totalStyle(fmtCur);
            this.kpiValCur  = kpiValueStyle(fmtCur);
            this.kpiValInt  = kpiValueStyle(fmtInt);
            this.kpiValPct  = kpiValueStyle(fmtPct);
        }

        XSSFColor color(Color c) {
            return new XSSFColor(c, cm);
        }

        XSSFCellStyle createKpiLabelStyle(Color accent) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(kpiLabelFont);
            s.setFillForegroundColor(color(SOFT_ZEBRA));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.CENTER);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setBorderTop(BorderStyle.MEDIUM);
            s.setTopBorderColor(color(accent));
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(softBorder);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(softBorder);
            return s;
        }

        private XSSFFont font(Color fg, int size, boolean bold) {
            XSSFFont f = wb.createFont();
            f.setFontName("Calibri");
            f.setFontHeightInPoints((short) size);
            f.setBold(bold);
            f.setColor(color(fg));
            return f;
        }

        private XSSFCellStyle bannerStyle(Color bg, Color fg, int size, boolean bold, boolean bottomGold) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(font(fg, size, bold));
            s.setFillForegroundColor(color(bg));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setIndention((short) 1);
            if (bottomGold) {
                s.setBorderBottom(BorderStyle.MEDIUM);
                s.setBottomBorderColor(goldAccent);
            }
            return s;
        }

        private XSSFCellStyle kpiValueStyle(short dataFmt) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(kpiValueFont);
            s.setDataFormat(dataFmt);
            s.setFillForegroundColor(color(SOFT_CARD_BG));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.CENTER);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBottomBorderColor(softBorder);
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(softBorder);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(softBorder);
            return s;
        }

        private XSSFCellStyle tableHeaderStyle(Color bg) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(headerFont);
            s.setFillForegroundColor(color(bg));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.CENTER);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setBorderBottom(BorderStyle.MEDIUM);
            s.setBottomBorderColor(goldAccent);
            return s;
        }

        private XSSFCellStyle dataRowStyle(boolean zebra, Short dataFmt, HorizontalAlignment align) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(bodyFont);
            s.setFillForegroundColor(color(zebra ? SOFT_ZEBRA : Color.WHITE));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBottomBorderColor(softBorder);
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(softBorder);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(softBorder);
            if (dataFmt != null) {
                s.setDataFormat(dataFmt);
            }
            s.setAlignment(align);
            return s;
        }

        private XSSFCellStyle badgeStyle(Color bg, Color fg) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(font(fg, 9, true));
            s.setFillForegroundColor(color(bg));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.CENTER);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBottomBorderColor(softBorder);
            s.setBorderLeft(BorderStyle.THIN);
            s.setLeftBorderColor(softBorder);
            s.setBorderRight(BorderStyle.THIN);
            s.setRightBorderColor(softBorder);
            return s;
        }

        private XSSFCellStyle totalStyle(Short dataFmt) {
            XSSFCellStyle s = wb.createCellStyle();
            s.setFont(headerFont);
            s.setFillForegroundColor(color(NAVY_HEADER));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            s.setAlignment(HorizontalAlignment.RIGHT);
            s.setVerticalAlignment(VerticalAlignment.CENTER);
            if (dataFmt != null) {
                s.setDataFormat(dataFmt);
            }
            return s;
        }
    }
}
