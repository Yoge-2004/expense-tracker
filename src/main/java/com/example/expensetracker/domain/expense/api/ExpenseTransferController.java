package com.example.expensetracker.domain.expense.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.expense.service.core.BankStatementReconciler;
import com.example.expensetracker.domain.expense.service.transfer.ExpenseExportService;
import com.example.expensetracker.domain.expense.service.transfer.ExpenseImportService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Map;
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

/**
 * Controller dedicated exclusively to expense data file exchange (bulk export, import, and reconciliation).
 */
@Tag(
    name        = "Expense Data Transfer",
    description = "Export and import expense datasets in CSV, JSON, PDF, and Excel formats, as well as bank statement reconciliation."
)
@Slf4j
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/expenses")
public class ExpenseTransferController implements ExpenseTransferApi {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String NOSNIFF_HEADER = "X-Content-Type-Options";
    private static final String NOSNIFF_VALUE = "nosniff";
    private static final MediaType CSV_MEDIA_TYPE = MediaType.parseMediaType("text/csv; charset=UTF-8");
    private static final MediaType EXCEL_MEDIA_TYPE = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private static final int MAX_LOG_CURRENCY_LENGTH = 16;
    private static final int MAX_LOG_FILENAME_LENGTH = 128;
    private static final int MAX_LOG_MESSAGE_LENGTH = 160;

    private final ExpenseExportService exportService;
    private final ExpenseImportService expenseImportService;
    private final BankStatementReconciler bankStatementReconciler;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;

    @Override
    @Operation(summary = "Export expenses to CSV")
    @ApiResponse(responseCode = "200", description = "CSV file generated")
    @RateLimited(key = "expense-export-csv", maxRequests = 20, message = "Too many CSV export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/csv")
    public ResponseEntity<byte[]> exportCsv(@PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Exporting expenses to CSV for userId={}", userId);
        byte[] bytes = exportService.exportExpensesToCsv(user);
        log.info("Expenses CSV export generated for userId={}, byteCount={}", userId, bytes != null ? bytes.length : 0);
        return exportResponse("expenses.csv", CSV_MEDIA_TYPE, bytes);
    }

    @Override
    @Operation(summary = "Export expenses to JSON")
    @ApiResponse(responseCode = "200", description = "JSON file generated")
    @RateLimited(key = "expense-export-json", maxRequests = 20, message = "Too many JSON export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/json")
    public ResponseEntity<byte[]> exportJson(@PathVariable Long userId) {
        User user = requireUser(userId);
        log.info("Exporting expenses to JSON for userId={}", userId);
        byte[] bytes = exportService.exportExpensesToJson(user);
        log.info("Expenses JSON export generated for userId={}, byteCount={}",
                userId, bytes != null ? bytes.length : 0);
        return exportResponse("expenses.json", MediaType.APPLICATION_JSON, bytes);
    }

    @Override
    @Operation(summary = "Export expenses to PDF")
    @ApiResponse(responseCode = "200", description = "PDF report generated")
    @RateLimited(key = "expense-export-pdf", message = "Too many PDF export requests. Please try again in %d seconds.")
    @GetMapping("/user/{userId}/export/pdf")
    public ResponseEntity<byte[]> exportPdf(
            @PathVariable Long userId,
            @RequestParam(value = "currency", required = false) String currencyParam,
            @RequestHeader(value = "X-Currency", required = false) String currencyHeader) {
        User user = requireUser(userId);
        String preferredCurrency = resolvePreferredCurrency(currencyParam, currencyHeader);
        log.info("Exporting expenses to PDF for userId={}, currency={}",
                userId, sanitizeForLog(preferredCurrency, MAX_LOG_CURRENCY_LENGTH));
        byte[] bytes = exportService.exportExpensesToPdf(user, preferredCurrency);
        log.info("Expenses PDF export generated for userId={}, byteCount={}", userId, bytes != null ? bytes.length : 0);
        return exportResponse("expenses.pdf", MediaType.APPLICATION_PDF, bytes);
    }

