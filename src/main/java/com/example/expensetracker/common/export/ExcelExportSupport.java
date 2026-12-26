package com.example.expensetracker.common.export;

import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.xssf.usermodel.XSSFSheet;

/**
 * Shared Apache POI workbook helpers for cell text sanitization and landscape print setup.
 *
 * <p>Centralizes spreadsheet formula-injection protection, Unicode bidirectional control-character
 * stripping, cell-length capping, and landscape fit-to-page configuration so all Excel report
 * generators enforce identical security and formatting invariants.
 *
 * <pre>{@code
 * String safe = ExcelExportSupport.safeExcelText("  =SUM(A1:A10)");
 * // Returns "'  =SUM(A1:A10)"
 * ExcelExportSupport.configureLandscapePrint(sheet, true);
 * }</pre>
 */
public final class ExcelExportSupport {

    /** Conservative ceiling below Excel's 32,767-character per-cell limit. */
    public static final int MAX_CELL_TEXT_LENGTH = 32_000;

    private ExcelExportSupport() {}

    /**
     * Configures an {@link XSSFSheet} for landscape printing scaled to one page wide.
     *
     * @param sheet          target Excel worksheet
     * @param fitOnePageTall when {@code true}, scales height to one page; when {@code false},
     *                       allows multi-page vertical pagination
     */
    public static void configureLandscapePrint(XSSFSheet sheet, boolean fitOnePageTall) {
        sheet.setFitToPage(true);
        PrintSetup ps = sheet.getPrintSetup();
        ps.setLandscape(true);
        ps.setFitWidth((short) 1);
        ps.setFitHeight((short) (fitOnePageTall ? 1 : 0));
    }

    /**
     * Sanitizes untrusted text for safe insertion into an Excel string cell.
     *
     * <p>Replaces CR/LF/TAB characters with single spaces, removes ASCII control characters and
     * Unicode bidirectional override characters, truncates values exceeding
     * {@value #MAX_CELL_TEXT_LENGTH} characters, and prefixes a leading apostrophe when the first
     * non-whitespace character could trigger Excel formula evaluation ({@code =}, {@code +},
     * {@code -}, or {@code @}).
     *
     * @param raw raw cell text, possibly {@code null}
     * @return sanitized, formula-safe string (never {@code null})
     */
    public static String safeExcelText(String raw) {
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
