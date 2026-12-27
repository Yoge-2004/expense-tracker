package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.domain.user.model.User;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Currency validation, filename resolution, log sanitization, and attachment response helpers for
 * {@link RangeReportController}.
 */
final class RangeReportExportSupport {

    private static final String DEFAULT_CURRENCY = "INR";
    private static final Pattern ISO_CURRENCY_PATTERN = Pattern.compile("^[A-Z]{3}$");
    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final int MAX_LOG_TOKEN_LENGTH = 32;

    private RangeReportExportSupport() {
    }

    static String validateCurrency(String currency) {
        String normalized = currency.trim().toUpperCase(Locale.ROOT);
        if (!ISO_CURRENCY_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("Currency must be a 3-letter ISO 4217 code");
        }
        return normalized;
    }

    static String resolveUserCurrency(User user) {
        if (user.getCurrency() != null && !user.getCurrency().isBlank()) {
            String candidate = user.getCurrency().trim().toUpperCase(Locale.ROOT);
            if (ISO_CURRENCY_PATTERN.matcher(candidate).matches()) {
                return candidate;
            }
        }
        return DEFAULT_CURRENCY;
    }

    static String resolveFilename(
            String filenameOverride,
            ReportExportStrategy strategy,
            ExecutiveReportDateRange range,
            String safeFormat) {
        String candidate = filenameOverride != null ? filenameOverride : strategy.filename(range);
        if (candidate != null && !candidate.isBlank()) {
            return candidate;
        }
        return "executive-report." + (safeFormat.isEmpty() ? "bin" : safeFormat);
    }

    static ResponseEntity<byte[]> buildAttachmentResponse(byte[] bytes, MediaType mediaType, String filename) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .contentType(mediaType)
                .contentLength(bytes.length)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(filename).build().toString())
                .body(bytes);
    }

    static String sanitizeToken(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_LOG_TOKEN_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!Character.isISOControl(c)) {
                if (sb.length() >= MAX_LOG_TOKEN_LENGTH) {
                    sb.append("...");
                    break;
                }
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