    @Override
    @Operation(summary = "Export expenses to Excel")
    @ApiResponse(responseCode = "200", description = "Excel workbook generated")
    @RateLimited(key = "expense-export-excel", message = "Too many Excel export requests. Please try again in %d seconds.")
    @GetMapping({"/user/{userId}/export/excel", "/user/{userId}/export/xlsx"})
    public ResponseEntity<byte[]> exportExcel(
            @PathVariable Long userId,
            @RequestParam(value = "currency", required = false) String currencyParam,
            @RequestHeader(value = "X-Currency", required = false) String currencyHeader) {
        User user = requireUser(userId);
        String preferredCurrency = resolvePreferredCurrency(currencyParam, currencyHeader);
        log.info("Exporting expenses to Excel for userId={}, currency={}",
                userId, sanitizeForLog(preferredCurrency, MAX_LOG_CURRENCY_LENGTH));
        byte[] bytes = exportService.exportExpensesToExcel(user, preferredCurrency);
        log.info("Expenses Excel export generated for userId={}, byteCount={}",
                userId, bytes != null ? bytes.length : 0);
        return exportResponse("expenses.xlsx", EXCEL_MEDIA_TYPE, bytes);
    }

    @Override
    @Operation(summary = "Import expenses from CSV")
    @ApiResponse(responseCode = "200", description = "CSV import summary returned")
    @RateLimited(key = "expense-import-csv", message = "Too many CSV import requests. Please try again in %d seconds.")
    @PostMapping(value = "/user/{userId}/import/csv", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importCsv(
            @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Importing expenses from CSV for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = expenseImportService.importExpensesFromCsv(file, user);
        log.info("CSV expense import completed for userId={}", userId);
        return noStoreOk(result);
    }

    @Override
    @Operation(summary = "Import expenses from JSON")
    @ApiResponse(responseCode = "200", description = "JSON import summary returned")
    @RateLimited(key = "expense-import-json", message = "Too many JSON import requests. Please try again in %d seconds.")
    @PostMapping(value = "/user/{userId}/import/json", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importJson(
            @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Importing expenses from JSON for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = expenseImportService.importExpensesFromJson(file, user);
        log.info("JSON expense import completed for userId={}", userId);
        return noStoreOk(result);
    }

    @Override
    @Operation(summary = "Import expenses from Excel")
    @ApiResponse(responseCode = "200", description = "Excel import summary returned")
    @RateLimited(key = "expense-import-excel", message = "Too many Excel import requests. Please try again in %d seconds.")
    @PostMapping(value = {"/user/{userId}/import/excel", "/user/{userId}/import/xlsx"},
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> importExcel(
            @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Importing expenses from Excel for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = expenseImportService.importExpensesFromExcel(file, user);
        log.info("Excel expense import completed for userId={}", userId);
        return noStoreOk(result);
    }

    @Override
    @Operation(summary = "Reconcile bank statement")
    @ApiResponse(responseCode = "200", description = "Bank statement reconciliation summary returned")
    @RateLimited(key = "expense-import-statement", message = "Too many bank statement reconciliation requests. Please try again in %d seconds.")
    @PostMapping(value = "/user/{userId}/import/statement", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Map<String, Object>> reconcileBankStatement(
            @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        User user = requireUser(userId);
        log.info("Reconciling bank statement for userId={}, filename={}, size={}",
                userId, sanitizeForLog(file.getOriginalFilename(), MAX_LOG_FILENAME_LENGTH), file.getSize());
        Map<String, Object> result = bankStatementReconciler.reconcileBankStatement(file, user);
        Object rawMessage = result != null ? result.get("message") : null;
        log.info("Bank statement reconciliation completed for userId={}: {}",
                userId, sanitizeForLog(rawMessage != null ? rawMessage.toString() : null, MAX_LOG_MESSAGE_LENGTH));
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
