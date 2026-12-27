package com.example.expensetracker.domain.goal.api;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.math.BigDecimal;

import com.example.expensetracker.domain.goal.dto.SavingsDepositRequest;

/**
 * Package-private HTTP response, deposit-validation, and log-sanitization support for
 * {@link SavingsGoalController}.
 */
final class SavingsGoalControllerSupport {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final int MAX_LOG_NAME_LENGTH = 64;
    private static final int MAX_DEPOSIT_SCALE = 2;
    private static final BigDecimal MAX_DEPOSIT_AMOUNT = new BigDecimal("999999999999999.99");

    private SavingsGoalControllerSupport() {
    }

    static BigDecimal resolveDepositAmount(SavingsDepositRequest request, BigDecimal queryAmount) {
        BigDecimal effectiveAmount = (request != null && request.amount() != null)
                ? request.amount()
                : queryAmount;
        if (effectiveAmount == null || effectiveAmount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Deposit amount must be positive");
        }
        BigDecimal normalized = effectiveAmount.stripTrailingZeros();
        if (normalized.scale() > MAX_DEPOSIT_SCALE || effectiveAmount.compareTo(MAX_DEPOSIT_AMOUNT) > 0) {
            throw new IllegalArgumentException(
                    "Deposit amount must have at most 15 integer digits and 2 decimal places");
        }
        return effectiveAmount;
    }

    static <T> ResponseEntity<T> noStoreResponse(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .body(body);
    }

    static ResponseEntity<Void> noStoreNoContent() {
        return ResponseEntity.noContent()
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .build();
    }

    static String sanitizeForLog(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_LOG_NAME_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (!Character.isISOControl(c)) {
                if (sb.length() >= MAX_LOG_NAME_LENGTH) {
                    sb.append("...");
                    break;
                }
                sb.append(c);
            }
        }
        return sb.toString();
    }
}
