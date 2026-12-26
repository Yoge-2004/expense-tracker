package com.example.expensetracker.domain.ai.service;

import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * High-cohesion heuristic and machine-learning text parser for physical &amp; digital receipts.
 * Decouples text pattern recognition, exact {@link BigDecimal} tax reconciliation, calendar-valid
 * date extraction, and NLP categorization from image preprocessing and OCR runners.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class ReceiptTextParser {

    static final int MAX_RECEIPT_TEXT_CHARS = 100_000;
    private static final int MAX_LINE_ITEMS = 200;
    private static final int MIN_VALID_YEAR = 1990;
    private static final int MAX_VALID_YEAR = 2100;

    private final MlInferenceClient mlInferenceClient;
    private final Clock clock;

    public ReceiptTextParser() {
        this(null, Clock.systemUTC());
    }

    public ReceiptTextParser(MlInferenceClient mlInferenceClient) {
        this(mlInferenceClient, Clock.systemUTC());
    }

    ReceiptTextParser(MlInferenceClient mlInferenceClient, Clock clock) {
        this.mlInferenceClient = mlInferenceClient;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Autowired
    public ReceiptTextParser(
            @Autowired(required = false) MlInferenceClient mlInferenceClient,
            ObjectProvider<Clock> clockProvider,
            @Value("${app.notifications.zone:Asia/Kolkata}") String zone) {
        this(mlInferenceClient, NotificationProperties.inZone(
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC(), zone));
    }

    private static final Map<String, List<String>> CATEGORY_KEYWORDS;
    static {
        Map<String, List<String>> map = new LinkedHashMap<>();
        map.put("Food & Dining", List.of("restaurant", "cafe", "coffee", "bistro", "burger", "pizza", "swiggy", "zomato", "dining", "bar", "bakery", "kitchen", "grill", "starbucks", "subway", "mcdonald"));
        map.put("Groceries", List.of("supermarket", "grocery", "mart", "store", "provisions", "reliance", "dmart", "spencer", "vegetables", "fruits", "milk", "dairy", "trader joe", "whole foods", "walmart", "costco"));
        map.put("Transportation", List.of("fuel", "petrol", "diesel", "gas", "shell", "hpcl", "bpcl", "ioc", "uber", "ola", "metro", "auto", "rail", "parking", "toll", "chevron", "exxon"));
        map.put("Shopping", List.of("clothing", "apparel", "retail", "mall", "fashion", "zara", "h&m", "uniqlo", "lifestyle", "westside", "amazon", "flipkart", "target", "nike", "adidas"));
        map.put("Utilities", List.of("electricity", "power", "water", "gas bill", "broadband", "wifi", "internet", "airtel", "jio", "vodafone", "telecom", "utility"));
        map.put("Health & Medical", List.of("pharmacy", "chemist", "drug", "hospital", "clinic", "medical", "apollo", "medplus", "healthcare", "diagnostic", "lab", "walgreens", "cvs"));
        map.put("Entertainment", List.of("cinema", "movie", "theatre", "imax", "pvr", "inox", "concert", "game", "bowling", "netflix", "spotify"));
        // Keep insertion order: when two categories tie, the first one listed wins on every JVM start.
        CATEGORY_KEYWORDS = Collections.unmodifiableMap(map);
    }

    private static final String CURRENCY_SYMBOLS = "[\\s:₹$€£]*+(?:(?:rs\\.?|inr)\\s*+)?";
    // Western (12,345.00), Indian lakh/crore (1,23,456.00), European (1.234,50), space-grouped and plain numbers,
    // each with an optional one or two digit decimal part. Alternatives are ordered so the longest grouping wins.
    private static final String AMOUNT_PATTERN =
            "((?:[0-9]{1,3}(?:[,\\s.][0-9]{3})++|[0-9]{1,2}(?:,[0-9]{2}(?=,))++,[0-9]{3}|[0-9]++)(?:[.,][0-9]{1,2})?)";
    // Tax lines often print only the rate ("CGST 9%"); the amount must never be that rate or part of a longer number.
    private static final String TAX_AMOUNT_PATTERN = AMOUNT_PATTERN + "(?![0-9]|[.,][0-9]|\\s*%)";
    private static final String TAX_RATE_PATTERN = "(?:\\s*+(?:@\\s*+)?\\d+(?:\\.\\d+)?%?)?";

    private static final Pattern LINE_SPLIT_PATTERN = Pattern.compile("\\r?\\n");
    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");
    private static final Pattern DIGITS_ONLY_PATTERN = Pattern.compile("^\\d+$");
    private static final Pattern NON_MERCHANT_CHARS = Pattern.compile("[^A-Za-z0-9\\s&'-]");
    private static final String ITEM_CURRENCY_SYMBOLS = "$₹€£";

    private static final Pattern SUBTOTAL_REGEX = Pattern.compile(
            "(?:sub\\s*+total|item\\s*+total|sub-total|items?\\s*+value|base\\s*+(?:amount|total)|taxable\\s*+value|gross\\s*+(?:amount|total))" + CURRENCY_SYMBOLS + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern CGST_REGEX = Pattern.compile(
            "(?:cgst|central\\s*+gst)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern SGST_REGEX = Pattern.compile(
            "(?:sgst|state\\s*+gst|utgst)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern IGST_REGEX = Pattern.compile(
            "(?:igst|integrated\\s*+gst)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern VAT_REGEX = Pattern.compile(
            "(?:vat|value\\s*+added\\s*+tax)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern GEN_TAX_REGEX = Pattern.compile(
            "(?:service\\s*+tax|cess|total\\s*+tax|tax\\s*+amount|\\btax(?:es)?" + TAX_RATE_PATTERN + "|\\bgst" + TAX_RATE_PATTERN + ")" + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern DISCOUNT_REGEX = Pattern.compile(
            "(?:discount|coupon|promo|instant\\s*+savings?|less)(?:\\s*+\\([^)]*+\\))?[\\s:₹$€£\\-]*+(?:(?:rs\\.?|inr)\\s*+)?" + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern CHARGES_REGEX = Pattern.compile(
            "(?:delivery(?:\\s*+fee|\\s*+charge)?|packing(?:\\s*+charge)?|service\\s*+charge|tip|gratuity|convenience\\s*+fee)(?:\\s*+\\([^)]*+\\))?[\\s:₹$€£+]*+(?:(?:rs\\.?|inr)\\s*+)?" + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern GRAND_TOTAL_REGEX = Pattern.compile(
            "(?:grand\\s*+total|net\\s*+(?:amount\\s*+)?payable|total\\s*+payable|amount\\s*+payable|invoice\\s*+total|final\\s*+(?:amount|total)|bill\\s*+total|total\\s*+amount|amount\\s*+due|total\\s*+due|total\\s*+paid|paid\\s*+amount)" + CURRENCY_SYMBOLS + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern GENERIC_TOTAL_REGEX = Pattern.compile(
            "(?:^|\\s)total" + CURRENCY_SYMBOLS + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern CURRENCY_PREFIX_REGEX = Pattern.compile(
            "(?:[₹$€£]|\\brs\\.?|\\binr)\\s*+" + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern DATE_REGEX = Pattern.compile(
            "\\b(\\d{4}[-/]\\d{1,2}[-/]\\d{1,2})\\b|\\b(\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4})\\b");
    private static final Pattern TEXT_DATE_REGEX = Pattern.compile(
            "\\b(\\d{1,2})[-/\\s]+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[-/\\s]+(\\d{2,4})\\b", Pattern.CASE_INSENSITIVE);
    private static final Map<String, Integer> MONTH_NAMES = Map.ofEntries(
            Map.entry("jan", 1), Map.entry("feb", 2), Map.entry("mar", 3), Map.entry("apr", 4),
            Map.entry("may", 5), Map.entry("jun", 6), Map.entry("jul", 7), Map.entry("aug", 8),
            Map.entry("sep", 9), Map.entry("oct", 10), Map.entry("nov", 11), Map.entry("dec", 12)
    );

    private static final List<String> IGNORED_HEADERS = List.of(
            "tax invoice", "retail invoice", "bill", "cash memo", "receipt", "welcome",
            "customer copy", "tax invoice/bill of supply", "original for recipient"
    );

    /** Executes {@code parseReceiptText} (parse receipt text). */
    public Map<String, Object> parseReceiptText(String text) {
        Map<String, Object> result = new LinkedHashMap<>();
        if (text == null || text.isBlank()) {
            return result;
        }

        String boundedText = text.length() > MAX_RECEIPT_TEXT_CHARS
                ? text.substring(0, MAX_RECEIPT_TEXT_CHARS)
                : text;
        String[] lines = LINE_SPLIT_PATTERN.split(boundedText);

        AmountBreakdown amounts = extractAmounts(lines, boundedText);
        String parsedDate = extractDate(lines);
        String merchant = extractMerchant(lines);
        String category = predictCategory(boundedText, merchant);
        List<Map<String, Object>> items = extractLineItems(lines);

        Map<String, Object> breakdown = new LinkedHashMap<>();
        breakdown.put("subtotal", toDoubleOrNull(amounts.subtotal()));
        breakdown.put("cgst", toDoubleOrNull(amounts.cgst()));
        breakdown.put("sgst", toDoubleOrNull(amounts.sgst()));
        breakdown.put("igst", toDoubleOrNull(amounts.igst()));
        breakdown.put("vat", toDoubleOrNull(amounts.vat()));
        breakdown.put("totalTax", toDoubleOrNull(amounts.totalTax()));
        breakdown.put("discount", toDoubleOrNull(amounts.discount()));
        breakdown.put("charges", toDoubleOrNull(amounts.charges()));
        breakdown.put("grandTotal", toDoubleOrNull(amounts.grandTotal() != null ? amounts.grandTotal() : amounts.amount()));

        result.put("amount", toDoubleOrNull(amounts.amount()));
        result.put("date", parsedDate);
        result.put("merchant", merchant);
        result.put("category", category);
        result.put("breakdown", breakdown);
        result.put("items", items);

        return result;
    }

    private AmountBreakdown extractAmounts(String[] lines, String fullText) {
        BigDecimal subtotal = null;
        BigDecimal cgst = null;
        BigDecimal sgst = null;
        BigDecimal igst = null;
        BigDecimal vat = null;
        BigDecimal totalTax = null;
        BigDecimal discount = null;
        BigDecimal charges = null;
        BigDecimal grandTotal = null;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty()) {
                continue;
            }
            if (grandTotal == null) grandTotal = extractVal(line, GRAND_TOTAL_REGEX);
            if (subtotal == null) subtotal = extractVal(line, SUBTOTAL_REGEX);
            if (cgst == null) cgst = extractVal(line, CGST_REGEX);
            if (sgst == null) sgst = extractVal(line, SGST_REGEX);
            if (igst == null) igst = extractVal(line, IGST_REGEX);
            if (vat == null) vat = extractVal(line, VAT_REGEX);
            if (totalTax == null) totalTax = extractVal(line, GEN_TAX_REGEX);
            if (discount == null) discount = extractVal(line, DISCOUNT_REGEX);
            if (charges == null) charges = extractVal(line, CHARGES_REGEX);
        }

        BigDecimal itemizedTaxes = zeroIfNull(cgst)
                .add(zeroIfNull(sgst))
                .add(zeroIfNull(igst))
                .add(zeroIfNull(vat));
        if (itemizedTaxes.signum() > 0) {
            totalTax = itemizedTaxes.setScale(2, RoundingMode.HALF_UP);
        }

        if (grandTotal == null) {
            for (int i = lines.length - 1; i >= 0; i--) {
                if (SUBTOTAL_REGEX.matcher(lines[i]).find()) {
                    continue;
                }
                BigDecimal val = extractVal(lines[i], GENERIC_TOTAL_REGEX);
                if (val != null) {
                    grandTotal = val;
                    break;
                }
            }
        }

        if (grandTotal == null && subtotal != null && totalTax != null) {
            BigDecimal calc = subtotal.add(totalTax)
                    .add(zeroIfNull(charges))
                    .subtract(zeroIfNull(discount))
                    .setScale(2, RoundingMode.HALF_UP);
            grandTotal = calc.signum() < 0 ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP) : calc;
        }

        BigDecimal amount = grandTotal != null ? grandTotal : subtotal;
        if (amount == null) {
            Matcher curMatcher = CURRENCY_PREFIX_REGEX.matcher(fullText);
            BigDecimal maxVal = BigDecimal.ZERO;
            while (curMatcher.find()) {
                BigDecimal val = parseReceiptNumber(curMatcher.group(1));
                if (val != null && val.compareTo(maxVal) > 0) {
                    maxVal = val;
                }
            }
            if (maxVal.signum() > 0) {
                amount = maxVal;
                grandTotal = amount;
            }
        }

        return new AmountBreakdown(subtotal, cgst, sgst, igst, vat, totalTax, discount, charges, grandTotal, amount);
    }

    private String extractDate(String[] lines) {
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
                        if (valid != null) {
                            return valid;
                        }
                    }
                } catch (NumberFormatException ex) {
                    log.debug("Notice parsing textual date in line: {}", LoggingUtils.sanitize(ex.getMessage()));
                }
            }
            Matcher dm = DATE_REGEX.matcher(line);
            if (dm.find()) {
                String rawDate = dm.group(0);
                String[] parts = rawDate.split("[-/]");
                try {
                    if (parts.length == 3) {
                        String valid = null;
                        if (parts[0].length() == 4) {
                            valid = tryFormatValidDate(
                                    Integer.parseInt(parts[0]),
                                    Integer.parseInt(parts[1]),
                                    Integer.parseInt(parts[2]));
                        } else if (parts[2].length() == 4 || parts[2].length() == 2) {
                            int yr = parts[2].length() == 2 ? 2000 + Integer.parseInt(parts[2]) : Integer.parseInt(parts[2]);
                            int first = Integer.parseInt(parts[0]);
                            int second = Integer.parseInt(parts[1]);
                            int d = first;
                            int m = second;
                            if (second > 12 && first <= 12) {
                                m = first;
                                d = second;
                            }
                            valid = tryFormatValidDate(yr, m, d);
                        }
                        if (valid != null) {
                            return valid;
                        }
                    }
                } catch (NumberFormatException ex) {
                    log.debug("Notice parsing numeric date pattern: {}", LoggingUtils.sanitize(ex.getMessage()));
                }
            }
        }
        return defaultDate;
    }

    private static String tryFormatValidDate(int year, int month, int day) {
        if (year < MIN_VALID_YEAR || year > MAX_VALID_YEAR) {
            return null;
        }
        try {
            return LocalDate.of(year, month, day).format(DateTimeFormatter.ISO_LOCAL_DATE);
        } catch (DateTimeException _) {
            return null;
        }
    }

    private static String extractMerchant(String[] lines) {
        for (int i = 0; i < Math.min(5, lines.length); i++) {
            String candidate = lines[i].trim();
            String lower = candidate.toLowerCase(Locale.ROOT);
            boolean isHeader = IGNORED_HEADERS.stream().anyMatch(lower::contains);
            if (!isHeader && candidate.length() >= 3 && !DIGITS_ONLY_PATTERN.matcher(candidate).matches()) {
                String cleaned = NON_MERCHANT_CHARS.matcher(candidate).replaceAll("").trim();
                if (!cleaned.isEmpty()) {
                    return cleaned;
                }
            }
        }
        return "Receipt Purchase";
    }

    private String predictCategory(String text, String merchant) {
        String category = "Miscellaneous";
        String lowerAll = text.toLowerCase(Locale.ROOT);
        int maxMatches = 0;
        for (Map.Entry<String, List<String>> entry : CATEGORY_KEYWORDS.entrySet()) {
            int matches = 0;
            for (String kw : entry.getValue()) {
                if (lowerAll.contains(kw)) {
                    matches++;
                }
            }
            if (matches > maxMatches) {
                maxMatches = matches;
                category = entry.getKey();
            }
        }

        if (mlInferenceClient != null && maxMatches <= 1) {
            try {
                String candidateText = merchant + " " + text.substring(0, Math.min(text.length(), 200));
                MlClassificationResponse mlRes = mlInferenceClient.classify(new MlClassificationRequest(candidateText, 1));
                if (mlRes != null && mlRes.category() != null && mlRes.confidence() >= 0.45) {
                    String norm = normalizeMlCategory(mlRes.category());
                    if (norm != null) {
                        return norm;
                    }
                }
            } catch (RuntimeException ex) {
                log.debug("ML category prediction fallback to heuristic: {}", LoggingUtils.sanitize(ex.getMessage()));
            }
        }
        return category;
    }

    private static List<Map<String, Object>> extractLineItems(String[] lines) {
        List<Map<String, Object>> items = new ArrayList<>();
        for (String line : lines) {
            if (items.size() >= MAX_LINE_ITEMS) {
                break;
            }
            String[] parsed = matchLineItem(line.trim());
            if (parsed != null) {
                String desc = parsed[0];
                if (!desc.equalsIgnoreCase("total") && !desc.equalsIgnoreCase("subtotal") && desc.length() > 2) {
                    BigDecimal itemPrice = parseReceiptNumber(parsed[1]);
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
        while (idx > 0 && isAsciiDigit(trimmed.charAt(idx - 1))) {
            idx--;
        }
        int trailingDigits = len - idx;
        if (trailingDigits == 0) {
            return null;
        }
        int priceStart = idx;
        if (trailingDigits <= 2 && idx > 0 && (trimmed.charAt(idx - 1) == '.' || trimmed.charAt(idx - 1) == ',')) {
            int intEnd = idx - 1;
            int intStart = intEnd;
            while (intStart > 0 && isAsciiDigit(trimmed.charAt(intStart - 1))) {
                intStart--;
            }
            if (intStart < intEnd) {
                priceStart = intStart;
            }
        }
        if (priceStart == 0) {
            return null;
        }
        int descEnd;
        char before = trimmed.charAt(priceStart - 1);
        if (ITEM_CURRENCY_SYMBOLS.indexOf(before) >= 0) {
            if (priceStart < 2 || !Character.isWhitespace(trimmed.charAt(priceStart - 2))) {
                return null;
            }
            descEnd = priceStart - 2;
        } else if (before == '\t') {
            descEnd = priceStart - 1;
        } else if (priceStart >= 2
                && Character.isWhitespace(before)
                && Character.isWhitespace(trimmed.charAt(priceStart - 2))) {
            descEnd = priceStart - 2;
        } else {
            return null;
        }
        return new String[]{trimmed.substring(0, descEnd).trim(), trimmed.substring(priceStart)};
    }

    private static boolean isAsciiDigit(char c) {
        return c >= '0' && c <= '9';
    }

    private static BigDecimal extractVal(String line, Pattern pattern) {
        Matcher m = pattern.matcher(line);
        if (m.find()) {
            return parseReceiptNumber(m.group(1));
        }
        return null;
    }

    static BigDecimal parseReceiptNumber(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String compact = WHITESPACE_PATTERN.matcher(raw.trim()).replaceAll("");
        if (compact.isEmpty()) {
            return null;
        }
        int lastComma = compact.lastIndexOf(',');
        int lastDot = compact.lastIndexOf('.');
        String normalized;
        if (lastComma > lastDot) {
            int digitsAfterComma = compact.length() - lastComma - 1;
            if (digitsAfterComma == 1 || digitsAfterComma == 2) {
                // European decimal comma (e.g., "12,50" or "1.234,50")
                String intPart = compact.substring(0, lastComma).replace(".", "").replace(",", "");
                String fracPart = compact.substring(lastComma + 1);
                normalized = intPart + "." + fracPart;
            } else {
                // Thousands separator comma (e.g., "1,234")
                normalized = compact.replace(",", "");
            }
        } else {
            normalized = compact.replace(",", "");
        }
        try {
            BigDecimal value = new BigDecimal(normalized);
            return value.signum() >= 0 ? value : null;
        } catch (NumberFormatException _) {
            return null;
        }
    }

    private static BigDecimal zeroIfNull(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }

    private static Double toDoubleOrNull(BigDecimal value) {
        return value != null ? value.doubleValue() : null;
    }

    private static String normalizeMlCategory(String raw) {
        if (raw == null) return null;
        String lower = raw.trim().toLowerCase(Locale.ROOT);
        return switch (lower) {
            case "food", "dining", "restaurant", "food & dining" -> "Food & Dining";
            case "groceries", "grocery", "supermarket" -> "Groceries";
            case "transport", "transportation", "travel", "fuel" -> "Transportation";
            case "shopping", "retail", "apparel" -> "Shopping";
            case "utilities", "bills", "utility" -> "Utilities";
            case "health", "medical", "healthcare" -> "Health & Medical";
            case "entertainment", "leisure", "movies" -> "Entertainment";
            default -> null;
        };
    }

    private record AmountBreakdown(
            BigDecimal subtotal,
            BigDecimal cgst,
            BigDecimal sgst,
            BigDecimal igst,
            BigDecimal vat,
            BigDecimal totalTax,
            BigDecimal discount,
            BigDecimal charges,
            BigDecimal grandTotal,
            BigDecimal amount) {
    }
}
