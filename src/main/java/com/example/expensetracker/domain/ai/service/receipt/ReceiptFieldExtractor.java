package com.example.expensetracker.domain.ai.service.receipt;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Package-private extractor for receipt dates, merchant header names, and itemized line entries
 * used by {@link ReceiptTextParser}.
 */
@Slf4j
final class ReceiptFieldExtractor {

    private static final int MAX_LINE_ITEMS = 200;
    private static final int MIN_VALID_YEAR = 1990;
    private static final int MAX_VALID_YEAR = 2100;
    private static final String ITEM_CURRENCY_SYMBOLS = "$₹€£";

    private static final Pattern DIGITS_ONLY_PATTERN = Pattern.compile("^\\d+$");
    private static final Pattern NON_MERCHANT_CHARS = Pattern.compile("[^A-Za-z0-9\\s&'-]");
    private static final Pattern DATE_REGEX = Pattern.compile(
            "\\b(\\d{4}[-/]\\d{1,2}[-/]\\d{1,2})\\b|\\b(\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4})\\b");
    private static final Pattern TEXT_DATE_REGEX = Pattern.compile(
            "\\b(\\d{1,2})[-/\\s]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-/\\s]+(\\d{2,4})\\b",
            Pattern.CASE_INSENSITIVE);
    private static final Map<String, Integer> MONTH_NAMES = Map.ofEntries(
            Map.entry("jan", 1), Map.entry("feb", 2), Map.entry("mar", 3), Map.entry("apr", 4),
            Map.entry("may", 5), Map.entry("jun", 6), Map.entry("jul", 7), Map.entry("aug", 8),
            Map.entry("sep", 9), Map.entry("oct", 10), Map.entry("nov", 11), Map.entry("dec", 12)
    );
    private static final List<String> IGNORED_HEADERS = List.of(
            "tax invoice", "retail invoice", "bill", "cash memo", "receipt", "welcome",
            "customer copy", "tax invoice/bill of supply", "original for recipient"
    );

    private ReceiptFieldExtractor() {}

    static String extractDate(String[] lines, Clock clock) {
        String defaultDate = LocalDate.now(clock).format(DateTimeFormatter.ISO_LOCAL_DATE);
        for (String line : lines) {
            Matcher tm = TEXT_DATE_REGEX.matcher(line);
            if (tm.find()) {
                try {
                    int day = Integer.parseInt(tm.group(1));
                    String mStr = tm.group(2).toLowerCase(Locale.ROOT).substring(0, 3);
                    Integer mNum = MONTH_NAMES.get(mStr);
                    String yrStr = tm.group(3);
                    int yr = yrStr.length() == 2 ? 2000 + Integer.parseInt(yrStr) : Integer.parseInt(yrStr);
                    if (mNum != null) {
                        String valid = tryFormatValidDate(yr, mNum, day);
                        if (valid != null) return valid;
                    }
                } catch (NumberFormatException ex) {
                    log.debug("Notice parsing textual date in line: {}", LoggingUtils.sanitize(ex.getMessage()));
                }
            }
            Matcher dm = DATE_REGEX.matcher(line);
            if (dm.find()) {
                String[] parts = dm.group(0).split("[-/]");
                try {
                    if (parts.length == 3) {
                        String valid = parseNumericDateParts(parts);
                        if (valid != null) return valid;
                    }
                } catch (NumberFormatException ex) {
                    log.debug("Notice parsing numeric date pattern: {}", LoggingUtils.sanitize(ex.getMessage()));
                }
            }
        }
        return defaultDate;
    }

    private static String parseNumericDateParts(String[] parts) {
        if (parts[0].length() == 4) {
            return tryFormatValidDate(
                    Integer.parseInt(parts[0]), Integer.parseInt(parts[1]), Integer.parseInt(parts[2]));
        }
        if (parts[2].length() == 4 || parts[2].length() == 2) {
            int yr = parts[2].length() == 2 ? 2000 + Integer.parseInt(parts[2]) : Integer.parseInt(parts[2]);
            int first = Integer.parseInt(parts[0]);
            int second = Integer.parseInt(parts[1]);
            int d = (second > 12 && first <= 12) ? second : first;
            int m = (second > 12 && first <= 12) ? first : second;
            return tryFormatValidDate(yr, m, d);
        }
        return null;
    }

    private static String tryFormatValidDate(int year, int month, int day) {
        if (year < MIN_VALID_YEAR || year > MAX_VALID_YEAR) return null;
        try {
            return LocalDate.of(year, month, day).format(DateTimeFormatter.ISO_LOCAL_DATE);
        } catch (DateTimeException _) {
            return null;
        }
    }

    static String extractMerchant(String[] lines) {
        for (int i = 0; i < Math.min(5, lines.length); i++) {
            String candidate = lines[i].trim();
            String lower = candidate.toLowerCase(Locale.ROOT);
            boolean isHeader = IGNORED_HEADERS.stream().anyMatch(lower::contains);
            if (!isHeader && candidate.length() >= 3 && !DIGITS_ONLY_PATTERN.matcher(candidate).matches()) {
                String cleaned = NON_MERCHANT_CHARS.matcher(candidate).replaceAll("").trim();
                if (!cleaned.isEmpty()) return cleaned;
            }
        }
        return "Receipt Purchase";
    }

    static List<Map<String, Object>> extractLineItems(String[] lines) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (String line : lines) {
            if (items.size() >= MAX_LINE_ITEMS) break;
            String[] parsed = matchLineItem(line.trim());
            if (parsed != null) {
                String desc = parsed[0];
                if (!desc.equalsIgnoreCase("total") && !desc.equalsIgnoreCase("subtotal") && desc.length() > 2) {
                    BigDecimal itemPrice = ReceiptAmountExtractor.parseReceiptNumber(parsed[1]);
                    if (itemPrice != null && itemPrice.signum() >= 0) {
                        items.add(Map.of("name", desc, "price", itemPrice.doubleValue()));
                    }
                }
            }
        }
        return items;
    }

    private static String[] matchLineItem(String trimmed) {
        int len = trimmed.length();
        int idx = len;
        while (idx > 0 && isAsciiDigit(trimmed.charAt(idx - 1))) idx--;
        int trailingDigits = len - idx;
        if (trailingDigits == 0) return null;

        int priceStart = idx;
        if (trailingDigits <= 2 && idx > 0 && (trimmed.charAt(idx - 1) == '.' || trimmed.charAt(idx - 1) == ',')) {
            int intEnd = idx - 1;
            int intStart = intEnd;
            while (intStart > 0 && isAsciiDigit(trimmed.charAt(intStart - 1))) intStart--;
            if (intStart < intEnd) priceStart = intStart;
        }
        if (priceStart == 0) return null;

        int descEnd;
        char before = trimmed.charAt(priceStart - 1);
        if (ITEM_CURRENCY_SYMBOLS.indexOf(before) >= 0) {
            if (priceStart < 2 || !Character.isWhitespace(trimmed.charAt(priceStart - 2))) return null;
            descEnd = priceStart - 2;
        } else if (before == '\t') {
            descEnd = priceStart - 1;
        } else if (priceStart >= 2 && Character.isWhitespace(before) && Character.isWhitespace(trimmed.charAt(priceStart - 2))) {
            descEnd = priceStart - 2;
        } else {
            return null;
        }
        return new String[]{trimmed.substring(0, descEnd).trim(), trimmed.substring(priceStart)};
    }

    private static boolean isAsciiDigit(char c) {
        return c >= '0' && c <= '9';
    }
}
