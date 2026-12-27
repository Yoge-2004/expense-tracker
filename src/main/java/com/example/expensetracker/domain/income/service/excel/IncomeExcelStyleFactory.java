package com.example.expensetracker.domain.income.service.excel;

import java.awt.Color;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Low-level Apache POI {@link XSSFCellStyle} factory helpers for {@link IncomeExcelStylePalette} (SRP).
 */
final class IncomeExcelStyleFactory {

    private IncomeExcelStyleFactory() {
    }

    static XSSFCellStyle createBannerStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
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

    static XSSFCellStyle createSolidFill(XSSFWorkbook wb, DefaultIndexedColorMap cm, Color bg) {
        XSSFCellStyle s = wb.createCellStyle();
        s.setFillForegroundColor(new XSSFColor(bg, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return s;
    }

    static XSSFCellStyle createHeaderStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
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

    static XSSFCellStyle createKpiLabelStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                             Color accent, Color surfaceAlt, Color borderLight) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Segoe UI");
        f.setFontHeightInPoints((short) 8);
        f.setBold(true);
        f.setColor(new XSSFColor(accent, cm));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(surfaceAlt, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.LEFT);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setIndention((short) 1);
        s.setBorderTop(BorderStyle.MEDIUM);
        s.setTopBorderColor(new XSSFColor(accent, cm));
        XSSFColor bdr = new XSSFColor(borderLight, cm);
        s.setBorderLeft(BorderStyle.THIN);
        s.setLeftBorderColor(bdr);
        s.setBorderRight(BorderStyle.THIN);
        s.setRightBorderColor(bdr);
        return s;
    }

    static XSSFCellStyle createKpiValueStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                             short fmtIdx, Color obsidian, Color surfaceAlt, Color borderLight) {
        XSSFCellStyle s = wb.createCellStyle();
        XSSFFont f = wb.createFont();
        f.setFontName("Segoe UI");
        f.setFontHeightInPoints((short) 13);
        f.setBold(true);
        f.setColor(new XSSFColor(obsidian, cm));
        s.setFont(f);
        s.setDataFormat(fmtIdx);
        s.setFillForegroundColor(new XSSFColor(surfaceAlt, cm));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(HorizontalAlignment.LEFT);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        s.setIndention((short) 1);
        XSSFColor bdr = new XSSFColor(borderLight, cm);
        s.setBorderBottom(BorderStyle.THIN);
        s.setBottomBorderColor(bdr);
        s.setBorderLeft(BorderStyle.THIN);
        s.setLeftBorderColor(bdr);
        s.setBorderRight(BorderStyle.THIN);
        s.setRightBorderColor(bdr);
        return s;
    }

    static XSSFCellStyle createDataStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                         Color bg, Color fg, Short fmtIdx,
                                         HorizontalAlignment align, Color borderLight) {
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
        XSSFColor bdr = new XSSFColor(borderLight, cm);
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

    static XSSFCellStyle createTotalStyle(XSSFWorkbook wb, DefaultIndexedColorMap cm,
                                          Color bg, Color fg, Short fmtIdx,
                                          HorizontalAlignment align, Color obsidian, Color borderLight) {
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
        XSSFColor bdr = new XSSFColor(borderLight, cm);
        s.setBorderTop(BorderStyle.THIN);
        s.setTopBorderColor(bdr);
        s.setBorderBottom(BorderStyle.DOUBLE);
        s.setBottomBorderColor(new XSSFColor(obsidian, cm));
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
