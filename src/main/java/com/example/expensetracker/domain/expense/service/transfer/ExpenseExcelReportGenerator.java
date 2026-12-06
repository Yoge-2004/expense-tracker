package com.example.expensetracker.domain.expense.service.transfer;

import com.example.expensetracker.common.format.CurrencyFormats;

import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xddf.usermodel.XDDFColor;
import org.apache.poi.xddf.usermodel.XDDFShapeProperties;
import org.apache.poi.xddf.usermodel.XDDFSolidFillProperties;
import org.apache.poi.xddf.usermodel.chart.*;
import org.apache.poi.xssf.usermodel.*;
import org.springframework.stereotype.Component;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;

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
    private static final Color PASTEL_BAR     = new Color(191, 219, 254); // #BFDBFE (legible behind dark text)
    private static final Color EMERALD_TINT   = new Color(220, 252, 231); // #DCFCE7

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
        List<Expense> safeExpenses = expenses != null ? expenses : List.of();
        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            DefaultIndexedColorMap colorMap = new DefaultIndexedColorMap();
            DataFormat df = workbook.createDataFormat();
            String curFmt = curr.excelFormat();

            XSSFSheet dashSheet = workbook.createSheet("Executive Summary");
            XSSFSheet expSheet  = workbook.createSheet("Expenses");
            XSSFSheet tplSheet  = workbook.createSheet("Import Template");

            dashSheet.setTabColor(new XSSFColor(GOLD_ACCENT, colorMap));
            expSheet.setTabColor(new XSSFColor(PETROL_ACCENT, colorMap));
            tplSheet.setTabColor(new XSSFColor(EMERALD_ACCENT, colorMap));

            int lastExpRow = buildExpensesSheet(workbook, expSheet, colorMap, df, curFmt, curr, safeExpenses);
            buildExecutiveSummarySheet(workbook, dashSheet, colorMap, df, curFmt, curr, user, safeExpenses, lastExpRow);
            buildImportTemplateSheet(workbook, tplSheet, colorMap, curFmt);

            workbook.setActiveSheet(0);
            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(workbook);
            } catch (Exception evalEx) {
                log.debug("Expense export formula evaluation note: {}", evalEx.getMessage());
            }

            workbook.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export expenses to Excel for user {}", user != null ? user.getId() : "unknown", e);
            throw new ExportException("Error exporting expenses to Excel", e);
        }
    }

    private int buildExpensesSheet(XSSFWorkbook workbook, XSSFSheet sheet, DefaultIndexedColorMap colorMap,
                                   DataFormat df, String curFmt, CurrencyFormats.Metadata curr, List<Expense> expenses) {
        sheet.setDisplayGridlines(true);
        sheet.createFreezePane(0, 1);
        sheet.setForceFormulaRecalculation(true);
        configureLandscapePrint(sheet, false);

        XSSFCellStyle headerStyle = createTableHeaderStyle(workbook, colorMap, NAVY_HEADER);
        XSSFCellStyle leftRow     = createDataRowStyle(workbook, colorMap, false, null, HorizontalAlignment.LEFT);
        XSSFCellStyle leftZeb     = createDataRowStyle(workbook, colorMap, true, null, HorizontalAlignment.LEFT);
        XSSFCellStyle ctrRow      = createDataRowStyle(workbook, colorMap, false, null, HorizontalAlignment.CENTER);
        XSSFCellStyle ctrZeb      = createDataRowStyle(workbook, colorMap, true, null, HorizontalAlignment.CENTER);
        XSSFCellStyle curRow      = createDataRowStyle(workbook, colorMap, false, curFmt, HorizontalAlignment.RIGHT);
        XSSFCellStyle curZeb      = createDataRowStyle(workbook, colorMap, true, curFmt, HorizontalAlignment.RIGHT);
        XSSFCellStyle recurYes    = createBadgeStyle(workbook, colorMap, EMERALD_TINT, EMERALD_ACCENT);

        Row headerRow = sheet.createRow(0);
        headerRow.setHeightInPoints(30);
        String[] headers = {"ID", "Date", "Category", "Amount (" + curr.symbol() + ")", "Description", "Recurring"};
        for (int i = 0; i < headers.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(headers[i]);
            cell.setCellStyle(headerStyle);
        }

        int rowIdx = 1;
        for (Expense exp : expenses) {
            Row row = sheet.createRow(rowIdx++);
            row.setHeightInPoints(23);
            boolean z = (rowIdx % 2 == 0);

            Cell c0 = row.createCell(0);
            c0.setCellValue(exp.getId() != null ? exp.getId() : 0);
            c0.setCellStyle(z ? ctrZeb : ctrRow);

            Cell c1 = row.createCell(1);
            c1.setCellValue(exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "");
            c1.setCellStyle(z ? ctrZeb : ctrRow);

            Cell c2 = row.createCell(2);
            c2.setCellValue(exp.getCategory() != null ? exp.getCategory().getName() : "Uncategorized");
            c2.setCellStyle(z ? leftZeb : leftRow);

            Cell amtCell = row.createCell(3);
            BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
            amtCell.setCellValue(amt.doubleValue());
            amtCell.setCellStyle(z ? curZeb : curRow);

            Cell c4 = row.createCell(4);
            c4.setCellValue(exp.getDescription() != null ? exp.getDescription() : "");
            c4.setCellStyle(z ? leftZeb : leftRow);

            Cell c5 = row.createCell(5);
            boolean isRec = exp.isRecurring();
            c5.setCellValue(isRec ? "YES" : "NO");
            c5.setCellStyle(isRec ? recurYes : (z ? ctrZeb : ctrRow));
        }

        Row totalRow = sheet.createRow(rowIdx);
        totalRow.setHeightInPoints(28);
        XSSFCellStyle totalLabelStyle = createTotalLabelStyle(workbook, colorMap);
        XSSFCellStyle totalValStyle   = createTotalValueStyle(workbook, colorMap, df.getFormat(curFmt));
        for (int i = 0; i < headers.length; i++) {
            totalRow.createCell(i).setCellStyle(totalLabelStyle);
        }
        totalRow.getCell(2).setCellValue("TOTAL OUTFLOW (" + curr.symbol() + ")");
        Cell totalVal = totalRow.getCell(3);
        if (rowIdx > 1) {
            totalVal.setCellFormula("SUM(D2:D" + rowIdx + ")");
        } else {
            totalVal.setCellValue(0.0);
        }
        totalVal.setCellStyle(totalValStyle);

        if (rowIdx > 1) {
            SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
            ConditionalFormattingRule dataBarRule = scf.createConditionalFormattingRule(new XSSFColor(PASTEL_BAR, colorMap));
            scf.addConditionalFormatting(new CellRangeAddress[]{ new CellRangeAddress(1, rowIdx - 1, 3, 3) }, dataBarRule);
            sheet.setAutoFilter(new CellRangeAddress(0, rowIdx - 1, 0, headers.length - 1));
        }

        int[] columnWidths = {10, 15, 24, 20, 48, 14};
        for (int i = 0; i < columnWidths.length; i++) {
            sheet.setColumnWidth(i, columnWidths[i] * 256);
        }
        return rowIdx;
    }

    private void buildExecutiveSummarySheet(XSSFWorkbook workbook, XSSFSheet sheet, DefaultIndexedColorMap colorMap,
                                            DataFormat df, String curFmt, CurrencyFormats.Metadata curr,
                                            User user, List<Expense> expenses, int lastExpRow) {
        sheet.setDisplayGridlines(false);
        sheet.setForceFormulaRecalculation(true);
        configureLandscapePrint(sheet, true);

        // 1. Hero Banner (Rows 0-1, exact 10-column span A..J)
        XSSFCellStyle heroTitle = createBannerStyle(workbook, colorMap, NAVY_HEADER, Color.WHITE, 15, true, false);
        XSSFCellStyle heroSub   = createBannerStyle(workbook, colorMap, NAVY_HEADER, GOLD_ACCENT, 9, false, true);

        Row r0 = sheet.createRow(0); r0.setHeightInPoints(34);
        Row r1 = sheet.createRow(1); r1.setHeightInPoints(22);
        for (int c = 0; c <= 9; c++) {
            r0.createCell(c).setCellStyle(heroTitle);
            r1.createCell(c).setCellStyle(heroSub);
        }
        r0.getCell(0).setCellValue("EXPENSETRACKER PRO  ·  EXECUTIVE OUTFLOW REPORT");
        String owner = user != null && user.getName() != null ? user.getName() : "Account Holder";
        r1.getCell(0).setCellValue("Prepared for " + owner + "   |   Currency: " + curr.code() + " (" + curr.symbol() + ")   |   Generated: " + LocalDate.now().format(DateTimeFormatter.ISO_DATE));
        sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 9));
        sheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 9));

        // 2. 5 Balanced 2-Column KPI Cards spanning A..J (Cols 0-1, 2-3, 4-5, 6-7, 8-9)
        Row spacer = sheet.createRow(2); spacer.setHeightInPoints(10);
        Row kpiL = sheet.createRow(3); kpiL.setHeightInPoints(20);
        Row kpiV = sheet.createRow(4); kpiV.setHeightInPoints(32);

        String[] kpiTitles = {"TOTAL OUTFLOW", "TRANSACTIONS", "AVERAGE SPEND", "PEAK EXPENSE", "RECURRING SHARE"};
        Color[] kpiAccents = {GOLD_ACCENT, PETROL_ACCENT, INDIGO_ACCENT, CORAL_ACCENT, EMERALD_ACCENT};
        short fmtCur = df.getFormat(curFmt);
        short fmtInt = df.getFormat("#,##0");
        short fmtPct = df.getFormat("0.0%");
        boolean hasRows = lastExpRow > 1;

        for (int i = 0; i < 5; i++) {
            int colStart = i * 2;
            int colEnd = colStart + 1;
            XSSFCellStyle lblStyle = createKpiLabelStyle(workbook, colorMap, kpiAccents[i]);
            short valFmt = (i == 1) ? fmtInt : (i == 4 ? fmtPct : fmtCur);
            XSSFCellStyle valStyle = createKpiValueStyle(workbook, colorMap, valFmt);

            Cell l0 = kpiL.createCell(colStart); l0.setCellValue(kpiTitles[i]); l0.setCellStyle(lblStyle);
            kpiL.createCell(colEnd).setCellStyle(lblStyle);
            sheet.addMergedRegion(new CellRangeAddress(3, 3, colStart, colEnd));

            Cell v0 = kpiV.createCell(colStart); v0.setCellStyle(valStyle);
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

        // 3. Category Breakdown Table (Cols A..D, starting Row 6)
        Row sp2 = sheet.createRow(5); sp2.setHeightInPoints(12);
        Map<String, Double> catTotals = new LinkedHashMap<>();
        for (Expense e : expenses) {
            String cname = e.getCategory() != null && e.getCategory().getName() != null ? e.getCategory().getName() : "Uncategorized";
            double amt = e.getAmount() != null ? e.getAmount().doubleValue() : 0.0;
            catTotals.merge(cname, amt, Double::sum);
        }
        List<Map.Entry<String, Double>> sortedCats = new ArrayList<>(catTotals.entrySet());
        sortedCats.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));

        XSSFCellStyle secHead = createTableHeaderStyle(workbook, colorMap, SLATE_SUBHDR);
        XSSFCellStyle textRow = createDataRowStyle(workbook, colorMap, false, null, HorizontalAlignment.LEFT);
        XSSFCellStyle textZeb = createDataRowStyle(workbook, colorMap, true, null, HorizontalAlignment.LEFT);
        XSSFCellStyle numCur  = createDataRowStyle(workbook, colorMap, false, curFmt, HorizontalAlignment.RIGHT);
        XSSFCellStyle numCurZ = createDataRowStyle(workbook, colorMap, true, curFmt, HorizontalAlignment.RIGHT);
        XSSFCellStyle numInt  = createDataRowStyle(workbook, colorMap, false, "#,##0", HorizontalAlignment.CENTER);
        XSSFCellStyle numIntZ = createDataRowStyle(workbook, colorMap, true, "#,##0", HorizontalAlignment.CENTER);
        XSSFCellStyle numPct  = createDataRowStyle(workbook, colorMap, false, "0.0%", HorizontalAlignment.RIGHT);
        XSSFCellStyle numPctZ = createDataRowStyle(workbook, colorMap, true, "0.0%", HorizontalAlignment.RIGHT);

        Row catHdr = sheet.createRow(6); catHdr.setHeightInPoints(26);
        String[] catCols = {"Category", "Total Spend", "Txns", "% Share"};
        for (int i = 0; i < catCols.length; i++) {
            Cell c = catHdr.createCell(i);
            c.setCellValue(catCols[i]);
            c.setCellStyle(secHead);
        }

        int catStartRow = 7;
        int catEndRow = catStartRow;
        for (int idx = 0; idx < sortedCats.size(); idx++) {
            int rNum = catStartRow + idx;
            boolean z = (idx % 2 == 1);
            Row r = sheet.createRow(rNum); r.setHeightInPoints(22);

            Cell c0 = r.createCell(0); c0.setCellValue(sortedCats.get(idx).getKey()); c0.setCellStyle(z ? textZeb : textRow);
            Cell c1 = r.createCell(1);
            c1.setCellFormula("SUMIF(Expenses!$C$2:$C$" + lastExpRow + ",A" + (rNum + 1) + ",Expenses!$D$2:$D$" + lastExpRow + ")");
            c1.setCellStyle(z ? numCurZ : numCur);

            Cell c2 = r.createCell(2);
            c2.setCellFormula("COUNTIF(Expenses!$C$2:$C$" + lastExpRow + ",A" + (rNum + 1) + ")");
            c2.setCellStyle(z ? numIntZ : numInt);

            Cell c3 = r.createCell(3);
            c3.setCellFormula("IF($A$5>0,B" + (rNum + 1) + "/$A$5,0)");
            c3.setCellStyle(z ? numPctZ : numPct);
            catEndRow = rNum;
        }

        // 4. Grid-Aligned Native XDDF Vector Charts (strictly within A..J, zero overlap)
        if (!sortedCats.isEmpty()) {
            try {
                XSSFDrawing drawing = sheet.createDrawingPatriarch();
                int chartRows = Math.min(sortedCats.size(), 8);
                int lastChartRow = catStartRow + chartRows - 1;

                XDDFDataSource<String> catsSrc = XDDFDataSourcesFactory.fromStringCellRange(sheet, new CellRangeAddress(catStartRow, lastChartRow, 0, 0));
                XDDFNumericalDataSource<Double> valsSrc = XDDFDataSourcesFactory.fromNumericCellRange(sheet, new CellRangeAddress(catStartRow, lastChartRow, 1, 1));

                // Chart 1: Column Chart strictly inside Cols F..J (indices 5..10), Rows 6..20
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

                // Chart 2: Doughnut Chart cleanly below table (Cols A..E, Rows max(catEndRow+3, 22)..+14)
                // Strictly below Bar Chart (which ends at row 19) + 2-row breathing gutter -> mathematically impossible to overlap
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
                log.debug("XDDF chart note: {}", chartEx.getMessage());
            }
        }

        // 5. Bottom-Right Quadrant (Cols G..J, Rows 22..28): Top 5 Highest Expenses Spotlight
        int spotRow = Math.max(catEndRow + 3, 21);
        Row sh = sheet.getRow(spotRow) != null ? sheet.getRow(spotRow) : sheet.createRow(spotRow);
        sh.setHeightInPoints(25);
        String[] spotHdrs = {"Top Expense", "Category", "Date", "Amount"};
        for (int i = 0; i < spotHdrs.length; i++) {
            Cell c = sh.createCell(6 + i);
            c.setCellValue(spotHdrs[i]);
            c.setCellStyle(secHead);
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
            String desc = e.getDescription() != null && !e.getDescription().isBlank() ? e.getDescription() : "Expense";
            String cat = e.getCategory() != null && e.getCategory().getName() != null ? e.getCategory().getName() : "General";
            String dt = e.getExpenseDate() != null ? e.getExpenseDate().toString() : "—";
            double amt = e.getAmount() != null ? e.getAmount().doubleValue() : 0.0;

            Cell c0 = r.createCell(6); c0.setCellValue(desc); c0.setCellStyle(z ? textZeb : textRow);
            Cell c1 = r.createCell(7); c1.setCellValue(cat);  c1.setCellStyle(z ? textZeb : textRow);
            Cell c2 = r.createCell(8); c2.setCellValue(dt);   c2.setCellStyle(z ? numIntZ : numInt);
            Cell c3 = r.createCell(9); c3.setCellValue(amt);  c3.setCellStyle(z ? numCurZ : numCur);
        }

        // Uniform balanced widths across ALL 10 columns A..J
        int[] widths = {22, 16, 12, 14, 12, 12, 24, 15, 13, 16};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }
    }

    private void buildImportTemplateSheet(XSSFWorkbook workbook, XSSFSheet sheet, DefaultIndexedColorMap colorMap, String curFmt) {
        sheet.setDisplayGridlines(true);
        configureLandscapePrint(sheet, true);
        XSSFCellStyle hdr = createTableHeaderStyle(workbook, colorMap, EMERALD_ACCENT);
        XSSFCellStyle txt = createDataRowStyle(workbook, colorMap, false, null, HorizontalAlignment.LEFT);
        XSSFCellStyle cur = createDataRowStyle(workbook, colorMap, false, curFmt, HorizontalAlignment.RIGHT);

        Row h = sheet.createRow(0); h.setHeightInPoints(28);
        String[] cols = {"Date", "Category", "Amount", "Description", "Recurring"};
        for (int i = 0; i < cols.length; i++) {
            Cell c = h.createCell(i); c.setCellValue(cols[i]); c.setCellStyle(hdr);
        }
        Object[][] samples = {
            {LocalDate.now().toString(), "FOOD", 450.00, "Swiggy Dinner (Sample — replace or delete)", "NO"},
            {LocalDate.now().toString(), "BILLS", 1499.00, "Fiber Broadband (Sample — replace or delete)", "YES"}
        };
        for (int r = 0; r < samples.length; r++) {
            Row row = sheet.createRow(r + 1); row.setHeightInPoints(23);
            for (int c = 0; c < samples[r].length; c++) {
                Cell cell = row.createCell(c);
                if (samples[r][c] instanceof Double d) { cell.setCellValue(d); cell.setCellStyle(cur); }
                else { cell.setCellValue(String.valueOf(samples[r][c])); cell.setCellStyle(txt); }
            }
        }
        int[] widths = {16, 20, 16, 48, 14};
        for (int i = 0; i < widths.length; i++) sheet.setColumnWidth(i, widths[i] * 256);
    }

    private static void configureLandscapePrint(XSSFSheet sheet, boolean fitOnePageTall) {
        sheet.setFitToPage(true);
        PrintSetup ps = sheet.getPrintSetup();
        ps.setLandscape(true);
        ps.setFitWidth((short) 1);
        ps.setFitHeight((short) (fitOnePageTall ? 1 : 0));
    }

    private XSSFCellStyle createBannerStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color bg, Color fg, int size, boolean bold, boolean bottomGold) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) size); f.setBold(bold);
        f.setColor(new XSSFColor(fg, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(bg, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setIndention((short) 1);
        if (bottomGold) {
            s.setBorderBottom(BorderStyle.MEDIUM);
            s.setBottomBorderColor(new XSSFColor(GOLD_ACCENT, cm));
        }
        return s;
    }

    private XSSFCellStyle createKpiLabelStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color accent) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) 8); f.setBold(true);
        f.setColor(new XSSFColor(INK_MUTED, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(SOFT_ZEBRA, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.CENTER);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setBorderTop(BorderStyle.MEDIUM);
        s.setTopBorderColor(new XSSFColor(accent, cm));
        XSSFColor brd = new XSSFColor(SOFT_BORDER, cm);
        s.setBorderLeft(BorderStyle.THIN); s.setLeftBorderColor(brd);
        s.setBorderRight(BorderStyle.THIN); s.setRightBorderColor(brd);
        return s;
    }

    private XSSFCellStyle createKpiValueStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, short dataFmt) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) 14); f.setBold(true);
        f.setColor(new XSSFColor(INK_PRIMARY, cm));
        s.setFont(f);
        s.setDataFormat(dataFmt);
        s.setFillForegroundColor(new XSSFColor(SOFT_CARD_BG, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.CENTER);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        XSSFColor brd = new XSSFColor(SOFT_BORDER, cm);
        s.setBorderBottom(BorderStyle.THIN); s.setBottomBorderColor(brd);
        s.setBorderLeft(BorderStyle.THIN); s.setLeftBorderColor(brd);
        s.setBorderRight(BorderStyle.THIN); s.setRightBorderColor(brd);
        return s;
    }

    private XSSFCellStyle createTableHeaderStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color bg) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) 10); f.setBold(true);
        f.setColor(new XSSFColor(Color.WHITE, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(bg, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.CENTER);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setBorderBottom(BorderStyle.MEDIUM);
        s.setBottomBorderColor(new XSSFColor(GOLD_ACCENT, cm));
        return s;
    }

    private XSSFCellStyle createDataRowStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, boolean zebra, String format, HorizontalAlignment align) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) 10);
        f.setColor(new XSSFColor(INK_PRIMARY, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(zebra ? SOFT_ZEBRA : Color.WHITE, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        XSSFColor brd = new XSSFColor(SOFT_BORDER, cm);
        s.setBorderBottom(BorderStyle.THIN); s.setBottomBorderColor(brd);
        s.setBorderLeft(BorderStyle.THIN); s.setLeftBorderColor(brd);
        s.setBorderRight(BorderStyle.THIN); s.setRightBorderColor(brd);
        if (format != null) s.setDataFormat(wb.createDataFormat().getFormat(format));
        s.setAlignment(align);
        return s;
    }

    private XSSFCellStyle createBadgeStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color bg, Color fg) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) 9); f.setBold(true);
        f.setColor(new XSSFColor(fg, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(bg, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.CENTER);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        XSSFColor brd = new XSSFColor(SOFT_BORDER, cm);
        s.setBorderBottom(BorderStyle.THIN); s.setBottomBorderColor(brd);
        s.setBorderLeft(BorderStyle.THIN); s.setLeftBorderColor(brd);
        s.setBorderRight(BorderStyle.THIN); s.setRightBorderColor(brd);
        return s;
    }

    private XSSFCellStyle createTotalLabelStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Calibri"); f.setFontHeightInPoints((short) 10); f.setBold(true);
        f.setColor(new XSSFColor(Color.WHITE, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(NAVY_HEADER, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.RIGHT);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        return s;
    }

    private XSSFCellStyle createTotalValueStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm, short dataFmt) {
        XSSFCellStyle s = createTotalLabelStyle(wb, cm);
        s.setDataFormat(dataFmt);
        return s;
    }
}
