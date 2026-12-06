package com.example.expensetracker.domain.admin.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import java.nio.charset.StandardCharsets;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import com.example.expensetracker.domain.admin.dto.AdminAuditLogDto;
import com.example.expensetracker.domain.admin.dto.AdminBroadcastRequest;
import com.example.expensetracker.domain.admin.dto.AdminBroadcastResultDto;
import com.example.expensetracker.domain.admin.dto.AdminDatabaseTopologyDto;
import com.example.expensetracker.domain.admin.dto.AdminLogEntryDto;
import com.example.expensetracker.domain.admin.dto.AdminMlFeedbackItemDto;
import com.example.expensetracker.domain.admin.dto.AdminMlStatsDto;
import com.example.expensetracker.domain.admin.dto.AdminPermissionsDto;
import com.example.expensetracker.domain.admin.dto.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.AdminTelemetryDto;
import com.example.expensetracker.domain.admin.dto.AdminUserCreateRequest;
import com.example.expensetracker.domain.admin.dto.AdminUserDetailDto;
import com.example.expensetracker.domain.admin.dto.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.dto.AdminUserUpdateRequest;
import com.example.expensetracker.domain.admin.dto.AdminVolumeTrendDto;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminDataService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.admin.service.ml.AdminMlGovernanceService;
import com.example.expensetracker.domain.admin.service.ops.AdminNotificationBroadcastService;
import com.example.expensetracker.domain.admin.service.ops.AdminResilienceService;
import com.example.expensetracker.domain.admin.service.ops.AdminSystemOpsService;
import com.example.expensetracker.domain.admin.service.users.AdminUserService;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.security.ClientIpResolver;
import com.example.expensetracker.domain.user.security.CustomUserDetails;

/**
 * Controller exposing administrative operations, system telemetry,
 * user moderation, full user CRUD, and non-repudiation audit trails.
 *
 * <p>Protected by RBAC method security: all endpoints require at least
 * {@code ROLE_ADMIN}. Destructive operations additionally require
 * {@code ROLE_SUPER_ADMIN} and mandatory step-up Security PIN verification.</p>
 *
 * @author Yogeshwaran
 */
