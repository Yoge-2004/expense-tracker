package com.example.expensetracker.domain.admin.api;

import com.example.expensetracker.domain.admin.api.AdminControllerSupport.AdminRequestContext;
import com.example.expensetracker.domain.admin.dto.ops.AdminAuditLogDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastResultDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminDatabaseTopologyDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminLogEntryDto;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlFeedbackItemDto;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlFeedbackReviewRequest;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlStatsDto;
import com.example.expensetracker.domain.admin.dto.user.AdminPermissionsDto;
import com.example.expensetracker.domain.admin.dto.user.AdminStepUpPinRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminTelemetryDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserCreateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDetailDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserUpdateRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminVolumeTrendDto;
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
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Controller exposing administrative operations, system telemetry, user moderation,
 * full user CRUD, ML governance, resilience diagnostics, and audited platform exports.
 *
 * <p>Protected by tiered RBAC method security: read-only operational views and PIN lockout
 * resets require {@code ROLE_SUPPORT} or higher; administrative moderation and telemetry
 * require {@code ROLE_ADMIN} or higher; destructive actions, role modifications, and bulk
 * data exports require {@code ROLE_SUPER_ADMIN} with step-up Security PIN verification.</p>
 *
 * @author Yogeshwaran
 */
@Tag(name = "Admin Operations", description = "Platform management, user moderation, telemetry, and resilience control")
@RestController
@RequestMapping("/api/admin")
public class AdminController {

    private final AdminMetricsService metricsService;
    private final AdminUserService adminUserService;
    private final AdminAuditService auditService;
    private final AdminMlGovernanceService mlGovernanceService;
    private final AdminNotificationBroadcastService broadcastService;
    private final AdminResilienceService resilienceService;
    private final AdminSystemOpsService systemOpsService;
    private final AdminDataService adminDataService;
    private final AdminControllerSupport support;

    /** Spring constructor wiring admin domain services, IP resolver, and optional UTC clock. */
    @Autowired
    public AdminController(
            AdminMetricsService metricsService,
            AdminUserService adminUserService,
            AdminAuditService auditService,
            AdminMlGovernanceService mlGovernanceService,
            AdminNotificationBroadcastService broadcastService,
            AdminResilienceService resilienceService,
            AdminSystemOpsService systemOpsService,
            ClientIpResolver clientIpResolver,
            AdminDataService adminDataService,
            ObjectProvider<Clock> clockProvider) {
        this.metricsService = metricsService;
        this.adminUserService = adminUserService;
        this.auditService = auditService;
        this.mlGovernanceService = mlGovernanceService;
        this.broadcastService = broadcastService;
        this.resilienceService = resilienceService;
        this.systemOpsService = systemOpsService;
        this.adminDataService = adminDataService;
        this.support = new AdminControllerSupport(
                clientIpResolver,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC()
        );
    }

    /** Handles HTTP GET {@code /me/permissions} to get permissions. */
    @Operation(summary = "Get admin permissions matrix", description = "Returns dynamic RBAC authority permissions for the active operator")
    @ApiResponse(responseCode = "200", description = "Operator permission matrix returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/me/permissions")
    public ResponseEntity<AdminPermissionsDto> getPermissions(@AuthenticationPrincipal CustomUserDetails principal) {
        return support.noStoreOk(adminUserService.getPermissions(support.requireActor(principal)));
    }

    /** Handles HTTP GET {@code /metrics/summary} to get summary metrics. */
    @Operation(summary = "Get high-level summary metrics", description = "Cached KPIs: Total users, total income, total expense, and locked users")
    @ApiResponse(responseCode = "200", description = "Platform summary metrics returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/metrics/summary")
    public ResponseEntity<AdminSummaryMetricsDto> getSummaryMetrics() {
        return support.noStoreOk(metricsService.getSummaryMetrics());
    }

