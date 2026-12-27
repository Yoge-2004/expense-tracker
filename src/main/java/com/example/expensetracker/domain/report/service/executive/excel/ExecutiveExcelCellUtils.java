package com.example.expensetracker.domain.report.service.executive.excel;

import com.example.expensetracker.domain.expense.model.Category;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Shared Apache POI cell-writing, formula-injection sanitization, and currency formatting
 * utilities for the executive Excel workbook generator (SRP).
 */
final class ExecutiveExcelCellUtils {

    private static final int MAX_CELL_TEXT_LENGTH = 32_000;

    private ExecutiveExcelCellUtils() {
    }

    static XSSFSheet createStandardSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, String name, String tabHex) {
        XSSFSheet sheet = wb.createSheet(name);
        styles.setTab(sheet, tabHex);
        sheet.setDisplayGridlines(true);
        sheet.createFreezePane(0, 1);
        return sheet;
    }

    static void writeHeaderRow(XSSFSheet sheet, String[] headers, ExecutiveExcelWorkbookStyles styles, int rightAlignedCol) {
        sheet.createRow(0).setHeightInPoints(24);
        for (int c = 0; c < headers.length; c++) {
            put(sheet, 0, c, headers[c], c == rightAlignedCol ? styles.tblHeaderRight : styles.tblHeader);
        }
    }

    static String cleanCurrency(String c) {
        if (c == null || c.isBlank()) {
            return "INR";
        }
        if (c.contains(",")) {
            c = c.split(",")[0];
        }
        StringBuilder cleaned = new StringBuilder();
        for (int i = 0; i < c.length() && cleaned.length() < 10; i++) {
            char ch = c.charAt(i);
            if (Character.isLetterOrDigit(ch)) {
                cleaned.append(Character.toUpperCase(ch));
            }
        }
        return cleaned.isEmpty() ? "INR" : cleaned.toString();
    }

    /** Strips control/bidi characters, caps cell length, and neutralizes spreadsheet formula injection. */
    static String safe(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        StringBuilder cleaned = new StringBuilder(Math.min(value.length(), MAX_CELL_TEXT_LENGTH + 4));
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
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

    static String categoryName(Category cat) {
        if (cat == null) {
            return "Uncategorized";
        }
        try {
            String name = cat.getName();
            return (name != null && !name.isBlank()) ? safe(name) : "Uncategorized";
        } catch (Exception _) {
            return "Uncategorized";
        }
    }

    static String safeDate(LocalDate value) {
        return value == null ? "" : value.toString();
    }

    static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    static <T> List<T> safeList(List<T> list) {
        return list == null ? List.of() : list.stream().filter(Objects::nonNull).toList();
    }

    static String symbol(String c) {
        String upper = cleanCurrency(c);
        return switch (upper) {
            case "INR" -> "Rs.";
            case "USD" -> "$";
            case "EUR" -> "€";
            case "GBP" -> "£";
            case "JPY" -> "¥";
            case "AED" -> "AED";
            default -> {
                try {
                    String sym = Currency.getInstance(upper).getSymbol(Locale.ROOT);
                    if ("$".equals(sym) || "€".equals(sym) || "£".equals(sym) || "¥".equals(sym)) {
                        yield sym;
                    }
                    yield upper;
                } catch (Exception _) {
                    yield upper;
                }
            }
        };
    }

    static void put(Sheet sheet, int row, int column, Object value, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) {
            targetRow = sheet.createRow(row);
        }
        Cell cell = targetRow.createCell(column);
        switch (value) {
            case BigDecimal decimal -> cell.setCellValue(decimal.doubleValue());
            case Number number -> cell.setCellValue(number.doubleValue());
            case String s -> cell.setCellValue(s);
            case null -> cell.setCellValue("");
            case Object obj -> cell.setCellValue(String.valueOf(obj));
        }
        cell.setCellStyle(style);
    }

    static void putFormula(Sheet sheet, int row, int column, String formula, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) {
            targetRow = sheet.createRow(row);
        }
        Cell cell = targetRow.createCell(column);
        cell.setCellFormula(formula);
        cell.setCellStyle(style);
    }

    static void widths(Sheet sheet, int[] widths) {
        for (int c = 0; c < widths.length; c++) {
            sheet.setColumnWidth(c, widths[c] * 256);
        }
    }
}
