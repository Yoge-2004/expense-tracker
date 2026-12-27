package com.example.expensetracker.domain.expense.service.transfer.excel;

import com.example.expensetracker.common.export.ExcelExportSupport;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import java.awt.Color;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;

/**
 * Builds the Executive Summary sheet (KPI cards, category breakdown, charts, top-5 spotlight)
 * for {@link ExpenseExcelReportGenerator}.
 */
final class ExpenseExcelSummarySheetBuilder {

    static final Color GOLD_ACCENT    = new Color(212, 174, 109); // #D4AE6D
    static final Color PETROL_ACCENT  = new Color(30, 58, 95);    // #1E3A5F
    static final Color INDIGO_ACCENT  = new Color(79, 70, 229);   // #4F46E5
    static final Color CORAL_ACCENT   = new Color(190, 75, 86);   // #BE4B56
    static final Color EMERALD_ACCENT = new Color(22, 101, 52);   // #166534

    private ExpenseExcelSummarySheetBuilder() {
    }

    static void buildExecutiveSummarySheet(XSSFSheet sheet, ExpenseExcelStylePalette styles,
                                           CurrencyFormats.Metadata curr, User user,
                                           List<Expense> expenses, int lastExpRow, LocalDate today) {
        sheet.setDisplayGridlines(false);
        sheet.setForceFormulaRecalculation(true);
        ExcelExportSupport.configureLandscapePrint(sheet, true);

        addHeroBanner(sheet, styles, curr, user, today);
        addKpiCards(sheet, styles, lastExpRow);
        List<Map.Entry<String, BigDecimal>> sortedCats = aggregateCategories(expenses);
        int catEndRow = addCategoryBreakdown(sheet, styles, sortedCats, lastExpRow);
        ExpenseExcelChartBuilder.addSummaryCharts(sheet, curr, sortedCats.size(), 7, catEndRow);
        addTopExpensesSpotlight(sheet, styles, expenses, Math.max(catEndRow + 3, 21));

        int[] widths = {22, 16, 12, 14, 12, 12, 24, 15, 13, 16};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }
    }

    private static void addHeroBanner(XSSFSheet sheet, ExpenseExcelStylePalette styles,
                                      CurrencyFormats.Metadata curr, User user, LocalDate today) {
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
                ? ExcelExportSupport.safeExcelText(user.getName()) : "Account Holder";
        r1.getCell(0).setCellValue("Prepared for " + owner + "   |   Currency: " + curr.code()
                + " (" + curr.symbol() + ")   |   Generated: " + today.format(DateTimeFormatter.ISO_DATE));
        sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 9));
        sheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 9));
    }

    private static void addKpiCards(XSSFSheet sheet, ExpenseExcelStylePalette styles, int lastExpRow) {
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

    private static List<Map.Entry<String, BigDecimal>> aggregateCategories(List<Expense> expenses) {
        Map<String, BigDecimal> catTotals = new LinkedHashMap<>();
        for (Expense e : expenses) {
            String cname = ExpenseExcelReportGenerator.safeCategoryName(e);
            BigDecimal amt = e.getAmount() != null ? e.getAmount() : BigDecimal.ZERO;
            catTotals.merge(cname, amt, BigDecimal::add);
        }
        List<Map.Entry<String, BigDecimal>> sorted = new ArrayList<>(catTotals.entrySet());
        sorted.sort((a, b) -> b.getValue().compareTo(a.getValue()));
        return sorted;
    }

    private static int addCategoryBreakdown(XSSFSheet sheet, ExpenseExcelStylePalette styles,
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

    private static void addTopExpensesSpotlight(XSSFSheet sheet, ExpenseExcelStylePalette styles,
                                                List<Expense> expenses, int spotRow) {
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
                    ? ExcelExportSupport.safeExcelText(e.getDescription()) : "Expense";
            String cat = ExpenseExcelReportGenerator.safeCategoryName(e);
            String dt = e.getExpenseDate() != null ? e.getExpenseDate().toString() : "—";
            double amt = e.getAmount() != null ? e.getAmount().doubleValue() : 0.0;

            Cell c0 = r.createCell(6); c0.setCellValue(desc); c0.setCellStyle(z ? styles.leftZeb : styles.leftRow);
            Cell c1 = r.createCell(7); c1.setCellValue(cat);  c1.setCellStyle(z ? styles.leftZeb : styles.leftRow);
            Cell c2 = r.createCell(8); c2.setCellValue(dt);   c2.setCellStyle(z ? styles.intZeb : styles.intRow);
            Cell c3 = r.createCell(9); c3.setCellValue(amt);  c3.setCellStyle(z ? styles.curZeb : styles.curRow);
        }
    }
}