    @Operation(summary = "Purge and refresh summary metrics", description = "Forces eviction of in-memory metrics cache")
    @ApiResponse(responseCode = "200", description = "Refreshed summary metrics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @RateLimited(key = "admin-purge-metrics", message = "Too many metrics cache purge requests. Please try again in %d seconds.")
    @PostMapping("/metrics/purge-cache")
    public ResponseEntity<AdminSummaryMetricsDto> purgeMetricsCache(
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        metricsService.refreshMetrics();
        auditService.recordAction(
                ctx.actor().getId(),
                ctx.actor().getUsername() != null ? ctx.actor().getUsername() : ctx.actor().getEmail(),
                "PURGE_METRICS_CACHE", "SYSTEM", "metrics",
                "Admin purged summary metrics cache",
                ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(metricsService.getSummaryMetrics());
    }

    @Operation(summary = "Get platform volume trends", description = "Pre-aggregated daily volume trends for the requested time window (1-365 days)")
    @ApiResponse(responseCode = "200", description = "Volume trends returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/metrics/trends")
    public ResponseEntity<List<AdminVolumeTrendDto>> getVolumeTrends(@RequestParam(defaultValue = "30") int days) {
        return support.noStoreOk(metricsService.getVolumeTrends(Math.clamp(days, 1, 365)));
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
        return support.noStoreOk(adminUserService.getUsers(
                query, role, support.clampedPage(page, size, 50, Sort.by("id").descending())));
    }

    /** Handles HTTP GET {@code /users/{userId}/details} to get user details. */
    @Operation(summary = "Deep inspect user profile", description = "Returns complete security state, failed PIN attempts, and financial summary for a user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User details returned"),
        @ApiResponse(responseCode = "404", description = "User not found")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/users/{userId}/details")
    public ResponseEntity<AdminUserDetailDto> getUserDetails(@PathVariable Long userId) {
        return support.noStoreOk(adminUserService.getUserDetails(userId));
    }

    @Operation(summary = "Provision a new user account", description = "Creates a new user account with assigned role and credentials. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "201", description = "User account created"),
        @ApiResponse(responseCode = "400", description = "Validation error or invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-create-user", windowSeconds = 300, message = "Too many user provisioning requests. Please try again in %d seconds.")
    @PostMapping("/users")
    public ResponseEntity<AdminUserDto> createUser(
            @RequestBody @Valid AdminUserCreateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        AdminUserDto created = adminUserService.createUser(request, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @Operation(summary = "Update user account", description = "Modifies user details, role, status, password, or PIN. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User updated"),
        @ApiResponse(responseCode = "400", description = "Invalid payload or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-update-user", maxRequests = 15, windowSeconds = 300, message = "Too many user update requests. Please try again in %d seconds.")
    @PutMapping("/users/{userId}")
    public ResponseEntity<AdminUserDto> updateUser(
            @PathVariable Long userId, @RequestBody @Valid AdminUserUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(adminUserService.updateUser(userId, request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    @Operation(summary = "Delete user account", description = "Permanently deletes a user and cascades deletion to child records. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User deleted"),
        @ApiResponse(responseCode = "400", description = "Missing or invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-delete-user", maxRequests = 5, windowSeconds = 300, message = "Too many admin account deletion attempts. Please try again in %d seconds.")
    @DeleteMapping("/users/{userId}")
    public ResponseEntity<Map<String, String>> deleteUser(
            @PathVariable Long userId,
            @RequestHeader(value = "X-Step-Up-Pin", required = false) String stepUpPin,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        if (stepUpPin == null || stepUpPin.isBlank()) {
            throw new BadRequestException("Step-up Security PIN is required for account deletion");
        }
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminUserService.deleteUser(userId, stepUpPin, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of("message", "User account and all associated data permanently deleted."));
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
            @PathVariable Long userId, @RequestBody @Valid AdminUserStatusUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(adminUserService.updateUserStatus(userId, request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    @Operation(summary = "Update user role", description = "Elevate or demote a user role. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "User role updated"),
        @ApiResponse(responseCode = "400", description = "Invalid role update or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-update-role", maxRequests = 5, windowSeconds = 300, message = "Too many role change attempts. Please try again in %d seconds.")
    @PostMapping("/users/{userId}/role")
    public ResponseEntity<AdminUserDto> updateUserRole(
            @PathVariable Long userId, @RequestBody @Valid AdminUserRoleUpdateRequest request,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(adminUserService.updateUserRole(userId, request, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    @Operation(summary = "Reset failed Security PIN lockout", description = "Unlocks a user account locked due to consecutive wrong PIN attempts")
    @ApiResponse(responseCode = "200", description = "PIN lockout reset")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN', 'SUPPORT')")
    @PostMapping("/users/{userId}/reset-pin-lockout")
    public ResponseEntity<Map<String, String>> resetPinLockout(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminUserService.resetPinLockout(userId, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of("message", "User PIN lockout reset successfully"));
    }

    @Operation(summary = "Revoke user sessions", description = "Administratively invalidate active tokens for a user")
    @ApiResponse(responseCode = "204", description = "User sessions revoked")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/users/{userId}/revoke-sessions")
    public ResponseEntity<Void> revokeSessions(
            @PathVariable Long userId,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        adminUserService.revokeUserSessions(userId, ctx.actor(), ctx.clientIp(), ctx.userAgent());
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
        return support.noStoreOk(auditService.getAuditLogs(
                query, support.clampedPage(page, size, 50, Sort.by("createdAt").descending())));
    }

    @Operation(summary = "Export audit logs CSV", description = "Streams immutable audit trail as a downloadable CSV for compliance. Requires SUPER_ADMIN.")
    @ApiResponse(responseCode = "200", description = "Audit log CSV returned")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-export-audit-csv", maxRequests = 5, windowSeconds = 300, message = "Too many audit log export requests. Please try again in %d seconds.")
    @GetMapping("/audit-logs/export")
    public ResponseEntity<byte[]> exportAuditLogsCsv(
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        auditService.recordAction(
                ctx.actor().getId(),
                ctx.actor().getUsername() != null ? ctx.actor().getUsername() : ctx.actor().getEmail(),
                "EXPORT_AUDIT_LOGS_CSV", "SYSTEM", "audit_logs",
                "Super admin exported audit logs CSV", ctx.clientIp(), ctx.userAgent());
        return support.csvExportResponse(systemOpsService.exportAuditLogsCsv());
    }

    /** Handles HTTP GET {@code /ml/stats} to get ml stats. */
    @Operation(summary = "Get ML model health & stats", description = "Returns categorization model health, feedback volumes, and accuracy")
    @ApiResponse(responseCode = "200", description = "ML stats returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/stats")
    public ResponseEntity<AdminMlStatsDto> getMlStats() {
        return support.noStoreOk(mlGovernanceService.getModelStats());
    }

    @Operation(summary = "Get ML feedback history", description = "Paginated list of all user category corrections for model retraining review")
    @ApiResponse(responseCode = "200", description = "ML feedback history returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/feedback")
    public ResponseEntity<Page<AdminMlFeedbackItemDto>> getMlFeedback(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return support.noStoreOk(mlGovernanceService.getFeedbackQueue(support.clampedPage(page, size, 50, null)));
    }

    @Operation(summary = "Get pending ML feedback queue", description = "Paginated list of unreviewed user category corrections awaiting moderation")
    @ApiResponse(responseCode = "200", description = "Pending ML feedback queue returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/feedback/pending")
    public ResponseEntity<Page<AdminMlFeedbackItemDto>> getPendingMlFeedback(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return support.noStoreOk(mlGovernanceService.getPendingFeedbackQueue(support.clampedPage(page, size, 50, null)));
    }

    @Operation(summary = "Review ML feedback", description = "Approve or dismiss a user correction in the training queue")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Feedback decision recorded"),
        @ApiResponse(responseCode = "400", description = "Invalid decision or feedback ID")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/ml/feedback/{feedbackId}/review")
    public ResponseEntity<Map<String, String>> reviewMlFeedback(
            @PathVariable Long feedbackId, @Valid @RequestBody AdminMlFeedbackReviewRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        String decision = body.decision().trim();
        mlGovernanceService.reviewFeedback(feedbackId, decision, ctx.actor(), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of("message", "Feedback marked as " + decision.toLowerCase(Locale.ROOT)));
    }

    /** Handles HTTP POST {@code /ml/test-prediction} to test ml prediction. */
    @Operation(summary = "Test ML prediction sandbox", description = "Executes real-time inference on a test description")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Prediction returned"),
        @ApiResponse(responseCode = "400", description = "Invalid test prediction request")
    })
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/ml/test-prediction")
    public ResponseEntity<MlClassificationResponse> testMlPrediction(@Valid @RequestBody MlClassificationRequest request) {
        return support.noStoreOk(mlGovernanceService.testPrediction(request));
    }

    /** Handles HTTP GET {@code /ml/retrain/logs} to get ml retraining logs. */
    @Operation(summary = "Get ML Retraining Automation Logs & History", description = "Returns retraining history, automated cron schedule status, evaluation benchmarks, and logs")
    @ApiResponse(responseCode = "200", description = "Retraining logs returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/retrain/logs")
    public ResponseEntity<Map<String, Object>> getMlRetrainingLogs() {
        return support.noStoreOk(mlGovernanceService.getRetrainingLogs());
    }

    @Operation(summary = "Trigger on-demand ML retraining", description = "Executes model retraining evaluation pipeline. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Retraining outcome returned"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-ml-retrain", maxRequests = 3, windowSeconds = 300, message = "Too many ML retraining requests. Please try again in %d seconds.")
    @PostMapping("/ml/retrain/trigger")
    public ResponseEntity<Map<String, Object>> triggerMlRetraining(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        return support.noStoreOk(mlGovernanceService.triggerRetraining(
                pinFrom(body), ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }

    @Operation(summary = "Broadcast announcement", description = "Dispatches push notifications & inbox announcements to targeted users. Requires SUPER_ADMIN & PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Announcement broadcast summary returned"),
        @ApiResponse(responseCode = "400", description = "Invalid payload or step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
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

    /** Handles HTTP GET {@code /resilience/status} to get resilience status. */
    @Operation(summary = "Resilience diagnostics", description = "Check database status and Hugging Face snapshot health")
    @ApiResponse(responseCode = "200", description = "Resilience diagnostics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/resilience/status")
    public ResponseEntity<Map<String, Object>> getResilienceStatus() {
        return support.noStoreOk(resilienceService.getResilienceStatus());
    }

    /** Handles HTTP GET {@code /resilience/database-state} to get database topology. */
    @Operation(summary = "Multi-cloud database cluster topology state", description = "Returns real-time health and connection metrics across Server Engine, Neon PostgreSQL, and Hugging Face Spaces")
    @ApiResponse(responseCode = "200", description = "Topology metrics returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/resilience/database-state")
    public ResponseEntity<AdminDatabaseTopologyDto> getDatabaseTopology() {
        return support.noStoreOk(resilienceService.getDatabaseTopology());
    }

    @Operation(summary = "Trigger on-demand Hugging Face backup", description = "Uploads encrypted database snapshot to Hugging Face. Requires SUPER_ADMIN & PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup operation status returned"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-hf-backup", maxRequests = 5, windowSeconds = 300, message = "Too many backup trigger attempts. Please try again in %d seconds.")
    @PostMapping("/resilience/hf-backup")
    public ResponseEntity<Map<String, Object>> triggerBackup(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        boolean ok = resilienceService.triggerSnapshotBackup(ctx.actor(), pinFrom(body), ctx.clientIp(), ctx.userAgent());
        return support.noStoreOk(Map.of(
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
        return support.noStoreOk(systemOpsService.getApplicationLogs(Math.clamp(lines, 1, 1000), level, query));
    }

    /** Handles HTTP GET {@code /system/telemetry} to get telemetry. */
    @Operation(summary = "Get system runtime telemetry", description = "Live JVM memory, thread pool, and HikariCP connection status")
    @ApiResponse(responseCode = "200", description = "Telemetry snapshot returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/system/telemetry")
    public ResponseEntity<AdminTelemetryDto> getTelemetry() {
        return support.noStoreOk(systemOpsService.getTelemetry());
    }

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

    @Operation(summary = "Export complete platform ledger",
            description = "Streams the complete multi-tenant ledger as JSON. Requires SUPER_ADMIN and step-up Security PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Platform ledger JSON streamed"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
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

    @Operation(summary = "Download portable SQLite database snapshot",
            description = "Generates and streams a portable SQLite snapshot. Requires SUPER_ADMIN and step-up Security PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "SQLite database snapshot streamed"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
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

    @Operation(summary = "Trigger immediate database snapshot to Hugging Face",
            description = "Same operation as /resilience/hf-backup: requires SUPER_ADMIN and the security PIN.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Backup operation status returned"),
        @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"),
        @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")
    })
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
