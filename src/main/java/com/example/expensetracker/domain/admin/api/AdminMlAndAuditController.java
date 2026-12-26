package com.example.expensetracker.domain.admin.api;

import com.example.expensetracker.domain.admin.api.AdminControllerSupport.AdminRequestContext;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlFeedbackItemDto;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlFeedbackReviewRequest;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlStatsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminAuditLogDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminVolumeTrendDto;
import com.example.expensetracker.domain.admin.dto.user.AdminStepUpPinRequest;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.admin.service.ml.AdminMlGovernanceService;
import com.example.expensetracker.domain.admin.service.ops.AdminSystemOpsService;
import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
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

/**
 * Controller exposing platform summary/trend metrics, immutable audit trail queries,
 * compliance CSV export, and ML governance endpoints under {@code /api/admin} (SRP, &lt;= 250 LOC).
 */
@Slf4j
@Tag(name = "Admin Metrics, ML & Audit", description = "Platform metrics, audit compliance, and ML model governance")
@RestController
@RequestMapping("/api/admin")
public class AdminMlAndAuditController {

    private final AdminMetricsService metricsService;
    private final AdminAuditService auditService;
    private final AdminMlGovernanceService mlGovernanceService;
    private final AdminSystemOpsService systemOpsService;
    private final AdminControllerSupport support;

    /** Spring constructor wiring metrics, audit, ML governance, system ops, IP resolver, and optional UTC clock. */
    @Autowired
    public AdminMlAndAuditController(
            AdminMetricsService metricsService,
            AdminAuditService auditService,
            AdminMlGovernanceService mlGovernanceService,
            AdminSystemOpsService systemOpsService,
            ClientIpResolver clientIpResolver,
            ObjectProvider<Clock> clockProvider) {
        this.metricsService = metricsService;
        this.auditService = auditService;
        this.mlGovernanceService = mlGovernanceService;
        this.systemOpsService = systemOpsService;
        this.support = new AdminControllerSupport(
                clientIpResolver,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC()
        );
    }

    /** Handles HTTP GET {@code /metrics/summary} to return cached platform summary metrics. */
    @Operation(summary = "Get high-level summary metrics", description = "Cached KPIs: Total users, total income, total expense, and locked users")
    @ApiResponse(responseCode = "200", description = "Platform summary metrics returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/metrics/summary")
    public ResponseEntity<AdminSummaryMetricsDto> getSummaryMetrics() {
        return support.noStoreOk(metricsService.getSummaryMetrics());
    }

