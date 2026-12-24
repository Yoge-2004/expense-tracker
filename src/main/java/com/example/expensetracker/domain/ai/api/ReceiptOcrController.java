package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.ai.dto.ReceiptTextRequest;
import com.example.expensetracker.domain.ai.service.ReceiptOcrService;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * REST controller for receipt OCR scanning and receipt text parsing.
 *
 * <p>Applies endpoint rate limits, enforces a 10 MB receipt file cap and allowed media types at
 * the controller boundary, logs sanitized non-PII upload metadata, and returns
 * {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Slf4j
@RestController
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@Tag(name = "Receipt OCR", description = "Receipt image OCR scanning and plain-text transaction parsing.")
public class ReceiptOcrController {

    static final long MAX_RECEIPT_FILE_BYTES = 10L * 1024L * 1024L;
    static final int MAX_RECEIPT_TEXT_LENGTH = 20_000;

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff", ".txt"
    );

    private static final Set<String> ALLOWED_IMAGE_MIME_TYPES = Set.of(
            "image/png", "image/jpeg", "image/jpg", "image/webp", "image/bmp", "image/tiff"
    );

    private final ReceiptOcrService receiptOcrService;

    @Operation(summary = "Scan a receipt image or text file and extract transaction fields")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Receipt metadata extracted"),
        @ApiResponse(responseCode = "400", description = "Empty, oversized, or unsupported receipt upload",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "413", description = "Multipart payload exceeds server limit",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "receipt-ocr-scan", maxRequests = 15, windowSeconds = 60)
    @PostMapping(
            value = {"/api/expenses/ocr", "/api/receipts/ocr"},
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> scanReceipt(
            @RequestParam("file") MultipartFile file) {
        validateReceiptUpload(file);
        log.info("Received receipt OCR scan request: contentType={}, ext={}, size={}",
                sanitizeContentType(file.getContentType()),
                extractSafeExtension(file.getOriginalFilename()),
                file.getSize());
        Map<String, Object> result = receiptOcrService.processReceipt(file);
        return noStoreOk(result);
    }

    @Operation(summary = "Parse plain receipt text into structured transaction fields")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Receipt text parsed"),
        @ApiResponse(responseCode = "400", description = "Missing, blank, or oversized receipt text",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "receipt-ocr-parse-text", maxRequests = 60, windowSeconds = 60)
    @PostMapping(
            value = {"/api/expenses/ocr/parse-text", "/api/receipts/parse-text"},
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> parseText(
            @Valid @RequestBody(required = false) ReceiptTextRequest body) {
        if (body == null || body.text() == null || body.text().isBlank()) {
            throw new IllegalArgumentException("Receipt text must not be blank");
        }
        String text = body.text();
        if (text.length() > MAX_RECEIPT_TEXT_LENGTH) {
            throw new IllegalArgumentException("Receipt text exceeds maximum length of " + MAX_RECEIPT_TEXT_LENGTH);
        }
        log.debug("Received receipt text parse request: textLength={}", text.length());
        Map<String, Object> result = receiptOcrService.parseReceiptText(text);
        return noStoreOk(result);
    }

    private static void validateReceiptUpload(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Receipt file must not be empty");
        }
        if (file.getSize() > MAX_RECEIPT_FILE_BYTES) {
            throw new IllegalArgumentException("Receipt file exceeds 10 MB limit");
        }
        String normalizedType = normalizeContentType(file.getContentType());
        String ext = extractSafeExtension(file.getOriginalFilename());

        boolean allowedMime = ALLOWED_IMAGE_MIME_TYPES.contains(normalizedType)
                || "text/plain".equals(normalizedType);
        boolean genericMime = normalizedType.isEmpty()
                || "application/octet-stream".equals(normalizedType);
        boolean allowedExt = ALLOWED_EXTENSIONS.contains(ext);

        if (!allowedMime && !(genericMime && allowedExt)) {
            throw new IllegalArgumentException("Unsupported receipt file type");
        }
    }

    private static String normalizeContentType(String rawContentType) {
        if (rawContentType == null) {
            return "";
        }
        String base = rawContentType.trim().toLowerCase(Locale.ROOT);
        int semicolon = base.indexOf(';');
        if (semicolon >= 0) {
            base = base.substring(0, semicolon).trim();
        }
        return base;
    }

    private static String sanitizeContentType(String rawContentType) {
        String normalized = normalizeContentType(rawContentType);
        if (normalized.isEmpty()) {
            return "unknown";
        }
        String cleaned = normalized.replaceAll("[^a-z0-9/+._-]", "");
        return cleaned.isEmpty() ? "unknown" : cleaned.substring(0, Math.min(cleaned.length(), 64));
    }

    private static String extractSafeExtension(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return "none";
        }
        int dot = originalFilename.lastIndexOf('.');
        if (dot < 0 || dot == originalFilename.length() - 1) {
            return "none";
        }
        String ext = originalFilename.substring(dot).toLowerCase(Locale.ROOT);
        return ext.matches("^\\.[a-z0-9]{1,8}$") ? ext : "invalid";
    }

    private static ResponseEntity<Map<String, Object>> noStoreOk(Map<String, Object> body) {
        return HttpResponseSupport.noStoreMapOk(body);
    }
}
