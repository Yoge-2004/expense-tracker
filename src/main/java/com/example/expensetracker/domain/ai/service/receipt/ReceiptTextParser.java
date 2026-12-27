package com.example.expensetracker.domain.ai.service.receipt;


import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.service.receipt.ReceiptAmountExtractor.AmountBreakdown;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.time.Clock;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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
    private static final Pattern LINE_SPLIT_PATTERN = Pattern.compile("\\r?\\n");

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
        CATEGORY_KEYWORDS = Collections.unmodifiableMap(map);
    }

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

        AmountBreakdown amounts = ReceiptAmountExtractor.extractAmounts(lines, boundedText);
        String parsedDate = ReceiptFieldExtractor.extractDate(lines, clock);
        String merchant = ReceiptFieldExtractor.extractMerchant(lines);
        String category = predictCategory(boundedText, merchant);
        List<Map<String, Object>> items = ReceiptFieldExtractor.extractLineItems(lines);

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

    static BigDecimal parseReceiptNumber(String raw) {
        return ReceiptAmountExtractor.parseReceiptNumber(raw);
    }

    private String predictCategory(String text, String merchant) {
        String category = "Miscellaneous";
        String lowerAll = text.toLowerCase(Locale.ROOT);
        int maxMatches = 0;
        for (Map.Entry<String, List<String>> entry : CATEGORY_KEYWORDS.entrySet()) {
            int matches = 0;
            for (String kw : entry.getValue()) {
                if (lowerAll.contains(kw)) matches++;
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
                    if (norm != null) return norm;
                }
            } catch (RuntimeException ex) {
                log.debug("ML category prediction fallback to heuristic: {}", LoggingUtils.sanitize(ex.getMessage()));
            }
        }
        return category;
    }

    private static Double toDoubleOrNull(BigDecimal value) {
        return value != null ? value.doubleValue() : null;
    }

    private static String normalizeMlCategory(String raw) {
        if (raw == null) return null;
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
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
}
