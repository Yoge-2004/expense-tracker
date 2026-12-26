package com.example.expensetracker.infrastructure.resilience.sync;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimiterService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * REST controller for manual local file/database sync and Hugging Face snapshot backup operations.
 *
 * <p>Verifies {@code X-Sync-Token} via constant-time SHA-256 digest equality (or admin/super-admin
 * session roles), blocks opt-in loopback bypass whenever proxy/CDN headers are present, enforces
 * isolated rate-limit buckets with {@code Retry-After}, propagates post-download import failures,
 * and emits {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Slf4j
@RestController
@RequestMapping("/api/sync")
@Tag(name = "Sync", description = "Database-to-file snapshot synchronization and Hugging Face backup endpoints.")
public class SyncController {

    private static final String RETRY_AFTER_SECONDS = "60";
    private static final List<String> PROXY_HEADERS = List.of(
            "X-Forwarded-For", "X-Real-IP", "Forwarded",
            "CF-Connecting-IP", "True-Client-IP", "X-Forwarded-Host", "Via"
    );

    private final FileDbSyncService syncService;
    private final RateLimiterService rateLimiterService;
    private final ClientIpResolver clientIpResolver;

    public SyncController(FileDbSyncService syncService, RateLimiterService rateLimiterService) {
        this(syncService, rateLimiterService, null);
    }

    @Autowired
    public SyncController(
            FileDbSyncService syncService,
            RateLimiterService rateLimiterService,
            @Autowired(required = false) ClientIpResolver clientIpResolver) {
        this.syncService = syncService;
        this.rateLimiterService = rateLimiterService;
        this.clientIpResolver = clientIpResolver;
    }

    @Value("${app.sync.secret-key:}")
    private String syncSecretKey;

    @Value("${app.sync.loopback-bypass-enabled:false}")
    private boolean loopbackBypassEnabled;

    private String clientIp(HttpServletRequest request) {
        if (request == null) {
            return "unknown";
        }
        return clientIpResolver != null ? clientIpResolver.resolve(request) : request.getRemoteAddr();
    }

    private boolean isUnproxiedLoopbackRequest(HttpServletRequest request) {
        if (request == null || !loopbackBypassEnabled) {
            return false;
        }
        for (String header : PROXY_HEADERS) {
            if (request.getHeader(header) != null) {
                return false;
            }
        }
        String addr = request.getRemoteAddr();
        return "127.0.0.1".equals(addr) || "0:0:0:0:0:0:0:1".equals(addr) || "::1".equals(addr);
    }

    private boolean isAdministratorSession() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(a -> "ROLE_ADMIN".equals(a) || "ROLE_SUPER_ADMIN".equals(a));
    }

    private boolean isSuperAdminSession() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return false;
        }
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_SUPER_ADMIN"::equals);
    }

    private boolean hasValidSyncToken(String syncToken) {
        if (syncSecretKey == null || syncSecretKey.isBlank()) {
            return false;
        }
        if (syncToken == null || syncToken.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(sha256(syncToken.trim()), sha256(syncSecretKey.trim()));
    }

    private static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", e);
        }
    }

    private ResponseEntity<Map<String, Object>> validateLocalSyncAccess(String syncToken, HttpServletRequest request) {
        String clientIp = clientIp(request);

        if (isUnproxiedLoopbackRequest(request) || hasValidSyncToken(syncToken) || isSuperAdminSession()) {
            if (!rateLimiterService.tryAcquire("sync:" + clientIp, 15, Duration.ofMinutes(1))) {
                log.warn("Rate limit exceeded for sync operations from IP={}", clientIp);
                return tooManyRequests("Too many sync requests. Please try again later.");
            }
            return null;
        }

        if (!rateLimiterService.tryAcquire("sync-fail:" + clientIp, 20, Duration.ofMinutes(1))) {
            return tooManyRequests("Too many sync requests. Please try again later.");
        }
        log.warn("Unauthorized sync attempt from IP={}", clientIp);
        return noStoreResponse(HttpStatus.UNAUTHORIZED, Map.of(
                "status", "error",
                "message", "Unauthorized: valid X-Sync-Token required for sync operations."));
    }

    private ResponseEntity<Map<String, Object>> validateHfSyncAccess(String syncToken, HttpServletRequest request) {
        String clientIp = clientIp(request);

        if (hasValidSyncToken(syncToken) || isSuperAdminSession()) {
            if (!rateLimiterService.tryAcquire("sync-hf:" + clientIp, 5, Duration.ofMinutes(1))) {
                log.warn("Rate limit exceeded for Hugging Face sync from IP={}", clientIp);
                return tooManyRequests("Too many Hugging Face sync requests. Please try again later.");
            }
            return null;
        }

        if (!rateLimiterService.tryAcquire("sync-fail:" + clientIp, 20, Duration.ofMinutes(1))) {
            return tooManyRequests("Too many Hugging Face sync requests. Please try again later.");
        }
        log.warn("Unauthorized HF sync attempt from IP={}", clientIp);
        return noStoreResponse(HttpStatus.UNAUTHORIZED, Map.of(
                "status", "error",
                "message", "Unauthorized: valid X-Sync-Token required for Hugging Face backup operations."));
    }

    @Operation(summary = "Trigger File to DB Sync")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "File-to-DB sync completed"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many sync requests",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "500", description = "Sync failed",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping(value = "/file-to-db", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> syncFileToDb(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateLocalSyncAccess(syncToken, request);
        if (accessError != null) {
            return accessError;
        }

        log.info("Authorized file-to-db sync requested");
        Map<String, Object> result = safeResult(syncService.syncFileToDb(), "File-to-DB sync returned no result.");
        String status = statusOf(result);
        log.info("File-to-db sync completed: status={}", status);
        if ("error".equals(status)) {
            return noStoreResponse(HttpStatus.INTERNAL_SERVER_ERROR, result);
        }
        return noStoreResponse(HttpStatus.OK, result);
    }

    @Operation(summary = "Trigger DB to File Backup Sync")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "DB-to-file backup completed"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many sync requests",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "500", description = "Backup failed",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping(value = "/db-to-file", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> syncDbToFile(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateLocalSyncAccess(syncToken, request);
        if (accessError != null) {
            return accessError;
        }

        log.info("Authorized db-to-file sync requested");
        Map<String, Object> result = safeResult(syncService.syncDbToFile(), "DB-to-file sync returned no result.");
        String status = statusOf(result);
        log.info("Db-to-file sync completed: status={}", status);
        if ("error".equals(status)) {
            return noStoreResponse(HttpStatus.INTERNAL_SERVER_ERROR, result);
        }
        return noStoreResponse(HttpStatus.OK, result);
    }

    @Operation(summary = "Push JSON backup to Hugging Face Spaces",
            description = "Exports the database snapshot and uploads it to the configured Hugging Face Space.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup pushed to Hugging Face"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many sync requests",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "500", description = "Upload failed",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping(value = "/push-to-hf", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> pushToHuggingFace(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateHfSyncAccess(syncToken, request);
        if (accessError != null) {
            return accessError;
        }

        log.info("Authorized Push JSON backup to Hugging Face Spaces requested");
        Map<String, Object> result = safeResult(
                syncService.pushJsonBackupToHuggingFace(), "Hugging Face backup push returned no result.");
        String status = statusOf(result);
        log.info("Push to Hugging Face completed: status={}", status);
        if ("error".equals(status)) {
            return noStoreResponse(HttpStatus.INTERNAL_SERVER_ERROR, result);
        }
        return noStoreResponse(HttpStatus.OK, result);
    }

    @Operation(summary = "Hugging Face snapshot status",
            description = "Returns snapshot configuration status, last attempt timestamps, and last error state.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Hugging Face snapshot status returned"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many status requests",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @GetMapping(value = "/hf-status", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> huggingFaceStatus(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        String clientIp = clientIp(request);
        if (!hasValidSyncToken(syncToken) && !isAdministratorSession()) {
            if (!rateLimiterService.tryAcquire("sync-fail:" + clientIp, 20, Duration.ofMinutes(1))) {
                return tooManyRequests("Too many status requests. Please try again later.");
            }
            log.warn("Unauthorized HF status attempt from IP={}", clientIp);
            return noStoreResponse(HttpStatus.UNAUTHORIZED, Map.of(
                    "status", "error",
                    "message", "Unauthorized: valid X-Sync-Token or an administrator session is required."));
        }
        if (!rateLimiterService.tryAcquire("sync-status:" + clientIp, 30, Duration.ofMinutes(1))) {
            return tooManyRequests("Too many status requests. Please try again later.");
        }
        Map<String, Object> status = syncService.getHuggingFaceStatus();
        return noStoreResponse(HttpStatus.OK, status != null ? status : Map.of());
    }

    @Operation(summary = "Pull JSON backup from Hugging Face Spaces",
            description = "Downloads the snapshot from Hugging Face and imports missing records into the database.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup pulled and imported"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many sync requests",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "500", description = "Download or import failed",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping(value = "/pull-from-hf", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> pullFromHuggingFace(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateHfSyncAccess(syncToken, request);
        if (accessError != null) {
            return accessError;
        }

        log.info("Authorized Pull JSON backup from Hugging Face Spaces requested");
        Map<String, Object> downloadResult = safeResult(
                syncService.downloadJsonBackupFromHuggingFace(), "Hugging Face backup pull returned no result.");
        String status = statusOf(downloadResult);
        if ("success".equals(status) || "managed".equals(status)) {
            log.info("Pull successful (status={}); triggering file-to-db sync to import new records", status);
            Map<String, Object> importResult = syncService.syncFileToDb();
            if (importResult != null && "error".equals(statusOf(importResult))) {
                log.warn("Post-pull file-to-db import reported error");
                return noStoreResponse(HttpStatus.INTERNAL_SERVER_ERROR, importResult);
            }
            return noStoreResponse(HttpStatus.OK, downloadResult);
        }
        log.warn("Pull from Hugging Face did not report success: status={}", status);
        return noStoreResponse(HttpStatus.INTERNAL_SERVER_ERROR, downloadResult);
    }

    private static Map<String, Object> safeResult(Map<String, Object> result, String fallbackMessage) {
        return result != null ? result : Map.of("status", "error", "message", fallbackMessage);
    }

    private static String statusOf(Map<String, Object> result) {
        Object status = result.get("status");
        return status instanceof String s ? s : null;
    }

    private static ResponseEntity<Map<String, Object>> tooManyRequests(String message) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, RETRY_AFTER_SECONDS)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(Map.of("status", "error", "message", message));
    }

    private static ResponseEntity<Map<String, Object>> noStoreResponse(
            HttpStatus status, Map<String, Object> body) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .body(body);
    }
}
