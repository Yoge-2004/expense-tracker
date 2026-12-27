package com.example.expensetracker.domain.report.service.executive.excel;

import java.awt.Color;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Reusable POI cell-style, palette, and cached-font registry for
 * {@link ExecutiveExcelReportGenerator}.
 */
final class ExecutiveExcelWorkbookStyles {

    private final XSSFWorkbook wb;
    private final DefaultIndexedColorMap cm = new DefaultIndexedColorMap();
    private final XSSFColor borderColor;
    private final Map<String, XSSFFont> fontCache = new HashMap<>();

    final XSSFCellStyle hero;
    final XSSFCellStyle subHero;
    final XSSFCellStyle tblHeader;
    final XSSFCellStyle tblHeaderRight;
    final XSSFCellStyle tblHeaderCenter;
    final XSSFCellStyle dataLeft;
    final XSSFCellStyle dataLeftZebra;
    final XSSFCellStyle dataCenter;
    final XSSFCellStyle dataCenterZebra;
    final XSSFCellStyle dataMoney;
    final XSSFCellStyle dataMoneyZebra;
    final XSSFCellStyle dataPct;
    final XSSFCellStyle dataPctZebra;
    final XSSFCellStyle totalLabel;
    final XSSFCellStyle totalMoney;
    final XSSFCellStyle kpiCardHeader;
    final XSSFCellStyle kpiInflowVal;
    final XSSFCellStyle kpiSpendVal;
    final XSSFCellStyle kpiNetVal;
    final XSSFCellStyle kpiSavingsVal;
    final XSSFCellStyle kpiTxVal;
    final XSSFCellStyle kpiFooter;

    ExecutiveExcelWorkbookStyles(XSSFWorkbook wb, String symbol, BigDecimal net, double savingsRate) {
        this.wb = wb;
        this.borderColor = hexColor("E2E8F0");

        DataFormat df = wb.createDataFormat();
        short moneyFmt = df.getFormat("\"" + symbol + " \"#,##0.00;(\"" + symbol + " \"#,##0.00);\"-\"");
        short pctFmt = df.getFormat("0.0%");

        this.hero = cellStyle("0F1E36", "FFFFFF", true, 15, HorizontalAlignment.CENTER, false, null);
        this.subHero = cellStyle("1E293B", "94A3B8", true, 9, HorizontalAlignment.CENTER, false, null);
        this.tblHeader = cellStyle("1E293B", "FFFFFF", true, 10, HorizontalAlignment.LEFT, true, null);
        this.tblHeaderRight = cellStyle("1E293B", "FFFFFF", true, 10, HorizontalAlignment.RIGHT, true, null);
        this.tblHeaderCenter = cellStyle("1E293B", "FFFFFF", true, 10, HorizontalAlignment.CENTER, true, null);

        this.dataLeft = cellStyle("FFFFFF", "0F172A", false, 10, HorizontalAlignment.LEFT, true, null);
        this.dataLeftZebra = cellStyle("F8FAFC", "0F172A", false, 10, HorizontalAlignment.LEFT, true, null);
        this.dataCenter = cellStyle("FFFFFF", "0F172A", false, 10, HorizontalAlignment.CENTER, true, null);
        this.dataCenterZebra = cellStyle("F8FAFC", "0F172A", false, 10, HorizontalAlignment.CENTER, true, null);
        this.dataMoney = cellStyle("FFFFFF", "0F172A", false, 10, HorizontalAlignment.RIGHT, true, moneyFmt);
        this.dataMoneyZebra = cellStyle("F8FAFC", "0F172A", false, 10, HorizontalAlignment.RIGHT, true, moneyFmt);
        this.dataPct = cellStyle("FFFFFF", "0F172A", false, 10, HorizontalAlignment.RIGHT, true, pctFmt);
        this.dataPctZebra = cellStyle("F8FAFC", "0F172A", false, 10, HorizontalAlignment.RIGHT, true, pctFmt);

        this.totalLabel = cellStyle("F1F5F9", "0F172A", true, 10, HorizontalAlignment.RIGHT, true, null);
        this.totalMoney = cellStyle("F1F5F9", "0F172A", true, 10, HorizontalAlignment.RIGHT, true, moneyFmt);
        this.totalMoney.setBorderBottom(BorderStyle.DOUBLE);

        this.kpiCardHeader = cellStyle("F8FAFC", "64748B", true, 9, HorizontalAlignment.CENTER, true, null);
        this.kpiInflowVal = cellStyle("ECFDF5", "059669", true, 15, HorizontalAlignment.CENTER, true, moneyFmt);
        this.kpiSpendVal = cellStyle("FEF2F2", "DC2626", true, 15, HorizontalAlignment.CENTER, true, moneyFmt);
        this.kpiNetVal = cellStyle(net.signum() >= 0 ? "ECFDF5" : "FEF2F2",
                net.signum() >= 0 ? "059669" : "DC2626", true, 15, HorizontalAlignment.CENTER, true, moneyFmt);
        this.kpiSavingsVal = cellStyle(
                savingsRate >= 0.20 ? "ECFDF5" : (savingsRate > 0 ? "FFFBEB" : "FEF2F2"),
                savingsRate >= 0.20 ? "059669" : (savingsRate > 0 ? "D97706" : "DC2626"),
                true, 15, HorizontalAlignment.CENTER, true, pctFmt);
        this.kpiTxVal = cellStyle("F1F5F9", "0284C7", true, 15, HorizontalAlignment.CENTER, true, null);
        this.kpiFooter = cellStyle("F8FAFC", "94A3B8", false, 8, HorizontalAlignment.CENTER, true, null);
    }

    void setTab(XSSFSheet sheet, String hex) {
        sheet.setTabColor(hexColor(hex));
    }

    private XSSFColor hexColor(String hex) {
        return new XSSFColor(Color.decode("#" + hex), cm);
    }

    private XSSFFont cachedFont(String fgHex, boolean bold, int size) {
        String key = fgHex + "|" + bold + "|" + size;
        return fontCache.computeIfAbsent(key, _ -> {
            XSSFFont f = wb.createFont();
            if (fgHex != null) {
                f.setColor(hexColor(fgHex));
            }
            f.setBold(bold);
            f.setFontHeightInPoints((short) size);
            f.setFontName("Segoe UI");
            return f;
        });
    }

    private XSSFCellStyle cellStyle(String bg, String fg, boolean bold, int size,
                                    HorizontalAlignment align, boolean border, Short fmt) {
        XSSFCellStyle s = wb.createCellStyle();
        if (bg != null) {
            s.setFillForegroundColor(hexColor(bg));
            s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        }
        s.setFont(cachedFont(fg, bold, size));
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        if (align != null) {
            s.setAlignment(align);
        }
        if (border) {
            s.setBorderTop(BorderStyle.THIN);
            s.setBorderBottom(BorderStyle.THIN);
            s.setBorderLeft(BorderStyle.THIN);
            s.setBorderRight(BorderStyle.THIN);
            s.setTopBorderColor(borderColor);
            s.setBottomBorderColor(borderColor);
            s.setLeftBorderColor(borderColor);
            s.setRightBorderColor(borderColor);
        }
        if (fmt != null) {
            s.setDataFormat(fmt);
        }
        return s;
    }
}
