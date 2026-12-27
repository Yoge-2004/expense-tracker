package com.example.expensetracker.domain.expense.service.transfer.excel;

import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import java.awt.Color;

/**
 * Reusable Apache POI cell-style palette for {@link ExpenseExcelReportGenerator}.
 *
 * <p>Separates workbook visual styling (fonts, borders, currency/percentage formats, KPI card
 * fills, and zebra striping) from sheet layout and data-aggregation logic (SRP).
 */
final class ExpenseExcelStylePalette {

    private static final Color INK_PRIMARY    = new Color(15, 23, 42);
    private static final Color INK_MUTED      = new Color(100, 116, 139);
    private static final Color NAVY_HEADER    = new Color(17, 24, 39);
    private static final Color SLATE_SUBHDR   = new Color(30, 41, 59);
    private static final Color GOLD_ACCENT    = new Color(212, 174, 109);
    private static final Color PETROL_ACCENT  = new Color(30, 58, 95);
    private static final Color INDIGO_ACCENT  = new Color(79, 70, 229);
    private static final Color CORAL_ACCENT   = new Color(190, 75, 86);
    private static final Color EMERALD_ACCENT = new Color(22, 101, 52);
    private static final Color SOFT_ZEBRA     = new Color(248, 250, 252);
    private static final Color SOFT_CARD_BG   = new Color(255, 255, 255);
    private static final Color SOFT_BORDER    = new Color(226, 232, 240);
    private static final Color EMERALD_TINT   = new Color(220, 252, 231);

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

    ExpenseExcelStylePalette(XSSFWorkbook wb, String curFmt) {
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
