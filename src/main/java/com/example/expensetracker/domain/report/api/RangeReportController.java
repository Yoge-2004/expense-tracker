package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportService;
import com.example.expensetracker.domain.report.service.transfer.ReportExportRegistry;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * REST controller exposing executive date-range financial exports.
 *
 * <p>Validates date ranges, formats, and ISO-4217 currency codes before database lookups,
 * delegates rendering to registered {@link ReportExportStrategy} beans via {@link ReportExportRegistry},
 * and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Tag(
    name = "Range Reports",
    description = "Executive dashboard financial exports for a date range under /api/reports and /api/expenses."
)
@SecurityRequirement(name = "BearerAuth")
@Slf4j
@RequiredArgsConstructor
@RestController
@RequestMapping({"/api/reports", "/api/expenses"})
public class RangeReportController {

    private static final String DEFAULT_CURRENCY = "INR";
    private static final Pattern ISO_CURRENCY_PATTERN = Pattern.compile("^[A-Z]{3}$");
    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final int MAX_LOG_TOKEN_LENGTH = 32;
    private static final String XLSX_MEDIA_TYPE =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private final ExecutiveReportService executiveReportService;
    private final UserProfileService users;
    private final UserSecurity security;
    private final ReportExportRegistry exportRegistry;

    @Operation(summary = "Export range report in a registered format",
            description = "Resolves the registered export strategy for the requested format and downloads the report.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Report file generated"),
        @ApiResponse(responseCode = "400", description = "Unsupported format, invalid date range, or invalid currency",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's data",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many range report export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-range-export", maxRequests = 10, windowSeconds = 60,
            message = "Too many range report export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/range/{format}")
    public ResponseEntity<byte[]> exportByFormat(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Parameter(description = "Registered export format (e.g. excel, pdf)", required = true, example = "excel")
            @PathVariable String format,
            @Parameter(description = "Start date (yyyy-MM-dd), optional")
            @RequestParam(required = false) String from,
            @Parameter(description = "End date (yyyy-MM-dd), optional")
            @RequestParam(required = false) String to,
            @Parameter(description = "3-letter ISO-4217 currency code (defaults to user's currency)")
            @RequestParam(required = false) String currency) {
        return exportWithStrategy(userId, format, from, to, currency, null);
    }

    @Operation(summary = "Export range report as Excel",
            description = "Downloads an executive dashboard workbook (.xlsx) for the requested date range.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Excel workbook generated",
            content = @Content(mediaType = XLSX_MEDIA_TYPE)),
        @ApiResponse(responseCode = "400", description = "Invalid date range, currency, or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's data",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many Excel range report requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-range-excel", maxRequests = 10, windowSeconds = 60,
            message = "Too many Excel range report requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/range/excel")
    public ResponseEntity<byte[]> excel(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Parameter(description = "Start date (yyyy-MM-dd), optional")
            @RequestParam(required = false) String from,
            @Parameter(description = "End date (yyyy-MM-dd), optional")
            @RequestParam(required = false) String to,
            @Parameter(description = "3-letter ISO-4217 currency code (defaults to user's currency)")
            @RequestParam(required = false) String currency) {
        return exportWithStrategy(userId, "excel", from, to, currency, null);
    }

    @Operation(summary = "Export range report as PDF",
            description = "Downloads an executive dashboard PDF document for the requested date range.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "PDF document generated",
            content = @Content(mediaType = MediaType.APPLICATION_PDF_VALUE)),
        @ApiResponse(responseCode = "400", description = "Invalid date range, currency, or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's data",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many PDF range report requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-range-pdf", maxRequests = 10, windowSeconds = 60,
            message = "Too many PDF range report requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/range/pdf")
    public ResponseEntity<byte[]> pdf(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @Parameter(description = "Start date (yyyy-MM-dd), optional")
            @RequestParam(required = false) String from,
            @Parameter(description = "End date (yyyy-MM-dd), optional")
            @RequestParam(required = false) String to,
            @Parameter(description = "3-letter ISO-4217 currency code (defaults to user's currency)")
            @RequestParam(required = false) String currency) {
        return exportWithStrategy(userId, "pdf", from, to, currency, "ExpenseTracker_Executive_Report.pdf");
    }

    private ResponseEntity<byte[]> exportWithStrategy(
            Long userId, String format, String from, String to, String currency, String filenameOverride) {
        security.validateUserAccess(userId);
        ExecutiveReportDateRange range = ExecutiveReportDateRange.of(from, to);
        ReportExportStrategy strategy = exportRegistry
                .findStrategy(format)
                .orElseThrow(() -> new IllegalArgumentException(
                        "Unsupported report format: " + sanitizeToken(format)));
        String requestedCurrency = (currency != null && !currency.isBlank())
                ? validateCurrency(currency)
                : null;

        User user = user(userId);
        String resolvedCurrency = requestedCurrency != null
                ? requestedCurrency
                : resolveUserCurrency(user);
        String safeFormat = sanitizeToken(strategy.format());

        log.info("Generating executive {} report for userId={}, range='{}', currency='{}'",
                safeFormat, userId, range.label(), resolvedCurrency);
        ExecutiveReportData data = executiveReportService.loadReportData(user, range);
        byte[] raw = strategy.generate(data, range, resolvedCurrency, user.getName());
        byte[] bytes = raw != null ? raw : new byte[0];
        String filename = resolveFilename(filenameOverride, strategy, range, safeFormat);
        log.info("Executive {} report generated for userId={}, size={} bytes",
                safeFormat, userId, bytes.length);

        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .header(NOSNIFF_HEADER, NOSNIFF_VALUE)
                .contentType(strategy.mediaType())
                .contentLength(bytes.length)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(filename).build().toString())
                .body(bytes);
    }

    private User user(Long id) {
        return users.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private static String validateCurrency(String currency) {
        String normalized = currency.trim().toUpperCase(Locale.ROOT);
        if (!ISO_CURRENCY_PATTERN.matcher(normalized).matches()) {
            throw new IllegalArgumentException("Currency must be a 3-letter ISO 4217 code");
        }
        return normalized;
    }

    private static String resolveUserCurrency(User user) {
        if (user.getCurrency() != null && !user.getCurrency().isBlank()) {
            String candidate = user.getCurrency().trim().toUpperCase(Locale.ROOT);
            if (ISO_CURRENCY_PATTERN.matcher(candidate).matches()) {
                return candidate;
            }
        }
        return DEFAULT_CURRENCY;
    }

    private static String resolveFilename(
            String filenameOverride, ReportExportStrategy strategy, ExecutiveReportDateRange range, String safeFormat) {
        String candidate = filenameOverride != null ? filenameOverride : strategy.filename(range);
        if (candidate != null && !candidate.isBlank()) {
            return candidate;
        }
        return "executive-report." + (safeFormat.isEmpty() ? "bin" : safeFormat);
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
