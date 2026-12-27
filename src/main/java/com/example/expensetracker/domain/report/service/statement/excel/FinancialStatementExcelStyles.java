package com.example.expensetracker.domain.report.service.statement.excel;

import com.example.expensetracker.common.format.CurrencyFormats;
import java.awt.Color;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

/** Creates reusable workbook styles and dashboard cards. */
@Component
public class FinancialStatementExcelStyles {

    static final Color PBI_DARK_SLATE    = new Color(15, 23, 42);    // #0F172A
    static final Color PBI_NAVY_HERO     = new Color(30, 41, 59);    // #1E293B
    static final Color PBI_INDIGO_ACCENT = new Color(79, 70, 229);   // #4F46E5
    static final Color PBI_EMERALD_GREEN = new Color(16, 185, 129);  // #10B981
    static final Color PBI_ROSE_RED      = new Color(239, 68, 68);   // #EF4444
    static final Color PBI_AMBER_GOLD    = new Color(245, 158, 11);  // #F59E0B
    static final Color PBI_VIOLET        = new Color(139, 92, 246);  // #8B5CF6
    static final Color PBI_CARD_BG       = new Color(248, 250, 252); // #F8FAFC
    static final Color PBI_BORDER_SLATE  = new Color(203, 213, 225); // #CBD5E1
    static final Color PBI_BORDER_LIGHT  = new Color(226, 232, 240); // #E2E8F0
    static final Color PBI_TEXT_MUTED    = new Color(100, 116, 139); // #64748B
    static final Color PBI_TEXT_DARK     = new Color(15, 23, 42);    // #0F172A

    public record RowStyles(
            XSSFCellStyle currency,
            XSSFCellStyle currencyZebra,
            XSSFCellStyle percentage,
            XSSFCellStyle percentageZebra,
            XSSFCellStyle text,
            XSSFCellStyle textZebra,
            XSSFCellStyle centered,
            XSSFCellStyle centeredZebra
    ) {}

    /** Constructs or generates row styles. */
    public RowStyles createRowStyles(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, String currencyFormat) {
        return new RowStyles(
                createDataRowStyle(workbook, colorMap, false, currencyFormat, HorizontalAlignment.RIGHT),
                createDataRowStyle(workbook, colorMap, true, currencyFormat, HorizontalAlignment.RIGHT),
                createDataRowStyle(workbook, colorMap, false, "0.0%", HorizontalAlignment.RIGHT),
                createDataRowStyle(workbook, colorMap, true, "0.0%", HorizontalAlignment.RIGHT),
                createDataRowStyle(workbook, colorMap, false, null, HorizontalAlignment.LEFT),
                createDataRowStyle(workbook, colorMap, true, null, HorizontalAlignment.LEFT),
                createDataRowStyle(workbook, colorMap, false, null, HorizontalAlignment.CENTER),
                createDataRowStyle(workbook, colorMap, true, null, HorizontalAlignment.CENTER));
    }

    public void createPowerBiKpiCard(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet sheet,
                                      int labelRowIdx, int valRowIdx, int subRowIdx, int startCol, int endCol,
                                      String label, String formulaOrVal, Color accentColor,
                                      short dataFormat, String subtext) {
        FinancialStatementKpiCardRenderer.createPowerBiKpiCard(
                workbook, colorMap, sheet, labelRowIdx, valRowIdx, subRowIdx, startCol, endCol,
                label, formulaOrVal, accentColor, dataFormat, subtext);
    }

