package com.example.expensetracker.infrastructure.lite.web;

import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.IncomeKind;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;

/**
 * Validation, CSV formatting, header, and error-normalization helpers for {@link LiteWebController}.
 */
final class LiteWebSupport {

    static final int MAX_PASSWORD_BYTES = 72;
    private static final int MAX_AMOUNT_SCALE = 4;
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("1000000000000");

    private LiteWebSupport() {
    }

    static IncomeKind resolveLiteIncomeKind(IncomeDto dto) {
        if (dto == null) {
            return IncomeKind.OTHER;
        }
        try {
            IncomeKind parsed = IncomeRules.parseKind(dto.kind());
            if (parsed != null) {
                return parsed;
            }
        } catch (IllegalArgumentException _) {
            // Fall back to inferring from source label.
        }
        return IncomeRules.inferKind(dto.source());
    }

    static String buildExpensesCsv(List<Expense> expenses) {
        StringBuilder csv = new StringBuilder(Math.max(128, expenses.size() * 64));
        csv.append("Date,Category,Amount,Description\n");
        for (Expense e : expenses) {
            String cat = e.getCategory() != null ? e.getCategory().getName() : "Uncategorized";
            String desc = e.getDescription() != null ? e.getDescription() : "";
            csv.append(e.getExpenseDate() != null ? e.getExpenseDate() : "").append(',')
                    .append(csvCell(cat)).append(',')
                    .append(e.getAmount() != null ? e.getAmount().toPlainString() : "0").append(',')
                    .append(csvCell(desc)).append('\n');
        }
        return csv.toString();
    }

    static void applyNoStoreHeaders(HttpServletResponse res) {
        res.setHeader(HttpHeaders.CACHE_CONTROL, "no-store, private");
        res.setHeader(HttpHeaders.PRAGMA, "no-cache");
    }

    static BigDecimal parsePositiveAmount(String raw, String fieldLabel) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException(fieldLabel + " is required");
        }
        String trimmed = raw.trim();
        if (trimmed.indexOf('e') >= 0 || trimmed.indexOf('E') >= 0) {
            throw new IllegalArgumentException(fieldLabel + " must be a plain decimal number");
        }
        BigDecimal value = new BigDecimal(trimmed);
        if (value.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException(fieldLabel + " must be positive");
        }
        if (value.scale() > MAX_AMOUNT_SCALE) {
            throw new IllegalArgumentException(fieldLabel + " supports at most " + MAX_AMOUNT_SCALE + " decimal places");
        }
        if (value.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException(fieldLabel + " exceeds maximum allowed value");
        }
        return value;
    }

    static String normalizeCurrency(String raw) {
        String trimmed = raw != null ? raw.trim().toUpperCase(Locale.ROOT) : "";
        return trimmed.isEmpty() ? "INR" : trimmed;
    }

    static String csvCell(String raw) {
        String safe = raw != null ? raw : "";
        if (!safe.isEmpty()) {
            char first = safe.charAt(0);
            String stripped = safe.stripLeading();
            char firstNonWs = stripped.isEmpty() ? '\0' : stripped.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@'
                    || first == '\t' || first == '\r' || first == '\n'
                    || firstNonWs == '=' || firstNonWs == '+' || firstNonWs == '-' || firstNonWs == '@') {
                safe = "'" + safe;
            }
        }
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }

    static String enc(String s) {
        return URLEncoder.encode(s != null ? s : "Error", StandardCharsets.UTF_8);
    }

    static String safeErr(Exception ex, String fallback) {
        // Normalize ownership/existence exceptions to the generic fallback so error redirects
        // cannot be used as a cross-user resource-ID oracle.
        if (ex instanceof AccessDeniedException || ex instanceof NoSuchElementException) {
            return fallback;
        }
        if (ex instanceof IllegalArgumentException || ex instanceof DateTimeParseException) {
            String msg = ex.getMessage();
            if (msg != null && !msg.isBlank() && msg.length() <= 140) {
                String lower = msg.toLowerCase(Locale.ROOT);
                if (!lower.contains("sql")
                        && !lower.contains("exception")
                        && !lower.contains("does not belong")
                        && !lower.contains("not found")) {
                    return msg;
                }
            }
        }
        return fallback;
    }
}
