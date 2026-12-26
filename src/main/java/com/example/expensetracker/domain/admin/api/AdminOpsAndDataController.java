package com.example.expensetracker.domain.admin.api;

import com.example.expensetracker.domain.admin.api.AdminControllerSupport.AdminRequestContext;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastResultDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminDatabaseTopologyDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminLogEntryDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminTelemetryDto;
import com.example.expensetracker.domain.admin.dto.user.AdminStepUpPinRequest;
import com.example.expensetracker.domain.admin.service.audit.AdminDataService;
import com.example.expensetracker.domain.admin.service.ops.AdminNotificationBroadcastService;
import com.example.expensetracker.domain.admin.service.ops.AdminResilienceService;
import com.example.expensetracker.domain.admin.service.ops.AdminSystemOpsService;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

/**
 * Controller exposing operational broadcasts, multi-cloud database resilience diagnostics,
 * live JVM telemetry/logs, and audited platform ledger and SQLite snapshot exports under
 * {@code /api/admin} (SRP, &lt;= 250 LOC).
 */
@Slf4j
@Tag(name = "Admin System Ops & Data", description = "Broadcasts, resilience diagnostics, runtime telemetry, and audited exports")
@RestController
@RequestMapping("/api/admin")
public class AdminOpsAndDataController {

    private final AdminNotificationBroadcastService broadcastService;
    private final AdminResilienceService resilienceService;
    private final AdminSystemOpsService systemOpsService;
    private final AdminDataService adminDataService;
    private final AdminControllerSupport support;

    /** Spring constructor wiring broadcast, resilience, system ops, data export, IP resolver, and optional UTC clock. */
    @Autowired
    public AdminOpsAndDataController(
            AdminNotificationBroadcastService broadcastService,
            AdminResilienceService resilienceService,
            AdminSystemOpsService systemOpsService,
            AdminDataService adminDataService,
            ClientIpResolver clientIpResolver,
            ObjectProvider<Clock> clockProvider) {
        this.broadcastService = broadcastService;
        this.resilienceService = resilienceService;
        this.systemOpsService = systemOpsService;
        this.adminDataService = adminDataService;
        this.support = new AdminControllerSupport(
                clientIpResolver,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC()
        );
    }