    /** Forces eviction and refresh of the in-memory summary metrics cache. */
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
                "Admin purged summary metrics cache", ctx.clientIp(), ctx.userAgent());
        log.info("Admin userId={} purged summary metrics cache", ctx.actor().getId());
        return support.noStoreOk(metricsService.getSummaryMetrics());
    }

    /** Returns pre-aggregated daily platform volume trends for the requested window (1-365 days). */
    @Operation(summary = "Get platform volume trends", description = "Pre-aggregated daily volume trends for the requested time window (1-365 days)")
    @ApiResponse(responseCode = "200", description = "Volume trends returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/metrics/trends")
    public ResponseEntity<List<AdminVolumeTrendDto>> getVolumeTrends(@RequestParam(defaultValue = "30") int days) {
        return support.noStoreOk(metricsService.getVolumeTrends(Math.clamp(days, 1, 365)));
    }

    /** Returns paginated immutable records of administrative actions taken. */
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

    /** Streams the immutable audit trail as a downloadable CSV for compliance review. */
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
        log.info("Super admin userId={} exported audit logs CSV", ctx.actor().getId());
        return support.csvExportResponse(systemOpsService.exportAuditLogsCsv());
    }

    /** Handles HTTP GET {@code /ml/stats} to return categorization model health and accuracy. */
    @Operation(summary = "Get ML model health & stats", description = "Returns categorization model health, feedback volumes, and accuracy")
    @ApiResponse(responseCode = "200", description = "ML stats returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/stats")
    public ResponseEntity<AdminMlStatsDto> getMlStats() {
        return support.noStoreOk(mlGovernanceService.getModelStats());
    }

    /** Returns paginated history of all user category corrections for retraining review. */
    @Operation(summary = "Get ML feedback history", description = "Paginated list of all user category corrections for model retraining review")
    @ApiResponse(responseCode = "200", description = "ML feedback history returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/feedback")
    public ResponseEntity<Page<AdminMlFeedbackItemDto>> getMlFeedback(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return support.noStoreOk(mlGovernanceService.getFeedbackQueue(support.clampedPage(page, size, 50, null)));
    }

    /** Returns paginated unreviewed user category corrections awaiting moderation. */
    @Operation(summary = "Get pending ML feedback queue", description = "Paginated list of unreviewed user category corrections awaiting moderation")
    @ApiResponse(responseCode = "200", description = "Pending ML feedback queue returned")
    @PreAuthorize("hasAnyRole('SUPPORT', 'ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/feedback/pending")
    public ResponseEntity<Page<AdminMlFeedbackItemDto>> getPendingMlFeedback(
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return support.noStoreOk(mlGovernanceService.getPendingFeedbackQueue(support.clampedPage(page, size, 50, null)));
    }

    /** Approves or dismisses a user category correction in the ML training queue. */
    @Operation(summary = "Review ML feedback", description = "Approve or dismiss a user correction in the training queue")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Feedback decision recorded"), @ApiResponse(responseCode = "400", description = "Invalid decision or feedback ID")})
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

    /** Executes real-time categorization inference on a test description in the admin sandbox. */
    @Operation(summary = "Test ML prediction sandbox", description = "Executes real-time inference on a test description")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Prediction returned"), @ApiResponse(responseCode = "400", description = "Invalid test prediction request")})
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @PostMapping("/ml/test-prediction")
    public ResponseEntity<MlClassificationResponse> testMlPrediction(@Valid @RequestBody MlClassificationRequest request) {
        return support.noStoreOk(mlGovernanceService.testPrediction(request));
    }

    /** Returns ML retraining history, automated cron schedule status, benchmarks, and logs. */
    @Operation(summary = "Get ML Retraining Automation Logs & History", description = "Returns retraining history, automated cron schedule status, evaluation benchmarks, and logs")
    @ApiResponse(responseCode = "200", description = "Retraining logs returned")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPER_ADMIN')")
    @GetMapping("/ml/retrain/logs")
    public ResponseEntity<Map<String, Object>> getMlRetrainingLogs() {
        return support.noStoreOk(mlGovernanceService.getRetrainingLogs());
    }

    /** Triggers the on-demand ML retraining evaluation pipeline with step-up PIN verification. */
    @Operation(summary = "Trigger on-demand ML retraining", description = "Executes model retraining evaluation pipeline. Requires SUPER_ADMIN and valid step-up PIN.")
    @ApiResponses({@ApiResponse(responseCode = "200", description = "Retraining outcome returned"), @ApiResponse(responseCode = "400", description = "Invalid step-up PIN"), @ApiResponse(responseCode = "403", description = "Requires SUPER_ADMIN role")})
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @RateLimited(key = "admin-ml-retrain", maxRequests = 3, windowSeconds = 300, message = "Too many ML retraining requests. Please try again in %d seconds.")
    @PostMapping("/ml/retrain/trigger")
    public ResponseEntity<Map<String, Object>> triggerMlRetraining(
            @Valid @RequestBody(required = false) AdminStepUpPinRequest body,
            @AuthenticationPrincipal CustomUserDetails principal, HttpServletRequest httpRequest) {
        AdminRequestContext ctx = support.extractContext(principal, httpRequest);
        String pin = body != null ? body.stepUpPin() : null;
        return support.noStoreOk(mlGovernanceService.triggerRetraining(
                pin, ctx.actor(), ctx.clientIp(), ctx.userAgent()));
    }
}
