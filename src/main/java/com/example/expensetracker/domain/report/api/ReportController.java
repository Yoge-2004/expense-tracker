package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.report.service.monthly.MonthlyReportService;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementExportService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for monthly financial reports, email summaries, and full financial statement exports.
 *
 * <p>Validates period and ISO-4217 currency parameters, rate-limits heavy exports and email delivery,
 * and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Tag(
    name = "Reports",
    description = "Monthly financial summaries, email delivery, and full Excel/PDF financial statement exports."
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/reports")
public class ReportController {

    private final MonthlyReportService monthlyReportService;
    private final FinancialStatementExportService financialStatementExportService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;
    private final ObjectProvider<Clock> clockProvider;

    @Operation(summary = "Get monthly financial report JSON",
            description = "Returns aggregated inflow, outflow, net cash flow, savings rate, budgets, and top items.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Monthly report generated",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = MonthlyReportDto.class))),
        @ApiResponse(responseCode = "400", description = "User not found or invalid period parameters",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot read another user's report",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/monthly/user/{userId}")
    public ResponseEntity<MonthlyReportDto> getMonthlyReport(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month) {
        userSecurity.validateUserAccess(userId);
        ReportControllerSupport.ReportPeriod period = ReportControllerSupport.resolvePeriod(year, month, clockProvider);
        log.info("Generating monthly report JSON for userId={}, period={}-{}", userId, period.year(), period.month());
        MonthlyReportDto report = monthlyReportService.generateMonthlyReport(userId, period.year(), period.month());
        return HttpResponseSupport.noStoreOk().body(report);
    }

    @Operation(summary = "Export monthly statement to standalone HTML",
            description = "Renders a sandboxed standalone HTML monthly financial statement.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "HTML statement generated",
            content = @Content(mediaType = MediaType.TEXT_HTML_VALUE)),
        @ApiResponse(responseCode = "400", description = "User not found or invalid period parameters",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's report",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many HTML report requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-monthly-html", maxRequests = 20, message = "Too many HTML report requests. Please try again in %d seconds.")
    @GetMapping(value = "/monthly/user/{userId}/html", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> getMonthlyReportHtml(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month) {
        userSecurity.validateUserAccess(userId);
        ReportControllerSupport.ReportPeriod period = ReportControllerSupport.resolvePeriod(year, month, clockProvider);
        String html = monthlyReportService.generateMonthlyReportHtml(userId, period.year(), period.month());
        return ReportControllerSupport.buildHtmlStatementResponse(html, period);
    }

    @Operation(summary = "Send monthly financial summary email",
            description = "Triggers delivery of the monthly financial summary email for the specified period.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Monthly report email queued or sent",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE)),
        @ApiResponse(responseCode = "400", description = "User not found or invalid period parameters",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot email another user's report",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many monthly report email requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-monthly-email", maxRequests = 5, windowSeconds = 300, message = "Too many monthly report email requests. Please try again in %d seconds.")
    @PostMapping("/monthly/user/{userId}/send-email")
    public ResponseEntity<Map<String, Object>> sendMonthlyReportEmail(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @RequestParam(required = false) Integer year,
            @RequestParam(required = false) Integer month) {
        userSecurity.validateUserAccess(userId);
        ReportControllerSupport.ReportPeriod period = ReportControllerSupport.resolvePeriod(year, month, clockProvider);
        monthlyReportService.sendMonthlyReportEmail(userId, period.year(), period.month());
        return HttpResponseSupport.noStoreOk().body(Map.of("message", "Monthly report email successfully sent."));
    }

    @Operation(summary = "Export complete financial workbook to Excel (.xlsx)",
            description = "Generates an Excel workbook containing expenses, incomes, goals, budgets, and summary.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Excel workbook generated",
            content = @Content(mediaType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
        @ApiResponse(responseCode = "400", description = "User not found or invalid currency code",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's statement",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many Excel export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-export-excel", message = "Too many Excel export requests. Please try again in %d seconds.")
    @GetMapping({"/user/{userId}/export/excel", "/user/{userId}/export/xlsx"})
    public ResponseEntity<byte[]> exportFinancialStatementExcel(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @RequestParam(value = "currency", required = false) String currencyParam,
            @RequestHeader(required = false) HttpHeaders headers) {
        userSecurity.validateUserAccess(userId);
        String currency = ReportControllerSupport.resolveCurrency(currencyParam, headers);
        User user = requireUserRecord(userId);
        byte[] raw = financialStatementExportService.exportFinancialStatementExcel(user, currency);
        return ReportControllerSupport.buildBinaryAttachment(
                raw, "financial-summary.xlsx", ReportControllerSupport.XLSX_MEDIA_TYPE);
    }

    @Operation(summary = "Export complete financial statement to PDF",
            description = "Generates a PDF financial statement covering expenses, incomes, goals, budgets, and summary.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "PDF financial statement generated",
            content = @Content(mediaType = MediaType.APPLICATION_PDF_VALUE)),
        @ApiResponse(responseCode = "400", description = "User not found or invalid currency code",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's statement",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many PDF export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "report-export-pdf", message = "Too many PDF export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/pdf")
    public ResponseEntity<byte[]> exportFinancialStatementPdf(
            @Parameter(description = "User ID", required = true, example = "1")
            @PathVariable Long userId,
            @RequestParam(value = "currency", required = false) String currencyParam,
            @RequestHeader(required = false) HttpHeaders headers) {
        userSecurity.validateUserAccess(userId);
        String currency = ReportControllerSupport.resolveCurrency(currencyParam, headers);
        User user = requireUserRecord(userId);
        byte[] raw = financialStatementExportService.exportFinancialStatementPdf(user, currency);
        return ReportControllerSupport.buildBinaryAttachment(
                raw, "financial-statement.pdf", MediaType.APPLICATION_PDF);
    }

    private User requireUserRecord(Long userId) {
        return userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }
}
