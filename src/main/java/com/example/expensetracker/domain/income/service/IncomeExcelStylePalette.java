package com.example.expensetracker.domain.income.service;

import java.awt.Color;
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

/**
 * Reusable Apache POI cell-style palette for {@link IncomeExcelReportGenerator}.
 *
 * <p>Separates workbook visual styling (fonts, borders, currency/percentage formats, KPI card
 * fills, and income-kind row highlights) from sheet layout and data-aggregation logic (SRP).
 */
final class IncomeExcelStylePalette {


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

    IncomeExcelStylePalette(XSSFWorkbook wb, DefaultIndexedColorMap cm, String curFmt) {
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
