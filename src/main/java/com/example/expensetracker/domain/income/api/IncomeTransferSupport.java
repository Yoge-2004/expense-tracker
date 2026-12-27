package com.example.expensetracker.domain.income.api;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * Package-private HTTP transfer header, currency resolution, and log-sanitization helpers for
 * {@link IncomeTransferController}.
 */
final class IncomeTransferSupport {

    static final MediaType CSV_MEDIA_TYPE = MediaType.parseMediaType("text/csv; charset=UTF-8");
    static final MediaType EXCEL_MEDIA_TYPE = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    static final int MAX_LOG_CURRENCY_LENGTH = 16;
    static final int MAX_LOG_FILENAME_LENGTH = 128;

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";

    private IncomeTransferSupport() {
    }

    static String resolvePreferredCurrency(String currencyParam, String currencyHeader) {
        if (currencyParam != null && !currencyParam.isBlank()) {
            return currencyParam.trim();
        }
        if (currencyHeader != null && !currencyHeader.isBlank()) {
            return currencyHeader.trim();
        }
        return null;
    }

    static ResponseEntity<byte[]> exportResponse(String filename, MediaType mediaType, byte[] bytes) {
        byte[] safeBytes = bytes != null ? bytes : new byte[0];
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .contentType(mediaType)
                .contentLength(safeBytes.length)
                .body(safeBytes);
    }

    static String sanitizeForLog(String value, int maxLength) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), maxLength));
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!Character.isISOControl(c)) {
                if (sb.length() >= maxLength) {
                    sb.append("...");
                    break;
                }
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
