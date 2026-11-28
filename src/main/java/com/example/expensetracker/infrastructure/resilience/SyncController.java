package com.example.expensetracker.infrastructure.resilience;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.Map;

import com.example.expensetracker.infrastructure.security.RateLimiterService;



/**
 * REST controller providing endpoints to manually trigger two-way synchronisation
 * between the H2 database and the local JSON file snapshot (expenses_sync.json).
 *
 * <p>Access control: Hugging Face endpoints and all remote callers strictly
 * require a valid X-Sync-Token header. For local cron/scripts an unauthenticated
 * loopback bypass exists but is <b>disabled by default</b> and, when explicitly
 * enabled via {@code app.sync.loopback-bypass-enabled}, only applies to direct
 * loopback connections with no proxy headers present.</p>
 *
 * <p>SECURITY: earlier revisions trusted {@code request.getRemoteAddr()} ==
 * loopback unconditionally. Behind a reverse proxy (e.g. the production nginx
 * fronting this service) every request arrives from 127.0.0.1, which silently
 * disabled authentication for the entire sync surface. The bypass is therefore
 * now opt-in AND refused whenever forwarding headers indicate a proxy hop.</p>
 *
 * @author Yogeshwaran
 * @version 1.0
 */
@Slf4j
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/sync")
@Tag(name = "Sync", description = "Endpoints for synchronising data between the database, "
        + "local file snapshots, and Hugging Face Spaces.")
public class SyncController {

    private final FileDbSyncService syncService;
    private final RateLimiterService rateLimiterService;

    /**
     * Rate-limit keys must reflect the real caller. Behind nginx the socket address is always the proxy, which put
     * every client into one shared bucket; the resolver applies the trusted-proxy rules instead.
     */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.example.expensetracker.infrastructure.security.ClientIpResolver clientIpResolver;

    private String clientIp(HttpServletRequest request) {
        if (request == null) {
            return "unknown";
        }
        return clientIpResolver != null ? clientIpResolver.resolve(request) : request.getRemoteAddr();
    }

    @Value("${app.sync.secret-key:}")
    private String syncSecretKey;

    /** Opt-in loopback bypass for local cron/scripts. Never enable behind a proxy. */
    @Value("${app.sync.loopback-bypass-enabled:false}")
    private boolean loopbackBypassEnabled;


    private boolean isUnproxiedLoopbackRequest(HttpServletRequest request) {
        if (request == null || !loopbackBypassEnabled) return false;
        // Forwarding headers mean a proxy hop (nginx, load balancer, tunnel):
        // the socket address is the proxy's, not the caller's, so the loopback
        // shortcut must not apply.
        if (request.getHeader("X-Forwarded-For") != null
                || request.getHeader("X-Real-IP") != null
                || request.getHeader("Forwarded") != null) {
            return false;
        }
        String addr = request.getRemoteAddr();
        return "127.0.0.1".equals(addr) || "0:0:0:0:0:0:0:1".equals(addr) || "::1".equals(addr);
    }