    /** Constructs or generates modern header style. */
    public XSSFCellStyle createModernHeaderStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, Color bg) {
        XSSFCellStyle style = workbook.createCellStyle();
        XSSFFont font = workbook.createFont();
        font.setFontName("Segoe UI");
        font.setFontHeightInPoints((short) 10);
        font.setBold(true);
        font.setColor(new XSSFColor(Color.WHITE, colorMap));
        style.setFont(font);
        style.setFillForegroundColor(new XSSFColor(bg, colorMap));
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.CENTER);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setBorderBottom(BorderStyle.MEDIUM);
        style.setBottomBorderColor(new XSSFColor(PBI_DARK_SLATE, colorMap));
        return style;
    }

    public XSSFCellStyle createDataRowStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap,
                boolean isZebra, String format, HorizontalAlignment align) {
        XSSFCellStyle style = workbook.createCellStyle();
        XSSFFont font = workbook.createFont();
        font.setFontName("Segoe UI");
        font.setFontHeightInPoints((short) 9);
        font.setColor(new XSSFColor(PBI_TEXT_DARK, colorMap));
        style.setFont(font);

        Color rowBg = isZebra ? new Color(241, 245, 249) : Color.WHITE;
        style.setFillForegroundColor(new XSSFColor(rowBg, colorMap));
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setVerticalAlignment(VerticalAlignment.CENTER);

        XSSFColor borderClr = new XSSFColor(PBI_BORDER_LIGHT, colorMap);
        applyThinBorders(style, borderClr);
        if (format != null) {
            style.setDataFormat(workbook.createDataFormat().getFormat(format));
        }
        style.setAlignment(align);
        return style;
    }

    /** Constructs or generates total label style. */
    public XSSFCellStyle createTotalLabelStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap) {
        return createTotalStyle(workbook, colorMap, (short) 9, (short) -1);
    }

    /** Constructs or generates total value style. */
    public XSSFCellStyle createTotalValueStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, short format) {
        return createTotalStyle(workbook, colorMap, (short) 10, format);
    }

    private static XSSFCellStyle createTotalStyle(
            XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, short fontSize, short format) {
        XSSFCellStyle style = workbook.createCellStyle();
        XSSFFont font = workbook.createFont();
        font.setFontName("Segoe UI");
        font.setFontHeightInPoints(fontSize);
        font.setBold(true);
        font.setColor(new XSSFColor(PBI_TEXT_DARK, colorMap));
        style.setFont(font);
        if (format >= 0) {
            style.setDataFormat(format);
        }
        style.setFillForegroundColor(new XSSFColor(new Color(226, 232, 240), colorMap));
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.RIGHT);
        style.setVerticalAlignment(VerticalAlignment.CENTER);

        XSSFColor borderClr = new XSSFColor(PBI_BORDER_LIGHT, colorMap);
        applyThinBorders(style, borderClr);
        style.setBorderBottom(BorderStyle.DOUBLE);
        style.setBottomBorderColor(new XSSFColor(PBI_NAVY_HERO, colorMap));
        return style;
    }

    public XSSFCellStyle createPrescriptionLabelStyle(
            XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, Color accent) {
        XSSFCellStyle style = workbook.createCellStyle();
        XSSFFont font = workbook.createFont();
        font.setFontName("Segoe UI");
        font.setFontHeightInPoints((short) 9);
        font.setBold(true);
        font.setColor(new XSSFColor(Color.WHITE, colorMap));
        style.setFont(font);
        style.setFillForegroundColor(new XSSFColor(accent, colorMap));
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.CENTER);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        XSSFColor slateBorder = new XSSFColor(PBI_BORDER_SLATE, colorMap);
        applyThinBorders(style, slateBorder);
        style.setBorderLeft(BorderStyle.MEDIUM);
        style.setLeftBorderColor(new XSSFColor(accent, colorMap));
        return style;
    }

    /** Constructs or generates prescription text style. */
    public XSSFCellStyle createPrescriptionTextStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap) {
        XSSFCellStyle style = workbook.createCellStyle();
        XSSFFont font = workbook.createFont();
        font.setFontName("Segoe UI");
        font.setFontHeightInPoints((short) 9);
        font.setColor(new XSSFColor(PBI_TEXT_DARK, colorMap));
        style.setFont(font);
        style.setFillForegroundColor(new XSSFColor(PBI_CARD_BG, colorMap));
        style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        style.setAlignment(HorizontalAlignment.LEFT);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        style.setWrapText(true);
        applyThinBorders(style, new XSSFColor(PBI_BORDER_LIGHT, colorMap));
        style.setRightBorderColor(new XSSFColor(PBI_BORDER_SLATE, colorMap));
        return style;
    }

    private static void applyThinBorders(XSSFCellStyle style, XSSFColor borderColor) {
        style.setBorderTop(BorderStyle.THIN);
        style.setTopBorderColor(borderColor);
        style.setBorderBottom(BorderStyle.THIN);
        style.setBottomBorderColor(borderColor);
        style.setBorderLeft(BorderStyle.THIN);
        style.setLeftBorderColor(borderColor);
        style.setBorderRight(BorderStyle.THIN);
        style.setRightBorderColor(borderColor);
    }

    /** Executes {@code currencyAwareHighExpenseThreshold} (currency aware high expense threshold). */
    public String currencyAwareHighExpenseThreshold(CurrencyFormats.Metadata curr) {
        if (curr == null) return "1000";
        if (!curr.decimals()) {
            return "100000";
        }
        String code = curr.code();
        if ("INR".equals(code) || "PKR".equals(code) || "NGN".equals(code)
                || "ARS".equals(code) || "COP".equals(code) || "LBP".equals(code)
                || "BDT".equals(code) || "LKR".equals(code) || "NPR".equals(code)
                || "EGP".equals(code) || "TRY".equals(code)
                || "PHP".equals(code) || "KES".equals(code)) {
            return "10000";
        }
        return "1000";
    }
}
