package com.example.expensetracker.domain.income.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.income.service.IncomeExportService;
import com.example.expensetracker.domain.income.service.IncomeImportService;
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
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

/**
 * REST controller handling bulk income dataset export and import across CSV, JSON, PDF, and Excel.
 *
 * <p>Applies per-endpoint rate limits, sanitizes user-controlled values before logging,
 * and adds {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff}
 * headers to all financial transfer responses.</p>
 */
@Tag(
    name = "Income Transfers",
    description = "Export and import income datasets in CSV, JSON, PDF, and Excel formats."
)
@Slf4j
@RestController
@RequestMapping("/api/incomes")
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
public class IncomeTransferController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final MediaType CSV_MEDIA_TYPE = MediaType.parseMediaType("text/csv; charset=UTF-8");
    private static final MediaType EXCEL_MEDIA_TYPE = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private static final int MAX_LOG_CURRENCY_LENGTH = 16;
    private static final int MAX_LOG_FILENAME_LENGTH = 128;

    private final UserProfileService userService;
    private final IncomeExportService exportService;
    private final IncomeImportService incomeImportService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Export incomes to CSV",
        description = "Generates a downloadable CSV file of recorded user income entries.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "CSV file generated"),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-export-csv", maxRequests = 20, windowSeconds = 60,
            message = "Too many income CSV export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/csv")
    public ResponseEntity<byte[]> exportCsv(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Exporting incomes to CSV for userId={}", userId);
        byte[] bytes = exportService.exportIncomesToCsv(user);
        log.info("Incomes CSV export generated for userId={}, byteCount={}", userId, bytes != null ? bytes.length : 0);
        return exportResponse("incomes.csv", CSV_MEDIA_TYPE, bytes);
    }

    @Operation(summary = "Export incomes to JSON",
        description = "Generates a downloadable JSON array of recorded user income entries.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "JSON export generated"),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-export-json", maxRequests = 20, windowSeconds = 60,
            message = "Too many income JSON export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/json")
    public ResponseEntity<byte[]> exportJson(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Exporting incomes to JSON for userId={}", userId);
        byte[] bytes = exportService.exportIncomesToJson(user);
        log.info("Incomes JSON export generated for userId={}, byteCount={}", userId, bytes != null ? bytes.length : 0);
        return exportResponse("incomes.json", MediaType.APPLICATION_JSON, bytes);
    }

    @Operation(summary = "Export incomes to PDF report",
        description = "Generates a printable PDF income report with calculated totals.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "PDF report generated"),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-export-pdf", maxRequests = 10, windowSeconds = 60,
            message = "Too many income PDF export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/pdf")
    public ResponseEntity<byte[]> exportPdf(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId,
            @Parameter(description = "Preferred ISO currency code (e.g. INR, USD, EUR)")
            @RequestParam(value = "currency", required = false) String currencyParam,
            @RequestHeader(value = "X-Currency", required = false) String currencyHeader) {
        User user = requireUser(userId);
        String preferredCurrency = resolvePreferredCurrency(currencyParam, currencyHeader);
        log.info("Exporting incomes to PDF for userId={}, currency={}",
                userId, sanitizeForLog(preferredCurrency, MAX_LOG_CURRENCY_LENGTH));
        byte[] bytes = exportService.exportIncomesToPdf(user, preferredCurrency);
        log.info("Incomes PDF export generated for userId={}, byteCount={}", userId, bytes != null ? bytes.length : 0);
        return exportResponse("incomes.pdf", MediaType.APPLICATION_PDF, bytes);
    }

    @Operation(summary = "Export incomes to Excel (.xlsx)",
        description = "Generates a styled Microsoft Excel workbook containing user incomes.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Excel workbook generated"),
        @ApiResponse(responseCode = "400", description = "User not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot export another user's incomes",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many export requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-export-excel", maxRequests = 10, windowSeconds = 60,
            message = "Too many income Excel export requests. Please try again in %d seconds.")
    @GetMapping({"/user/{userId}/export/excel", "/user/{userId}/export/xlsx"})
    public ResponseEntity<byte[]> exportExcel(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId,
            @Parameter(description = "Preferred ISO currency code (e.g. INR, USD, EUR)")
            @RequestParam(value = "currency", required = false) String currencyParam,
            @RequestHeader(value = "X-Currency", required = false) String currencyHeader) {
        User user = requireUser(userId);
        String preferredCurrency = resolvePreferredCurrency(currencyParam, currencyHeader);
        log.info("Exporting incomes to Excel for userId={}, currency={}",
                userId, sanitizeForLog(preferredCurrency, MAX_LOG_CURRENCY_LENGTH));
        byte[] bytes = exportService.exportIncomesToExcel(user, preferredCurrency);
        log.info("Incomes Excel export generated for userId={}, byteCount={}",
                userId, bytes != null ? bytes.length : 0);
        return exportResponse("incomes.xlsx", EXCEL_MEDIA_TYPE, bytes);
    }

    @Operation(summary = "Import incomes from CSV file",
        description = "Uploads a CSV file with dynamic header resolution (required: date, source, amount).")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Import summary returned"),
        @ApiResponse(responseCode = "400", description = "Invalid CSV upload or missing required headers",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot import into another user's account",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "413", description = "Uploaded file exceeds maximum allowed size",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many import requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-import-csv", maxRequests = 10, windowSeconds = 60,
            message = "Too many income CSV import requests. Please try again in %d seconds.")
    @PostMapping(value = "/user/{userId}/import/csv", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importCsv(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Importing incomes from CSV for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = incomeImportService.importIncomesFromCsv(file, user);
        log.info("CSV income import completed for userId={}", userId);
        return noStoreOk(result);
    }

    @Operation(summary = "Import incomes from JSON file",
        description = "Uploads a JSON array of income objects.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Import summary returned"),
        @ApiResponse(responseCode = "400", description = "Malformed JSON upload",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot import into another user's account",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "413", description = "Uploaded file exceeds maximum allowed size",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many import requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-import-json", maxRequests = 10, windowSeconds = 60,
            message = "Too many income JSON import requests. Please try again in %d seconds.")
    @PostMapping(value = "/user/{userId}/import/json", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importJson(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Importing incomes from JSON for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = incomeImportService.importIncomesFromJson(file, user);
        log.info("JSON income import completed for userId={}", userId);
        return noStoreOk(result);
    }

    @Operation(summary = "Import incomes from Excel file (.xlsx / .xls)",
        description = "Uploads a Microsoft Excel workbook containing income entries with dynamic header detection.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Import summary returned"),
        @ApiResponse(responseCode = "400", description = "Invalid Excel workbook or missing required headers",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden — caller cannot import into another user's account",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "413", description = "Uploaded file exceeds maximum allowed size",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many import requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "income-import-excel", maxRequests = 10, windowSeconds = 60,
            message = "Too many income Excel import requests. Please try again in %d seconds.")
    @PostMapping(value = {"/user/{userId}/import/excel", "/user/{userId}/import/xlsx"},
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importExcel(
            @Parameter(description = "User ID", required = true) @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Importing incomes from Excel for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = incomeImportService.importIncomesFromExcel(file, user);
        log.info("Excel income import completed for userId={}", userId);
        return noStoreOk(result);
    }

    private User requireUser(Long userId) {
        userSecurity.validateUserAccess(userId);
        return userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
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

    private static ResponseEntity<byte[]> exportResponse(String filename, MediaType mediaType, byte[] bytes) {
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

    private static ResponseEntity<Map<String, Object>> noStoreOk(Map<String, Object> body) {
        return HttpResponseSupport.noStoreMapOk(body);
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