    /** True when the request carries a signed-in ADMIN or SUPER_ADMIN session (read-only status). */
    private boolean isAdministratorSession() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return false;
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(a -> "ROLE_ADMIN".equals(a) || "ROLE_SUPER_ADMIN".equals(a));
    }

    /** True when the request carries a signed-in SUPER_ADMIN session (mutating sync / HF push / pull). */
    private boolean isSuperAdminSession() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return false;
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch("ROLE_SUPER_ADMIN"::equals);
    }

    private boolean hasValidSyncToken(String syncToken) {
        if (syncSecretKey == null || syncSecretKey.isBlank()) return false;
        if (syncToken == null || syncToken.isBlank()) return false;
        return MessageDigest.isEqual(
                syncToken.trim().getBytes(java.nio.charset.StandardCharsets.UTF_8),
                syncSecretKey.trim().getBytes(java.nio.charset.StandardCharsets.UTF_8)
        );
    }

    private ResponseEntity<Map<String, Object>> validateLocalSyncAccess(String syncToken, HttpServletRequest request) {
        String clientIp = clientIp(request);

        if (isUnproxiedLoopbackRequest(request) || hasValidSyncToken(syncToken) || isSuperAdminSession()) {
            if (!rateLimiterService.tryAcquire("sync:" + clientIp, 15, Duration.ofMinutes(1))) {
                log.warn("Rate limit exceeded for sync operations from IP={}", clientIp);
                return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                        .body(Map.of("status", "error", "message", "Too many sync requests. Please try again later."));
            }
            return null;
        }

        // Unauthorised callers use their own bucket so they can never use up the one the real cron needs.
        if (!rateLimiterService.tryAcquire("sync-fail:" + clientIp, 20, Duration.ofMinutes(1))) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("status", "error", "message", "Too many sync requests. Please try again later."));
        }
        log.warn("Unauthorized sync attempt from IP={}", clientIp);
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("status", "error",
                        "message", "Unauthorized: valid X-Sync-Token required for sync operations."));
    }

    private ResponseEntity<Map<String, Object>> validateHfSyncAccess(String syncToken, HttpServletRequest request) {
        String clientIp = clientIp(request);

        if (hasValidSyncToken(syncToken) || isSuperAdminSession()) {
            if (!rateLimiterService.tryAcquire("sync-hf:" + clientIp, 5, Duration.ofMinutes(1))) {
                log.warn("Rate limit exceeded for Hugging Face sync from IP={}", clientIp);
                return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                        .body(Map.of("status", "error",
                                "message", "Too many Hugging Face sync requests. Please try again later."));
            }
            return null;
        }

        if (!rateLimiterService.tryAcquire("sync-fail:" + clientIp, 20, Duration.ofMinutes(1))) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("status", "error",
                            "message", "Too many Hugging Face sync requests. Please try again later."));
        }
        log.warn("Unauthorized HF sync attempt");
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("status", "error",
                        "message", "Unauthorized: valid X-Sync-Token required for Hugging Face backup operations."));
    }

    @Operation(summary = "Trigger File to DB Sync")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "File-to-DB sync completed"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials"),
        @ApiResponse(responseCode = "429", description = "Too many sync requests"),
        @ApiResponse(responseCode = "500", description = "Sync failed")
    })
    @SecurityRequirements
    @PostMapping("/file-to-db")
    public ResponseEntity<Map<String, Object>> syncFileToDb(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateLocalSyncAccess(syncToken, request);
        if (accessError != null) return accessError;

        log.info("Authorized file-to-db sync requested");
        Map<String, Object> result = syncService.syncFileToDb();
        log.info("File-to-db sync completed with result: status={}", result.get("status"));
        if ("error".equals(result.get("status"))) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(result);
        }
        return ResponseEntity.ok(result);
    }

    @Operation(summary = "Trigger DB to File Backup Sync")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "DB-to-file backup completed"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials"),
        @ApiResponse(responseCode = "429", description = "Too many sync requests"),
        @ApiResponse(responseCode = "500", description = "Backup failed")
    })
    @SecurityRequirements
    @PostMapping("/db-to-file")
    public ResponseEntity<Map<String, Object>> syncDbToFile(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateLocalSyncAccess(syncToken, request);
        if (accessError != null) return accessError;

        log.info("Authorized db-to-file sync requested");
        Map<String, Object> result = syncService.syncDbToFile();
        log.info("Db-to-file sync completed with result: status={}", result.get("status"));
        if ("error".equals(result.get("status"))) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(result);
        }
        return ResponseEntity.ok(result);
    }

    @Operation(summary = "Push JSON backup to Hugging Face Spaces",
               description = "Exports current database to expenses_sync.json "
                       + "and uploads it to the HF Space repo.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup pushed to Hugging Face"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials"),
        @ApiResponse(responseCode = "429", description = "Too many sync requests"),
        @ApiResponse(responseCode = "500", description = "Upload failed")
    })
    @SecurityRequirements
    @PostMapping("/push-to-hf")
    public ResponseEntity<Map<String, Object>> pushToHuggingFace(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateHfSyncAccess(syncToken, request);
        if (accessError != null) return accessError;

        log.info("Authorized Push JSON backup to Hugging Face Spaces requested");
        // Both facade methods run the same full export-and-upload, so calling syncDbToFile() first only made
        // every request export and encrypt the whole database twice.
        Map<String, Object> result = syncService.pushJsonBackupToHuggingFace();
        log.info("Push to Hugging Face completed: status={}", result.get("status"));
        if ("error".equals(result.get("status"))) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(result);
        }
        return ResponseEntity.ok(result);
    }

    @Operation(summary = "Hugging Face snapshot status",
               description = "Shows whether the encrypted database snapshot is configured (without revealing "
                       + "any secret), when the last attempt and last success happened, and the last error.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Hugging Face snapshot status returned"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials"),
        @ApiResponse(responseCode = "429", description = "Too many status requests")
    })
    @SecurityRequirements
    @GetMapping("/hf-status")
    public ResponseEntity<Map<String, Object>> huggingFaceStatus(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        String clientIp = clientIp(request);
        if (!hasValidSyncToken(syncToken) && !isAdministratorSession()) {
            if (!rateLimiterService.tryAcquire("sync-fail:" + clientIp, 20, Duration.ofMinutes(1))) {
                return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                        .body(Map.of("status", "error", "message", "Too many status requests. Please try again later."));
            }
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("status", "error",
                            "message", "Unauthorized: valid X-Sync-Token or an administrator session is required."));
        }
        if (!rateLimiterService.tryAcquire("sync-status:" + clientIp, 30, Duration.ofMinutes(1))) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .body(Map.of("status", "error", "message", "Too many status requests. Please try again later."));
        }
        return ResponseEntity.ok(syncService.getHuggingFaceStatus());
    }

    @Operation(summary = "Pull JSON backup from Hugging Face Spaces",
               description = "Downloads expenses_sync.json from HF Space "
                       + "and imports any missing records into database.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup pulled and imported"),
        @ApiResponse(responseCode = "401", description = "Missing or invalid sync credentials"),
        @ApiResponse(responseCode = "429", description = "Too many sync requests"),
        @ApiResponse(responseCode = "500", description = "Download or import failed")
    })
    @SecurityRequirements
    @PostMapping("/pull-from-hf")
    public ResponseEntity<Map<String, Object>> pullFromHuggingFace(
            @RequestHeader(value = "X-Sync-Token", required = false) String syncToken,
            HttpServletRequest request) {
        ResponseEntity<Map<String, Object>> accessError = validateHfSyncAccess(syncToken, request);
        if (accessError != null) return accessError;

        log.info("Authorized Pull JSON backup from Hugging Face Spaces requested");
        Map<String, Object> downloadResult = syncService.downloadJsonBackupFromHuggingFace();
        String status = (String) downloadResult.get("status");
        if ("success".equals(status) || "managed".equals(status)) {
            log.info("Pull successful (status={}); triggering file-to-db sync to import new records", status);
            syncService.syncFileToDb();
            return ResponseEntity.ok(downloadResult);
        } else {
            log.warn("Pull from Hugging Face did not report success: {}", downloadResult);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(downloadResult);
        }
    }
}
