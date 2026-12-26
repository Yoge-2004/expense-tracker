package com.example.expensetracker.common.importing;

import java.io.BufferedReader;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;

/**
 * Shared parsing and data normalization utilities for batch imports (CSV, Excel, JSON).
 * Centralizes low-level tokenization, bounded RFC-4180 multiline CSV record reading, cell extraction,
 * locale-deterministic strict date parsing, locale-aware monetary parsing, and bank narration cleanup.
 *
 * @author Yogeshwaran
 */
public final class ImportParsingSupport {

    static final int MAX_MULTILINE_RECORD_CHARS = 65_536;
    private static final BigDecimal MAX_IMPORT_AMOUNT = new BigDecimal("1000000000000");

    private ImportParsingSupport() {}

    private static final Pattern UPI_PATTERN = Pattern.compile("(?i)UPI(?:/[^/]+)?/([^/]+)/.*");
    private static final Pattern POS_PATTERN = Pattern.compile("(?i)POS(?:\\s+[0-9X*]+)?\\s+([A-Za-z0-9\\s&.'-]+)");
    private static final Pattern NEFT_PATTERN = Pattern.compile("(?i)(?:NEFT|RTGS|IMPS)(?:\\s*CR|\\s*DR)?(?:[-/:]\\s*|\\s+)([A-Za-z0-9\\s&.'-]+)");
    private static final Pattern NEFT_REF_PREFIX = Pattern.compile("(?i)^[A-Z0-9]{8,15}[-/:]?\\s*");
    private static final Pattern NARRATION_PREFIX = Pattern.compile("(?i)^(?:UPI/|POS|NEFT|RTGS|IMPS|ACH|BIL/|INF/|INB/|CMS/|TXN:?)\\s*");
    private static final Pattern NARRATION_NOISE_TOKENS = Pattern.compile("(?i)\\b(?:DR|CR|REF|UTR|RRN|TXN|NO|MB|BRN)[0-9A-Z]{6,}\\b");
    private static final Pattern MULTI_SPACE = Pattern.compile("\\s{2,}");
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]");
    private static final Pattern AMOUNT_CLEANUP = Pattern.compile("[^0-9.,\\-+]");

    private static DateTimeFormatter strictFormatter(String pattern) {
        return DateTimeFormatter.ofPattern(pattern, Locale.ENGLISH).withResolverStyle(ResolverStyle.STRICT);
    }

    private static final DateTimeFormatter DD_MM_SLASH = strictFormatter("dd/MM/uuuu");
    private static final DateTimeFormatter MM_DD_SLASH = strictFormatter("MM/dd/uuuu");

    private static final List<DateTimeFormatter> NON_COLLIDING_FORMATTERS = List.of(
            strictFormatter("dd-MM-uuuu"),
            strictFormatter("uuuu/MM/dd"),
            strictFormatter("dd-MMM-uuuu"),
            strictFormatter("dd-MMM-uu"),
            strictFormatter("d-MMM-uuuu"),
            strictFormatter("d-MMM-uu"),
            strictFormatter("dd/MMM/uuuu"),
            strictFormatter("dd/MMM/uu"),
            strictFormatter("d/M/uuuu"),
            strictFormatter("d-M-uuuu"),
            strictFormatter("dd.MM.uuuu")
    );

    /** Executes {@code cleanBankNarration} (clean bank narration). */
    public static String cleanBankNarration(String raw) {
        if (raw == null || raw.isBlank()) {
            return "Bank Transaction";
        }
        String clean = raw.trim();

        Matcher upiMatcher = UPI_PATTERN.matcher(clean);
        if (upiMatcher.find() && !upiMatcher.group(1).isBlank()) {
            return upiMatcher.group(1).trim();
        }

        Matcher posMatcher = POS_PATTERN.matcher(clean);
        if (posMatcher.find() && !posMatcher.group(1).isBlank()) {
            return posMatcher.group(1).trim();
        }

        Matcher neftMatcher = NEFT_PATTERN.matcher(clean);
        if (neftMatcher.find() && !neftMatcher.group(1).isBlank()) {
            String m = neftMatcher.group(1).trim();
            m = NEFT_REF_PREFIX.matcher(m).replaceFirst("");
            m = MULTI_SPACE.matcher(m.replace('-', ' ').replace('_', ' ')).replaceAll(" ").trim();
            if (!m.isBlank()) {
                return m;
            }
        }

        clean = NARRATION_PREFIX.matcher(clean).replaceFirst("");
        clean = NARRATION_NOISE_TOKENS.matcher(clean).replaceAll("");
        clean = MULTI_SPACE.matcher(clean).replaceAll(" ").trim();

        return clean.isEmpty() ? "Bank Transaction" : clean;
    }

    /** Executes {@code parseDateString} (parse date string). */
    public static LocalDate parseDateString(String fallbackStr) {
        if (fallbackStr == null || fallbackStr.isBlank()) {
            throw new IllegalArgumentException("Unrecognised date format: ''. Expected YYYY-MM-DD, DD/MM/YYYY, etc.");
        }
        String s = fallbackStr.trim();

        LocalDate isoResult = tryParseDate(s, DateTimeFormatter.ISO_LOCAL_DATE);
        if (isoResult != null) {
            return isoResult;
        }

        LocalDate ddMm = tryParseDate(s, DD_MM_SLASH);
        LocalDate mmDd = tryParseDate(s, MM_DD_SLASH);
        if (ddMm != null && mmDd != null && !ddMm.equals(mmDd)) {
            throw new IllegalArgumentException(
                    "Ambiguous date '" + s + "': could be " + ddMm + " (read as DD/MM/YYYY) or "
                            + mmDd + " (read as MM/DD/YYYY). Please use an unambiguous format "
                            + "such as YYYY-MM-DD.");
        }
        if (ddMm != null) {
            return ddMm;
        }
        if (mmDd != null) {
            return mmDd;
        }

        for (DateTimeFormatter fmt : NON_COLLIDING_FORMATTERS) {
            LocalDate result = tryParseDate(s, fmt);
            if (result != null) {
                return result;
            }
        }
        throw new IllegalArgumentException("Unrecognised date format: '" + s
                + "'. Expected YYYY-MM-DD, DD/MM/YYYY, etc.");
    }

    private static LocalDate tryParseDate(String s, DateTimeFormatter fmt) {
        try {
            return LocalDate.parse(s, fmt);
        } catch (DateTimeParseException _) {
            return null;
        }
    }

    /** Executes {@code parseDateCell} (parse date cell). */
    public static LocalDate parseDateCell(Cell cell) {
        if (cell == null) {
            return null;
        }
        if (cell.getCellType() == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            LocalDateTime ldt = cell.getLocalDateTimeCellValue();
            return ldt == null ? null : ldt.toLocalDate();
        }
        String fallbackStr = getCellValueAsString(cell).trim();
        if (fallbackStr.isEmpty()) {
            return null;
        }
        return parseDateString(fallbackStr);
    }

    /**
     * Parses a monetary amount string supporting currency symbols, US thousands commas ({@code 1,234.56}),
     * European decimal commas ({@code 12,50} or {@code 1.234,50}), and accounting parentheses ({@code (45.00)}).
     *
     * @param raw raw cell or CSV token
     * @return parsed {@link BigDecimal}, or {@code null} if {@code raw} is null or blank
     * @throws IllegalArgumentException if the token is malformed or out of supported range
     */
    public static BigDecimal parseAmountString(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        boolean accountingNegative = trimmed.startsWith("(") && trimmed.endsWith(")");
        String cleaned = AMOUNT_CLEANUP.matcher(trimmed).replaceAll("");
        if (cleaned.isEmpty() || "-".equals(cleaned) || "+".equals(cleaned)) {
            return null;
        }

        boolean negative = accountingNegative;
        if (cleaned.startsWith("-")) {
            negative = true;
            cleaned = cleaned.substring(1);
        } else if (cleaned.startsWith("+")) {
            cleaned = cleaned.substring(1);
        }
        if (cleaned.indexOf('-') >= 0 || cleaned.indexOf('+') >= 0) {
            throw new IllegalArgumentException("Invalid numeric amount: '" + trimmed + "'");
        }

        int lastComma = cleaned.lastIndexOf(',');
        int lastDot = cleaned.lastIndexOf('.');
        String normalized;
        if (lastComma > lastDot) {
            int digitsAfterComma = cleaned.length() - lastComma - 1;
            if (digitsAfterComma == 1 || digitsAfterComma == 2) {
                String intPart = cleaned.substring(0, lastComma).replace(".", "").replace(",", "");
                String fracPart = cleaned.substring(lastComma + 1);
                normalized = intPart + "." + fracPart;
            } else {
                normalized = cleaned.replace(",", "");
            }
        } else {
            normalized = cleaned.replace(",", "");
        }

        try {
            BigDecimal value = new BigDecimal(normalized);
            if (negative) {
                value = value.negate();
            }
            if (value.abs().compareTo(MAX_IMPORT_AMOUNT) > 0) {
                throw new IllegalArgumentException("Amount exceeds maximum supported limit: '" + trimmed + "'");
            }
            return value;
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid numeric amount: '" + trimmed + "'", ex);
        }
    }

    /**
     * Reads one logical CSV record from {@code reader}, spanning multiple physical lines when
     * an RFC-4180 quoted field contains embedded line breaks. Strips a leading UTF-8 BOM if present.
     */
    public static String readCsvRecord(BufferedReader reader) throws IOException {
        String line = reader.readLine();
        if (line == null) {
            return null;
        }
        if (!line.isEmpty() && line.charAt(0) == '\uFEFF') {
            line = line.substring(1);
        }
        if (!hasUnclosedQuotes(line)) {
            return line;
        }
        StringBuilder record = new StringBuilder(line);
        String continuation;
        while (hasUnclosedQuotes(record) && (continuation = reader.readLine()) != null) {
            if (record.length() + continuation.length() + 1 > MAX_MULTILINE_RECORD_CHARS) {
                throw new IllegalArgumentException(
                        "CSV record has an unclosed quote or exceeds the maximum supported length");
            }
            record.append('\n').append(continuation);
        }
        return record.toString();
    }

    private static boolean hasUnclosedQuotes(CharSequence text) {
        boolean inQuotes = false;
        int len = text.length();
        for (int i = 0; i < len; i++) {
            if (text.charAt(i) == '"') {
                if (inQuotes && i + 1 < len && text.charAt(i + 1) == '"') {
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            }
        }
        return inQuotes;
    }

    /** Executes {@code parseCsvLine} (parse csv line). */
    public static List<String> parseCsvLine(String line) {
        List<String> tokens = new ArrayList<>();
        if (line == null) {
            return tokens;
        }
        StringBuilder sb = new StringBuilder();
        boolean inQuotes = false;
        for (int i = 0; i < line.length(); i++) {
            char c = line.charAt(i);
            if (c == '"') {
                if (inQuotes && i + 1 < line.length() && line.charAt(i + 1) == '"') {
                    sb.append('"');
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (c == ',' && !inQuotes) {
                tokens.add(sb.toString().trim());
                sb.setLength(0);
            } else {
                sb.append(c);
            }
        }
        tokens.add(sb.toString().trim());
        return tokens;
    }

    /** Executes {@code parseHeader} (parse header). */
    public static Map<String, Integer> parseHeader(String headerLine) {
        Map<String, Integer> col = new HashMap<>();
        List<String> headers = parseCsvLine(headerLine);
        for (int i = 0; i < headers.size(); i++) {
            String name = headers.get(i).replace("\"", "").trim().toLowerCase(Locale.ROOT);
            col.put(name, i);
        }
        return col;
    }

    /** Retrieves column. */
    public static Integer findColumn(Map<String, Integer> colMap, String... candidates) {
        if (colMap == null || colMap.isEmpty() || candidates == null) {
            return null;
        }
        for (String c : candidates) {
            if (c != null && colMap.containsKey(c)) {
                return colMap.get(c);
            }
        }
        for (String c : candidates) {
            if (c == null) {
                continue;
            }
            String candClean = NON_ALNUM.matcher(c.toLowerCase(Locale.ROOT)).replaceAll("");
            for (Map.Entry<String, Integer> entry : colMap.entrySet()) {
                String keyClean = NON_ALNUM.matcher(entry.getKey().toLowerCase(Locale.ROOT)).replaceAll("");
                if (keyClean.equals(candClean) || keyClean.startsWith(candClean) || keyClean.contains(candClean)) {
                    return entry.getValue();
                }
            }
        }
        return null;
    }

    /** Returns the cell value as string. */
    public static String getCellValueAsString(Cell cell) {
        if (cell == null) {
            return "";
        }
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue().trim();
            case NUMERIC -> formatNumericCell(cell);
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            case FORMULA -> formatFormulaCell(cell);
            default -> "";
        };
    }

    private static String formatNumericCell(Cell cell) {
        if (DateUtil.isCellDateFormatted(cell)) {
            LocalDateTime ldt = cell.getLocalDateTimeCellValue();
            return ldt == null ? "" : ldt.toLocalDate().toString();
        }
        double num = cell.getNumericCellValue();
        if (!Double.isFinite(num)) {
            return "";
        }
        if (num == Math.rint(num) && num >= Long.MIN_VALUE && num <= Long.MAX_VALUE) {
            return String.valueOf((long) num);
        }
        return BigDecimal.valueOf(num).stripTrailingZeros().toPlainString();
    }

    private static String formatFormulaCell(Cell cell) {
        CellType cached = cell.getCachedFormulaResultType();
        if (cached == CellType.STRING) {
            return cell.getStringCellValue().trim();
        }
        if (cached == CellType.NUMERIC) {
            return formatNumericCell(cell);
        }
        if (cached == CellType.BOOLEAN) {
            return String.valueOf(cell.getBooleanCellValue());
        }
        return "";
    }

    /** Executes {@code parseCellAmount} (parse cell amount). */
    public static BigDecimal parseCellAmount(Cell cell) {
        if (cell == null) {
            return null;
        }
        return switch (cell.getCellType()) {
            case NUMERIC -> finiteBigDecimal(cell.getNumericCellValue());
            case STRING -> parseAmountString(cell.getStringCellValue());
            case FORMULA -> parseFormulaAmount(cell);
            default -> null;
        };
    }

    private static BigDecimal parseFormulaAmount(Cell cell) {
        CellType cached = cell.getCachedFormulaResultType();
        if (cached == CellType.NUMERIC) {
            return finiteBigDecimal(cell.getNumericCellValue());
        }
        if (cached == CellType.STRING) {
            return parseAmountString(cell.getStringCellValue());
        }
        return null;
    }

    private static BigDecimal finiteBigDecimal(double value) {
        if (!Double.isFinite(value)) {
            return null;
        }
        return BigDecimal.valueOf(value);
    }

    /** Checks whether row empty. */
    public static boolean isRowEmpty(Row row) {
        if (row == null) {
            return true;
        }
        for (Cell c : row) {
            if (!getCellValueAsString(c).isBlank()) {
                return false;
            }
        }
        return true;
    }
}
