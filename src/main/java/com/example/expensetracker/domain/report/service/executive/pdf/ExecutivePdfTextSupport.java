package com.example.expensetracker.domain.report.service.executive.pdf;

import com.example.expensetracker.domain.expense.model.Category;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.Locale;

/**
 * Text sanitization, currency formatting, and null-safe accessor helpers
 * for {@link ExecutivePdfLayoutSupport} and {@link ExecutivePdfReportGenerator}.
 */
final class ExecutivePdfTextSupport {

    private static final int MAX_CELL_TEXT_LENGTH = 500;

    private ExecutivePdfTextSupport() {}

    static String cleanCurrency(String c) {
        if (c == null || c.isBlank()) {
            return "INR";
        }
        String candidate = c.contains(",") ? c.split(",")[0] : c;
        String trimmed = candidate.trim();
        return trimmed.isEmpty() ? "INR" : trimmed;
    }

    static String safe(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_CELL_TEXT_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\t') {
                sb.append(' ');
            } else if (ch < 0x20 || ch == 0x7F || (ch >= 0x202A && ch <= 0x202E) || (ch >= 0x2066 && ch <= 0x2069)) {
                continue;
            } else {
                sb.append(ch);
            }
            if (sb.length() >= MAX_CELL_TEXT_LENGTH) {
                return sb.append("...").toString();
            }
        }
        return sb.toString();
    }

    static String symbol(String c) {
        String upper = cleanCurrency(c).toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "INR" -> "Rs.";
            case "USD" -> "$";
            case "EUR" -> "\u20AC";
            case "GBP" -> "\u00A3";
            case "JPY" -> "\u00A5";
            case "AED" -> "AED";
            default -> {
                try {
                    String sym = Currency.getInstance(upper).getSymbol(Locale.ROOT);
                    if ("$".equals(sym) || "\u20AC".equals(sym) || "\u00A3".equals(sym) || "\u00A5".equals(sym)) {
                        yield sym;
                    }
                    yield upper;
                } catch (Exception _) {
                    yield upper;
                }
            }
        };
    }

    static <T> List<T> safeList(List<T> items) {
        return items == null ? List.of() : items;
    }

    static String fmt(BigDecimal value) {
        return value == null ? "0.00" : String.format(Locale.US, "%,.2f", value);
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
}
