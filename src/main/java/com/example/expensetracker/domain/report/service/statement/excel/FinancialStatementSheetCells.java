package com.example.expensetracker.domain.report.service.statement.excel;

import com.example.expensetracker.domain.user.model.User;
import java.awt.Color;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Low-level cell, banner, style, and Excel text sanitization helpers shared by
 * {@link FinancialStatementDashboardSheetWriter}.
 */
final class FinancialStatementSheetCells {

    private static final int MAX_CELL_TEXT_LENGTH = 32_000;
    private static final Color CANVAS_BG = new Color(248, 250, 252);

    private FinancialStatementSheetCells() {
    }

    static XSSFCellStyle createCanvasStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap) {
        XSSFCellStyle s = workbook.createCellStyle();
        s.setFillForegroundColor(new XSSFColor(CANVAS_BG, colorMap));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return s;
    }

    static XSSFCellStyle createBannerStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap,
                                           Color bg, Color fg, int size, HorizontalAlignment align) {
        XSSFCellStyle s = workbook.createCellStyle();
        XSSFFont f = workbook.createFont();
        f.setFontName("Segoe UI");
        f.setFontHeightInPoints((short) size);
        f.setBold(true);
        f.setColor(new XSSFColor(fg, colorMap));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(bg, colorMap));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(align);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        return s;
    }

    static void writeSpacerRow(XSSFSheet sheet, int rowIdx, float height, XSSFCellStyle style) {
        Row row = sheet.createRow(rowIdx);
        row.setHeightInPoints(height);
        for (int c = 0; c <= 7; c++) {
            row.createCell(c).setCellStyle(style);
        }
    }

    static void writeSectionBanner(XSSFSheet sheet, int rowIdx, String title, XSSFCellStyle style) {
        Row row = sheet.createRow(rowIdx);
        row.setHeightInPoints(24);
        for (int c = 0; c <= 7; c++) {
            row.createCell(c).setCellStyle(style);
        }
        row.getCell(0).setCellValue(title);
        sheet.addMergedRegion(new CellRangeAddress(rowIdx, rowIdx, 0, 7));
    }

    static void writeTableHeader(XSSFSheet sheet, int rowIdx, String[] headers, XSSFCellStyle style) {
        Row row = sheet.createRow(rowIdx);
        row.setHeightInPoints(24);
        for (int c = 0; c < headers.length; c++) {
            setTextCell(row, c, headers[c], style);
        }
    }

    static void setTextCell(Row row, int col, String value, XSSFCellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellValue(value);
        cell.setCellStyle(style);
    }

    static void setNumCell(Row row, int col, double value, XSSFCellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellValue(value);
        cell.setCellStyle(style);
    }

    static void setFormulaCell(Row row, int col, String formula, XSSFCellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellFormula(formula);
        cell.setCellStyle(style);
    }

    static String formatUserLabel(User user) {
        if (user == null) {
            return "Account Holder";
        }
        String name = user.getName() != null && !user.getName().isBlank() ? safeExcelText(user.getName()) : "Account Holder";
        String email = user.getEmail() != null && !user.getEmail().isBlank() ? safeExcelText(user.getEmail()) : "";
        return email.isEmpty() ? name : name + " (" + email + ")";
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
}