    /** Dispatches push notifications and inbox announcements to targeted users. */
    @Operation(summary = "Broadcast announcement", description = "Dispatches push notifications & inbox announcements to targeted users. Requires SUPER_ADMIN & PIN.")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Announcement broadcast summary returned"), @ApiResponse(responseCode = "400", description = "Invalid payload or step-up PIN"), @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")})
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-broadcast", maxRequests = 5, windowSeconds = 300, message = "Too many broadcast attempts. Please try again in %d seconds.")
    @PostMapping("/notifications/broadcast")
    public ResponseEntity<AdminBroadcastResultDto> broadcastAnnouncement(
            @Valid @RequestBody AdminBroadcastRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(broadcastService.broadcastAnnouncement(
                request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    /** Checks database failover status and Hugging Face snapshot health. */
    @Operation(summary = "Resilience diagnostics", description = "Check database status and Hugging Face snapshot health")
    @ApiResponse(responseCode = "200", description = "Resilience diagnostics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/resilience/status")
    public ResponseEntity<Map<String, Object>> getResilienceStatus() {
        return support.noStoreOk(resilienceService.getResilienceStatus());
    }

    /** Returns live multi-cloud database cluster topology and connection metrics. */
    @Operation(summary = "Multi-cloud database cluster topology state", description = "Returns real-time health and connection metrics across Server Engine, Neon PostgreSQL, and Hugging Face Spaces")
    @ApiResponse(responseCode = "200", description = "Topology metrics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/resilience/database-state")
    public ResponseEntity<AdminDatabaseTopologyDto> getDatabaseTopology() {
        return support.noStoreOk(resilienceService.getDatabaseTopology());
    }

    /** Uploads an encrypted database snapshot to Hugging Face Space after step-up PIN verification. */
    @Operation(summary = "Trigger on-demand Hugging Face backup", description = "Uploads encrypted database snapshot to Hugging Face. Requires SUPER_ADMIN & PIN.")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Backup operation status returned"), @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"), @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")})
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-hf-backup", maxRequests = 5, windowSeconds = 300, message = "Too many backup trigger attempts. Please try again in %d seconds.")
    @PostMapping("/resilience/hf-backup")
    public ResponseEntity<Map<String, Object>> triggerBackup(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        boolean ok = resilienceService.triggerSnapshotBackup(ctx.actor(), pinFrom(body), ctx.clientIp(), ctx.userAgent());
        log.info("Super admin userId={} triggered HF snapshot backup: success={}", ctx.actor().getId(), ok);
        return support.noStoreOk(Map.of(
                "success", ok,
                "message", ok ? "Encrypted database snapshot successfully pushed to Hugging Face Space."
                              : "Backup procedure failed. Please verify Space token and write permissions."
        ));
    }

    /** Retrieves recent in-memory and rolling application logs with optional level/query filters. */
    @Operation(summary = "Get live application logs", description = "Retrieves recent in-memory and rolling application logs with optional level/query filtering")
    @ApiResponse(responseCode = "200", description = "Log entries returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/system/logs")
    public ResponseEntity<List<AdminLogEntryDto>> getApplicationLogs(
            @RequestParam(defaultValue = "150") int lines,
            @RequestParam(defaultValue = "ALL") String level,
            @RequestParam(required = false) String query) {
        return support.noStoreOk(systemOpsService.getApplicationLogs(Math.clamp(lines, 1, 1000), level, query));
    }

    /** Returns live JVM memory, thread pool, and HikariCP connection pool telemetry. */
    @Operation(summary = "Get system runtime telemetry", description = "Live JVM memory, thread pool, and HikariCP connection status")
    @ApiResponse(responseCode = "200", description = "Telemetry snapshot returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/system/telemetry")
    public ResponseEntity<AdminTelemetryDto> getTelemetry() {
        return support.noStoreOk(systemOpsService.getTelemetry());
    }

    /** Clears and rebuilds platform in-memory caches. */
    @Operation(summary = "Purge runtime cache", description = "Clears and rebuilds platform in-memory caches")
    @ApiResponse(responseCode = "200", description = "Runtime cache purged")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @RateLimited(key = "admin-purge-cache", message = "Too many cache purge requests. Please try again in %d seconds.")
    @PostMapping("/system/cache/purge")
    public ResponseEntity<Map<String, String>> purgeCache(
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        systemOpsService.purgeCaches(ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of("message", "Metrics and query cache purged successfully."));
    }

    /** Returns a paginated list of all platform expenses across tenants. */
    @Operation(summary = "Get all platform expenses", description = "Paginated list of all expenses across all users. Requires SUPER_ADMIN.")
    @ApiResponse(responseCode = "200", description = "Paginated expenses returned")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping({"/expenses", "/data/expenses"})
    public ResponseEntity<Page<ExpenseDto>> getAllExpenses(
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        return support.noStoreOk(adminDataService.getAllExpenses(
                userId, support.clampedPage(page, size, 100, Sort.by("id").descending())));
    }

    /** Returns a paginated list of all platform incomes across tenants. */
    @Operation(summary = "Get all platform incomes", description = "Paginated list of all incomes across all users. Requires SUPER_ADMIN.")
    @ApiResponse(responseCode = "200", description = "Paginated incomes returned")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping({"/incomes", "/data/incomes"})
    public ResponseEntity<Page<IncomeDto>> getAllIncomes(
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        return support.noStoreOk(adminDataService.getAllIncomes(
                userId, support.clampedPage(page, size, 100, Sort.by("id").descending())));
    }

    /** Streams the complete multi-tenant ledger as JSON after step-up PIN authorization. */
    @Operation(summary = "Export complete platform ledger", description = "Streams the complete multi-tenant ledger as JSON. Requires SUPER_ADMIN and step-up Security PIN.")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Platform ledger JSON streamed"), @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"), @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")})
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-export-ledger", maxRequests = 5, windowSeconds = 300, message = "Too many ledger export attempts. Please try again in %d seconds.")
    @PostMapping({"/database/export/json", "/data/export-ledger"})
    public void exportPlatformLedgerJson(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest, HttpServletResponse response) throws IOException {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminDataService.authorizeBulkExport(
                ctx.actor(), pinFrom(body), "EXPORT_PLATFORM_LEDGER", ctx.clientIp(), ctx.userAgent());
        support.prepareNoStoreJsonStream(response);
        adminDataService.writePlatformLedger(response.getOutputStream());
    }

    /** Generates and streams a portable SQLite database snapshot after step-up PIN verification. */
    @Operation(summary = "Download portable SQLite database snapshot", description = "Generates and streams a portable SQLite snapshot. Requires SUPER_ADMIN and step-up Security PIN.")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "SQLite database snapshot streamed"), @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"), @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")})
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-download-snapshot", maxRequests = 5, windowSeconds = 300, message = "Too many snapshot download attempts. Please try again in %d seconds.")
    @PostMapping({"/database/snapshot/download", "/data/snapshot"})
    public ResponseEntity<StreamingResponseBody> downloadDatabaseSnapshot(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) throws Exception {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminDataService.authorizeBulkExport(
                ctx.actor(), pinFrom(body), "EXPORT_DATABASE_SNAPSHOT", ctx.clientIp(), ctx.userAgent());
        Path file = adminDataService.createSqliteSnapshotFile();
        return support.sqliteSnapshotResponse(file);
    }

    /** Triggers an immediate database snapshot upload to Hugging Face (alias of {@code /resilience/hf-backup}). */
    @Operation(summary = "Trigger immediate database snapshot to Hugging Face", description = "Same operation as /resilience/hf-backup: requires SUPER_ADMIN and the security PIN.")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Backup operation status returned"), @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"), @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")})
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-trigger-snapshot", maxRequests = 5, windowSeconds = 300, message = "Too many snapshot trigger attempts. Please try again in %d seconds.")
    @PostMapping("/database/snapshot/trigger")
    public ResponseEntity<Map<String, Object>> triggerDatabaseSnapshot(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        return triggerBackup(body, principal, httpRequest);
    }

    private static String pinFrom(AdminStepUpPinRequest body) {
        return body != null ? body.stepUpPin() : null;
    }
}
