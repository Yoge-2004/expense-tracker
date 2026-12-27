package com.example.expensetracker.common.importing;

import java.io.BufferedReader;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;

/**
 * Package-private CSV tokenization, header column resolution, and Apache POI cell/row extraction
 * helpers delegated by {@link ImportParsingSupport} (SRP).
 */
final class ImportCsvAndCellSupport {

    static final int MAX_MULTILINE_RECORD_CHARS = 65_536;
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]");

    private ImportCsvAndCellSupport() {}

    static String readCsvRecord(BufferedReader reader) throws IOException {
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

    static List<String> parseCsvLine(String line) {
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

    static Map<String, Integer> parseHeader(String headerLine) {
        Map<String, Integer> col = new HashMap<>();
        List<String> headers = parseCsvLine(headerLine);
        for (int i = 0; i < headers.size(); i++) {
            String name = headers.get(i).replace("\"", "").trim().toLowerCase(Locale.ROOT);
            col.put(name, i);
        }
        return col;
    }

    static Integer findColumn(Map<String, Integer> colMap, String... candidates) {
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

    static String getCellValueAsString(Cell cell) {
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

    static BigDecimal parseCellAmount(Cell cell) {
        if (cell == null) {
            return null;
        }
        return switch (cell.getCellType()) {
            case NUMERIC -> finiteBigDecimal(cell.getNumericCellValue());
            case STRING -> ImportParsingSupport.parseAmountString(cell.getStringCellValue());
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
            return ImportParsingSupport.parseAmountString(cell.getStringCellValue());
        }
        return null;
    }

    private static BigDecimal finiteBigDecimal(double value) {
        return Double.isFinite(value) ? BigDecimal.valueOf(value) : null;
    }

    static boolean isRowEmpty(Row row) {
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
