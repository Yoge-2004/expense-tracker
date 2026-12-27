package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * Period/currency validation and secure HTTP response builders for {@link ReportController}.
 */
final class ReportControllerSupport {

    //noinspection UnknownHttpHeader,SpringJavaUnknownHttpHeaderInspection
    private static final String CURRENCY_HEADER_KEY = "X-Currency";
    private static final String DEFAULT_CURRENCY = "INR";
    private static final Pattern ISO_CURRENCY_PATTERN = Pattern.compile("^[A-Z]{3}$");
    private static final int MIN_REPORT_YEAR = 1970;
    private static final int MAX_REPORT_YEAR = 2100;
    private static final int MIN_MONTH = 1;
    private static final int MAX_MONTH = 12;

    private static final String HTML_REPORT_CSP =
            "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; "
                    + "base-uri 'none'; form-action 'none'; sandbox";

    static final MediaType XLSX_MEDIA_TYPE = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private ReportControllerSupport() {
    }

    record ReportPeriod(int year, int month) {}

    static ReportPeriod resolvePeriod(Integer year, Integer month, ObjectProvider<Clock> clockProvider) {
        LocalDate today = LocalDate.now(clockProvider.getIfAvailable(Clock::systemUTC));
        int resolvedYear = year != null ? year : today.getYear();
        int resolvedMonth = month != null ? month : today.getMonthValue();
        if (resolvedYear < MIN_REPORT_YEAR || resolvedYear > MAX_REPORT_YEAR) {
            throw new IllegalArgumentException(
                    "Year must be between " + MIN_REPORT_YEAR + " and " + MAX_REPORT_YEAR);
        }
        if (resolvedMonth < MIN_MONTH || resolvedMonth > MAX_MONTH) {
            throw new IllegalArgumentException("Month must be between " + MIN_MONTH + " and " + MAX_MONTH);
        }
        return new ReportPeriod(resolvedYear, resolvedMonth);
    }

    static String resolveCurrency(String requestedCurrency, HttpHeaders headers) {
        String candidate = null;
        if (requestedCurrency != null && !requestedCurrency.isBlank()) {
            candidate = requestedCurrency;
        } else if (headers != null) {
            String headerCurrency = headers.getFirst(CURRENCY_HEADER_KEY);
            if (headerCurrency != null && !headerCurrency.isBlank()) {
                candidate = headerCurrency;
            }
        }
        if (candidate == null) {
            return DEFAULT_CURRENCY;
        }
        String normalized = candidate.trim().toUpperCase(Locale.ROOT);
        if (!ISO_CURRENCY_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("Currency must be a 3-letter ISO 4217 code");
        }
        return normalized;
    }

    static ResponseEntity<String> buildHtmlStatementResponse(String html, ReportPeriod period) {
        String filename = "financial-report-" + period.year() + "-" + period.month() + ".html";
        return HttpResponseSupport.noStoreOk()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline().filename(filename).build().toString())
                .header("Content-Security-Policy", HTML_REPORT_CSP)
                .body(html);
    }

    static ResponseEntity<byte[]> buildBinaryAttachment(byte[] raw, String filename, MediaType mediaType) {
        byte[] payload = raw != null ? raw : new byte[0];
        return HttpResponseSupport.noStoreOk()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(filename).build().toString())
                .contentType(mediaType)
                .contentLength(payload.length)
                .body(payload);
    }
}