@Tag(name = "Admin Operations", description = "Platform management, user moderation, telemetry, and resilience control")
@Slf4j
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {

    private final AdminMetricsService metricsService;
    private final AdminUserService adminUserService;
    private final AdminAuditService auditService;
    private final AdminMlGovernanceService mlGovernanceService;
    private final AdminNotificationBroadcastService broadcastService;
    private final AdminResilienceService resilienceService;
    private final AdminSystemOpsService systemOpsService;
    private final ClientIpResolver clientIpResolver;
    private final AdminDataService adminDataService;

    @Operation(summary = "Get admin permissions matrix", description = "Returns dynamic RBAC authority permissions for the active operator")
    @ApiResponse(responseCode = "200", description = "Operator permission matrix returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/me/permissions")
    public ResponseEntity<AdminPermissionsDto> getPermissions(
            @AuthenticationPrincipal CustomUserDetails principal) {
        return ResponseEntity.ok(adminUserService.getPermissions(principal.getUser()));
    }

    @Operation(summary = "Get high-level summary metrics", description = "Cached KPIs: Total users, total income, total expense, and locked users")
    @ApiResponse(responseCode = "200", description = "Platform summary metrics returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/metrics/summary")
    public ResponseEntity<AdminSummaryMetricsDto> getSummaryMetrics() {
        return ResponseEntity.ok(metricsService.getSummaryMetrics());
    }

    @Operation(summary = "Purge and refresh summary metrics", description = "Forces eviction of in-memory metrics cache")
    @ApiResponse(responseCode = "200", description = "Refreshed summary metrics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/metrics/purge-cache")
    public ResponseEntity<AdminSummaryMetricsDto> purgeMetricsCache(
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        metricsService.refreshMetrics();
        if (principal != null && principal.getUser() != null) {
            auditService.recordAction(
                    principal.getUser().getId(),
                    principal.getUser().getUsername() != null ? principal.getUser().getUsername() : principal.getUser().getEmail(),
                    "PURGE_METRICS_CACHE",
                    "SYSTEM",
                    "metrics",
                    "Admin purged summary metrics cache",
                    httpRequest != null ? extractClientIp(httpRequest) : "127.0.0.1",
                    httpRequest != null ? httpRequest.getHeader("User-Agent") : null
            );
        }
        return ResponseEntity.ok(metricsService.getSummaryMetrics());
    }

    @Operation(summary = "Get platform volume trends", description = "Pre-aggregated daily volume trends for the requested time window (7, 30, 90 days)")
    @ApiResponse(responseCode = "200", description = "Volume trends returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/metrics/trends")
    public ResponseEntity<List<AdminVolumeTrendDto>> getVolumeTrends(
            @RequestParam(defaultValue = "30") int days) {
        return ResponseEntity.ok(metricsService.getVolumeTrends(days));
    }

    @Operation(summary = "List users", description = "Returns paginated list of users with search and role filtering")
    @ApiResponse(responseCode = "200", description = "Paginated users returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/users")
    public ResponseEntity<Page<AdminUserDto>> getUsers(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) Role role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int boundedSize = Math.clamp(size, 1, 50);
        Pageable pageable = PageRequest.of(Math.max(page, 0), boundedSize, Sort.by("id").descending());
        return ResponseEntity.ok(adminUserService.getUsers(query, role, pageable));
    }

    @Operation(summary = "Deep inspect user profile", description = "Returns complete security state, failed PIN attempts, and financial summary for a user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User details returned"),
        @ApiResponse(responseCode = "404", description = "User not found")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/users/{userId}/details")
    public ResponseEntity<AdminUserDetailDto> getUserDetails(@PathVariable Long userId) {
        return ResponseEntity.ok(adminUserService.getUserDetails(userId));
    }

    @Operation(summary = "Provision a new user account", description = "Creates a new user account with assigned role and credentials. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "User account created"),
        @ApiResponse(responseCode = "400", description = "Validation error or invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/users")
    public ResponseEntity<AdminUserDto> createUser(
            @RequestBody @Valid AdminUserCreateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        AdminUserDto created = adminUserService.createUser(request, principal.getUser(), ip, ua);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @Operation(summary = "Update user account", description = "Modifies user details, role, status, password, or PIN. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User updated"),
        @ApiResponse(responseCode = "400", description = "Invalid payload or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PutMapping("/users/{userId}")
    public ResponseEntity<AdminUserDto> updateUser(
            @PathVariable Long userId,
            @RequestBody @Valid AdminUserUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        return ResponseEntity.ok(adminUserService.updateUser(userId, request, principal.getUser(), ip, ua));
    }

    @Operation(summary = "Delete user account", description = "Permanently deletes a user and cascades deletion to child records. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User deleted"),
        @ApiResponse(responseCode = "400", description = "Missing or invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @DeleteMapping("/users/{userId}")
    public ResponseEntity<Map<String, String>> deleteUser(
            @PathVariable Long userId,
            @RequestHeader(value = "X-Step-Up-Pin", required = false) String stepUpPin,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        if (stepUpPin == null || stepUpPin.isBlank()) {
            throw new BadRequestException("Step-up Security PIN is required for account deletion");
        }
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        adminUserService.deleteUser(userId, stepUpPin, principal.getUser(), ip, ua);
        return ResponseEntity.ok(Map.of("message", "User account and all associated data permanently deleted."));
    }

    @Operation(summary = "Update user account status", description = "Lock or unlock a user account, with mandatory audit logging")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Account status updated"),
        @ApiResponse(responseCode = "400", description = "Invalid status request or PIN"),
        @ApiResponse(responseCode = "403", description = "Insufficient administrative clearance")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PatchMapping("/users/{userId}/status")
    public ResponseEntity<AdminUserDto> updateUserStatus(
            @PathVariable Long userId,
            @RequestBody @Valid AdminUserStatusUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        return ResponseEntity.ok(adminUserService.updateUserStatus(userId, request, principal.getUser(), ip, ua));
    }

    @Operation(summary = "Update user role", description = "Elevate or demote a user role. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User role updated"),
        @ApiResponse(responseCode = "400", description = "Invalid role update or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/users/{userId}/role")
    public ResponseEntity<AdminUserDto> updateUserRole(
            @PathVariable Long userId,
            @RequestBody @Valid AdminUserRoleUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        return ResponseEntity.ok(adminUserService.updateUserRole(userId, request, principal.getUser(), ip, ua));
    }

    @Operation(summary = "Reset failed Security PIN lockout", description = "Unlocks a user account locked due to consecutive wrong PIN attempts")
    @ApiResponse(responseCode = "200", description = "PIN lockout reset")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPPORT')")
    @PostMapping("/users/{userId}/reset-pin-lockout")
    public ResponseEntity<Map<String, String>> resetPinLockout(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        adminUserService.resetPinLockout(userId, principal.getUser(), ip, ua);
        return ResponseEntity.ok(Map.of("message", "User PIN lockout reset successfully"));
    }

    @Operation(summary = "Revoke user sessions", description = "Administratively invalidate active tokens for a user")
    @ApiResponse(responseCode = "204", description = "User sessions revoked")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/users/{userId}/revoke-sessions")
    public ResponseEntity<Void> revokeSessions(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        adminUserService.revokeUserSessions(userId, principal.getUser(), ip, ua);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Query audit logs", description = "Returns immutable records of administrative actions taken")
    @ApiResponse(responseCode = "200", description = "Paginated audit logs returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/audit-logs")
    public ResponseEntity<Page<AdminAuditLogDto>> getAuditLogs(
            @RequestParam(required = false) String query,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int boundedSize = Math.clamp(size, 1, 50);
        Pageable pageable = PageRequest.of(Math.max(page, 0), boundedSize, Sort.by("createdAt").descending());
        return ResponseEntity.ok(auditService.getAuditLogs(query, pageable));
    }

    @Operation(summary = "Export audit logs CSV", description = "Streams immutable audit trail as a downloadable CSV for compliance. Requires SUPER_ADMIN.")
    @ApiResponse(responseCode = "200", description = "Audit log CSV returned")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping("/audit-logs/export")
    public ResponseEntity<byte[]> exportAuditLogsCsv() {
        String csv = systemOpsService.exportAuditLogsCsv();
        byte[] bytes = csv.getBytes(StandardCharsets.UTF_8);

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"audit-trail-" + java.time.Instant.now().toEpochMilli() + ".csv\"")
                .contentType(MediaType.parseMediaType("text/csv"))
                .body(bytes);
    }

    @Operation(summary = "Get ML model health & stats", description = "Returns categorization model health, feedback volumes, and accuracy")
    @ApiResponse(responseCode = "200", description = "ML stats returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/stats")
    public ResponseEntity<AdminMlStatsDto> getMlStats() {
        return ResponseEntity.ok(mlGovernanceService.getModelStats());
    }

    @Operation(summary = "Get ML feedback history", description = "Paginated list of all user category corrections for model retraining review")
    @ApiResponse(responseCode = "200", description = "ML feedback history returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/feedback")
    public ResponseEntity<Page<AdminMlFeedbackItemDto>> getMlFeedback(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int boundedSize = Math.clamp(size, 1, 50);
        Pageable pageable = PageRequest.of(Math.max(page, 0), boundedSize);
        return ResponseEntity.ok(mlGovernanceService.getFeedbackQueue(pageable));
    }

    @Operation(summary = "Get pending ML feedback queue", description = "Paginated list of unreviewed user category corrections awaiting moderation")
    @ApiResponse(responseCode = "200", description = "Pending ML feedback queue returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/feedback/pending")
    public ResponseEntity<Page<AdminMlFeedbackItemDto>> getPendingMlFeedback(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        int boundedSize = Math.clamp(size, 1, 50);
        Pageable pageable = PageRequest.of(Math.max(page, 0), boundedSize);
        return ResponseEntity.ok(mlGovernanceService.getPendingFeedbackQueue(pageable));
    }

    @Operation(summary = "Review ML feedback", description = "Approve or dismiss a user correction in the training queue")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Feedback decision recorded"),
        @ApiResponse(responseCode = "400", description = "Invalid decision or feedback ID")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/ml/feedback/{feedbackId}/review")
    public ResponseEntity<Map<String, String>> reviewMlFeedback(
            @PathVariable Long feedbackId,
            @RequestBody Map<String, String> body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String decision = body != null ? body.get("decision") : null;
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        mlGovernanceService.reviewFeedback(feedbackId, decision, principal.getUser(), ip, ua);
        return ResponseEntity.ok(Map.of("message", "Feedback marked as " + (decision != null ? decision.trim().toLowerCase(java.util.Locale.ROOT) : "")));
    }

    @Operation(summary = "Test ML prediction sandbox", description = "Executes real-time inference on a test description")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Prediction returned"),
        @ApiResponse(responseCode = "400", description = "Invalid test prediction request")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/ml/test-prediction")
    public ResponseEntity<MlClassificationResponse> testMlPrediction(
            @Valid @RequestBody MlClassificationRequest request) {
        return ResponseEntity.ok(mlGovernanceService.testPrediction(request));
    }

    @Operation(summary = "Get ML Retraining Automation Logs & History", description = "Returns retraining history, automated cron schedule status, evaluation benchmarks, and logs")
    @ApiResponse(responseCode = "200", description = "Retraining logs returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/retrain/logs")
    public ResponseEntity<Map<String, Object>> getMlRetrainingLogs() {
        return ResponseEntity.ok(mlGovernanceService.getRetrainingLogs());
    }

    @Operation(summary = "Trigger on-demand ML retraining", description = "Executes model retraining evaluation pipeline. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Retraining outcome returned"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/ml/retrain/trigger")
    public ResponseEntity<Map<String, Object>> triggerMlRetraining(
            @RequestBody Map<String, String> body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String pin = body != null ? body.get("stepUpPin") : null;
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        return ResponseEntity.ok(mlGovernanceService.triggerRetraining(pin, principal.getUser(), ip, ua));
    }

    @Operation(summary = "Broadcast announcement", description = "Dispatches push notifications & inbox announcements to targeted users. Requires SUPER_ADMIN & PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Announcement broadcast summary returned"),
        @ApiResponse(responseCode = "400", description = "Invalid payload or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/notifications/broadcast")
    public ResponseEntity<AdminBroadcastResultDto> broadcastAnnouncement(
            @Valid @RequestBody AdminBroadcastRequest request,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        return ResponseEntity.ok(broadcastService.broadcastAnnouncement(request, principal.getUser(), ip, ua));
    }

    @Operation(summary = "Resilience diagnostics", description = "Check database status and Hugging Face snapshot health")
    @ApiResponse(responseCode = "200", description = "Resilience diagnostics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/resilience/status")
    public ResponseEntity<Map<String, Object>> getResilienceStatus() {
        return ResponseEntity.ok(resilienceService.getResilienceStatus());
    }

    @Operation(summary = "Multi-cloud database cluster topology state", description = "Returns real-time health and connection metrics across Server Engine, Neon PostgreSQL, and Hugging Face Spaces")
    @ApiResponse(responseCode = "200", description = "Topology metrics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/resilience/database-state")
    public ResponseEntity<AdminDatabaseTopologyDto> getDatabaseTopology() {
        return ResponseEntity.ok(resilienceService.getDatabaseTopology());
    }

    @Operation(summary = "Trigger on-demand Hugging Face backup", description = "Uploads encrypted database snapshot to Hugging Face. Requires SUPER_ADMIN & PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup operation status returned"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/resilience/hf-backup")
    public ResponseEntity<Map<String, Object>> triggerBackup(
            @RequestBody Map<String, String> body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String pin = body != null ? body.get("stepUpPin") : null;
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        boolean ok = resilienceService.triggerSnapshotBackup(principal.getUser(), pin, ip, ua);
        return ResponseEntity.ok(Map.of(
                "success", ok,
                "message", ok ? "Encrypted database snapshot successfully pushed to Hugging Face Space."
                              : "Backup procedure failed. Please verify Space token and write permissions."
        ));
    }

    @Operation(summary = "Get live application logs", description = "Retrieves recent in-memory and rolling application logs with optional level/query filtering")
    @ApiResponse(responseCode = "200", description = "Log entries returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/system/logs")
    public ResponseEntity<List<AdminLogEntryDto>> getApplicationLogs(
            @RequestParam(defaultValue = "150") int lines,
            @RequestParam(defaultValue = "ALL") String level,
            @RequestParam(required = false) String query) {
        return ResponseEntity.ok(systemOpsService.getApplicationLogs(lines, level, query));
    }

    @Operation(summary = "Get system runtime telemetry", description = "Live JVM memory, thread pool, and HikariCP connection status")
    @ApiResponse(responseCode = "200", description = "Telemetry snapshot returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/system/telemetry")
    public ResponseEntity<AdminTelemetryDto> getTelemetry() {
        return ResponseEntity.ok(systemOpsService.getTelemetry());
    }

    @Operation(summary = "Purge runtime cache", description = "Clears and rebuilds platform in-memory caches")
    @ApiResponse(responseCode = "200", description = "Runtime cache purged")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/system/cache/purge")
    public ResponseEntity<Map<String, String>> purgeCache(
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        String ip = extractClientIp(httpRequest);
        String ua = httpRequest.getHeader("User-Agent");
        systemOpsService.purgeCaches(principal.getUser(), ip, ua);
        return ResponseEntity.ok(Map.of("message", "Metrics and query cache purged successfully."));
    }

    @Operation(summary = "Get all platform expenses", description = "Paginated list of all expenses across all users. Requires SUPER_ADMIN.")
    @ApiResponse(responseCode = "200", description = "Paginated expenses returned")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping({"/expenses", "/data/expenses"})
    public ResponseEntity<Page<ExpenseDto>> getAllExpenses(
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        int boundedSize = Math.clamp(size, 1, 100);
        Pageable pageable = PageRequest.of(Math.max(page, 0), boundedSize, Sort.by("id").descending());
        return ResponseEntity.ok(adminDataService.getAllExpenses(userId, pageable));
    }

    @Operation(summary = "Get all platform incomes", description = "Paginated list of all incomes across all users. Requires SUPER_ADMIN.")
    @ApiResponse(responseCode = "200", description = "Paginated incomes returned")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @GetMapping({"/incomes", "/data/incomes"})
    public ResponseEntity<Page<IncomeDto>> getAllIncomes(
            @RequestParam(required = false) Long userId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        int boundedSize = Math.clamp(size, 1, 100);
        Pageable pageable = PageRequest.of(Math.max(page, 0), boundedSize, Sort.by("id").descending());
        return ResponseEntity.ok(adminDataService.getAllIncomes(userId, pageable));
    }

    @Operation(summary = "Export complete platform ledger",
            description = "Streams the complete multi-tenant ledger (users, expenses, incomes, categories) as "
                    + "one JSON object. Rows are written page by page, so large databases do not exhaust memory. "
                    + "Requires SUPER_ADMIN and the operator's security PIN (body field stepUpPin); every call is audited.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Platform ledger JSON streamed"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping({"/database/export/json", "/data/export-ledger"})
    public void exportPlatformLedgerJson(
            @RequestBody(required = false) Map<String, String> body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest,
            HttpServletResponse response) throws IOException {
        adminDataService.authorizeBulkExport(principal.getUser(), stepUpPinFrom(body),
                "EXPORT_PLATFORM_LEDGER", extractClientIp(httpRequest), httpRequest.getHeader("User-Agent"));
        response.setStatus(HttpServletResponse.SC_OK);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        adminDataService.writePlatformLedger(response.getOutputStream());
    }

    @Operation(summary = "Download portable SQLite database snapshot",
            description = "Generates a portable SQLite snapshot and streams it from disk. "
                    + "Requires SUPER_ADMIN and the operator's security PIN (body field stepUpPin); every call is audited.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "SQLite database snapshot streamed"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping({"/database/snapshot/download", "/data/snapshot"})
    public ResponseEntity<StreamingResponseBody> downloadDatabaseSnapshot(
            @RequestBody(required = false) Map<String, String> body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) throws Exception {
        adminDataService.authorizeBulkExport(principal.getUser(), stepUpPinFrom(body),
                "EXPORT_DATABASE_SNAPSHOT", extractClientIp(httpRequest), httpRequest.getHeader("User-Agent"));

        Path file = adminDataService.createSqliteSnapshotFile();
        long size = Files.size(file);
        StreamingResponseBody stream = out -> {
            try (InputStream in = Files.newInputStream(file)) {
                in.transferTo(out);
            } finally {
                Files.deleteIfExists(file);
            }
        };
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expense_tracker_snapshot.sqlite\"")
                .contentType(MediaType.parseMediaType("application/x-sqlite3"))
                .contentLength(size)
                .body(stream);
    }

    @Operation(summary = "Trigger immediate database snapshot to Hugging Face",
            description = "Same operation as /resilience/hf-backup: requires SUPER_ADMIN and the security PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup operation status returned"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @PostMapping("/database/snapshot/trigger")
    public ResponseEntity<Map<String, Object>> triggerDatabaseSnapshot(
            @RequestBody(required = false) Map<String, String> body,
            @AuthenticationPrincipal CustomUserDetails principal,
            HttpServletRequest httpRequest) {
        return triggerBackup(body, principal, httpRequest);
    }

    private static String stepUpPinFrom(Map<String, String> body) {
        return body != null ? body.get("stepUpPin") : null;
    }

    private String extractClientIp(HttpServletRequest request) {
        String ip = clientIpResolver.resolve(request);
        return ip != null ? ip : "127.0.0.1";
    }
}
