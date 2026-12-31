package com.example.expensetracker.domain.admin.api;

import com.example.expensetracker.domain.admin.dto.ops.AdminAuditLogDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminBroadcastResultDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminLogEntryDto;
import com.example.expensetracker.domain.admin.dto.ml.AdminMlStatsDto;
import com.example.expensetracker.domain.admin.dto.user.AdminPermissionsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminSummaryMetricsDto;
import com.example.expensetracker.domain.admin.dto.ops.AdminTelemetryDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDetailDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.dto.ops.AdminVolumeTrendDto;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminDataService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.admin.service.ml.AdminMlGovernanceService;
import com.example.expensetracker.domain.admin.service.ops.AdminNotificationBroadcastService;
import com.example.expensetracker.domain.admin.service.ops.AdminResilienceService;
import com.example.expensetracker.domain.admin.service.ops.AdminSystemOpsService;
import com.example.expensetracker.domain.admin.service.users.AdminUserService;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.ip.ClientIpResolver;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.OutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest({AdminController.class, AdminMlAndAuditController.class, AdminOpsAndDataController.class})
@AutoConfigureMockMvc(addFilters = false)
class AdminControllerTest {

    private static final String PIN_BODY = "{\"stepUpPin\":\"123456\"}";

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired MockMvc mockMvc;
    private final ObjectMapper objectMapper = JsonMapper.builder().build();

    @MockitoBean AdminMetricsService metricsService;
    @MockitoBean AdminUserService adminUserService;
    @MockitoBean AdminAuditService auditService;
    @MockitoBean AdminResilienceService resilienceService;
    @MockitoBean AdminMlGovernanceService mlGovernanceService;
    @MockitoBean AdminNotificationBroadcastService broadcastService;
    @MockitoBean AdminSystemOpsService systemOpsService;
    @MockitoBean AdminDataService adminDataService;
    @MockitoBean ClientIpResolver clientIpResolver;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    private User adminUser;

    @BeforeEach
    void setUp() {
        adminUser = User.builder()
                .id(1L)
                .name("Super Admin")
                .username("superadmin")
                .email("admin@test.com")
                .role(Role.ROLE_SUPER_ADMIN)
                .enabled(true)
                .accountLocked(false)
                .build();

        CustomUserDetails userDetails = new CustomUserDetails(adminUser);
        UsernamePasswordAuthenticationToken auth =
                new UsernamePasswordAuthenticationToken(userDetails, null, userDetails.getAuthorities());
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    @Test
    void getMyPermissionsReturnsOk() throws Exception {
        AdminPermissionsDto perm = new AdminPermissionsDto(
                1L, "superadmin", "ROLE_SUPER_ADMIN", true, true, true, true, true, true, true, true
        );
        when(adminUserService.getPermissions(any())).thenReturn(perm);

        mockMvc.perform(get("/api/admin/me/permissions"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.canModifyRoles").value(true))
                .andExpect(jsonPath("$.canTriggerFailover").value(true));
    }

    @Test
    void getMyPermissionsReturnsUnauthorizedWhenPrincipalIsMissing() throws Exception {
        SecurityContextHolder.clearContext();

        mockMvc.perform(get("/api/admin/me/permissions"))
                .andExpect(status().isUnauthorized());

        verifyNoInteractions(adminUserService);
    }

    @Test
    void getSummaryMetricsReturnsOk() throws Exception {
        AdminSummaryMetricsDto dto = new AdminSummaryMetricsDto(
                100, 2, 500, new BigDecimal("12500.00"), new BigDecimal("25000.00"),
                98, "HEALTHY", "H2", true, LocalDateTime.now()
        );
        when(metricsService.getSummaryMetrics()).thenReturn(dto);

        mockMvc.perform(get("/api/admin/metrics/summary"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalUsers").value(100))
                .andExpect(jsonPath("$.lockedUsers").value(2))
                .andExpect(jsonPath("$.dbStatus").value("HEALTHY"));
    }

    @Test
    void purgeMetricsCacheRefreshesAndRecordsAudit() throws Exception {
        AdminSummaryMetricsDto dto = new AdminSummaryMetricsDto(
                100, 2, 500, new BigDecimal("12500.00"), new BigDecimal("25000.00"),
                98, "HEALTHY", "H2", true, LocalDateTime.now()
        );
        when(metricsService.getSummaryMetrics()).thenReturn(dto);

        mockMvc.perform(post("/api/admin/metrics/purge-cache"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalUsers").value(100));

        verify(metricsService).refreshMetrics();
        verify(auditService).recordAction(
                eq(1L), eq("superadmin"), eq("PURGE_METRICS_CACHE"), eq("SYSTEM"), eq("metrics"),
                anyString(), any(), any());
    }

    @Test
    void getVolumeTrendsReturnsOk() throws Exception {
        AdminVolumeTrendDto trend = new AdminVolumeTrendDto(
                LocalDate.now(), 100, 20, new BigDecimal("500.00"), new BigDecimal("1000.00")
        );
        when(metricsService.getVolumeTrends(anyInt())).thenReturn(List.of(trend));

        mockMvc.perform(get("/api/admin/metrics/trends").queryParam("days", "14"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].users").value(100))
                .andExpect(jsonPath("$[0].expenseCount").value(20));
    }

    @Test
    void getVolumeTrendsClampsOutOfRangeDays() throws Exception {
        when(metricsService.getVolumeTrends(anyInt())).thenReturn(List.of());

        mockMvc.perform(get("/api/admin/metrics/trends").queryParam("days", "999"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/metrics/trends").queryParam("days", "0"))
                .andExpect(status().isOk());

        verify(metricsService).getVolumeTrends(365);
        verify(metricsService).getVolumeTrends(1);
    }

    @Test
    void getUsersReturnsPaginatedList() throws Exception {
        AdminUserDto userDto = new AdminUserDto(
                2L, "John Doe", "johndoe", "john@example.com", "ROLE_USER",
                true, false, "INR", LocalDateTime.now(), 15
        );
        when(adminUserService.getUsers(any(), any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(userDto)));

        mockMvc.perform(get("/api/admin/users").queryParam("page", "0").queryParam("size", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].email").value("john@example.com"))
                .andExpect(jsonPath("$.content[0].role").value("ROLE_USER"));
    }

    @Test
    void getUserDetailsReturnsOk() throws Exception {
        AdminUserDetailDto detail = new AdminUserDetailDto(
                2L, "John Doe", "johndoe", "john@example.com", "ROLE_USER",
                true, false, 0, null, "INR", true, null,
                LocalDateTime.now(), 10, new BigDecimal("5000.00"), 2, new BigDecimal("10000.00"), 1
        );
        when(adminUserService.getUserDetails(eq(2L), eq(adminUser))).thenReturn(detail);

        mockMvc.perform(get("/api/admin/users/2/details"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.expenseCount").value(10))
                .andExpect(jsonPath("$.hasSecurityPin").value(true));
    }

    @Test
    void getUserDetailsForAnOutrankingAccountIsAnHttp403() throws Exception {
        when(adminUserService.getUserDetails(eq(2L), eq(adminUser)))
                .thenThrow(new ForbiddenException("You do not have permission to manage an account with the super admin role"));

        mockMvc.perform(get("/api/admin/users/2/details"))
                .andExpect(status().isForbidden());
    }

    @Test
    void resetPinLockoutReturnsOk() throws Exception {
        mockMvc.perform(post("/api/admin/users/2/reset-pin-lockout"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("User PIN lockout reset successfully"));
    }

    @Test
    void revokeSessionsReturnsNoContent() throws Exception {
        mockMvc.perform(post("/api/admin/users/2/revoke-sessions"))
                .andExpect(status().isNoContent());

        verify(adminUserService).revokeUserSessions(eq(2L), eq(adminUser), any(), any());
    }

    @Test
    void updateUserStatusReturnsOk() throws Exception {
        AdminUserStatusUpdateRequest req = new AdminUserStatusUpdateRequest(true, true, "Locked for security");
        AdminUserDto updated = new AdminUserDto(
                2L, "John Doe", "johndoe", "john@example.com", "ROLE_USER",
                true, true, "INR", LocalDateTime.now(), 15
        );
        when(adminUserService.updateUserStatus(eq(2L), any(), any(), any(), any()))
                .thenReturn(updated);

        mockMvc.perform(patch("/api/admin/users/2/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountLocked").value(true));
    }

    @Test
    void updateUserRoleReturnsOk() throws Exception {
        AdminUserRoleUpdateRequest req = new AdminUserRoleUpdateRequest(Role.ROLE_ADMIN, "123456", "Promotion");
        AdminUserDto updated = new AdminUserDto(
                2L, "John Doe", "johndoe", "john@example.com", "ROLE_ADMIN",
                true, false, "INR", LocalDateTime.now(), 15
        );
        when(adminUserService.updateUserRole(eq(2L), any(), any(), any(), any()))
                .thenReturn(updated);

        mockMvc.perform(post("/api/admin/users/2/role")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ROLE_ADMIN"));
    }

    @Test
    void roleChangeByANonSuperAdminIsAnHttp403NotA400() throws Exception {
        AdminUserRoleUpdateRequest req = new AdminUserRoleUpdateRequest(Role.ROLE_ADMIN, "123456", "Promotion");
        when(adminUserService.updateUserRole(eq(2L), any(), any(), any(), any()))
                .thenThrow(new ForbiddenException(
                        "Only a Super Administrator is authorized to modify user roles"));

        mockMvc.perform(post("/api/admin/users/2/role")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.message").value("Only a Super Administrator is authorized to modify user roles"));
    }

    @Test
    void getAuditLogsReturnsPaginatedList() throws Exception {
        AdminAuditLogDto logDto = new AdminAuditLogDto(
                1L, 1L, "superadmin", "UPDATE_USER_STATUS", "USER", "2",
                "locked: false -> true", "127.0.0.1", "Mozilla/5.0", LocalDateTime.now()
        );
        when(auditService.getAuditLogs(any(), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(logDto)));

        mockMvc.perform(get("/api/admin/audit-logs"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.content[0].action").value("UPDATE_USER_STATUS"))
                .andExpect(jsonPath("$.content[0].actorUsername").value("superadmin"));
    }

    @Test
    void exportAuditLogsCsvReturnsAttachmentWithNoStoreAndAuditTrail() throws Exception {
        when(systemOpsService.exportAuditLogsCsv()).thenReturn("ID,Timestamp,Actor\n1,now,admin\n");

        mockMvc.perform(get("/api/admin/audit-logs/export"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("attachment; filename=")))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType("text/csv"));

        verify(auditService).recordAction(
                eq(1L), eq("superadmin"), eq("EXPORT_AUDIT_LOGS_CSV"), eq("SYSTEM"), eq("audit_logs"),
                anyString(), any(), any());
    }

    @Test
    void getMlStatsReturnsOk() throws Exception {
        AdminMlStatsDto stats = new AdminMlStatsDto(50, 10, 40, "v2", 0.94, "ONLINE");
        when(mlGovernanceService.getModelStats()).thenReturn(stats);

        mockMvc.perform(get("/api/admin/ml/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.activeModelVersion").value("v2"));
    }

    @Test
    void reviewMlFeedbackAcceptsValidDecisionAndRejectsBlankDecision() throws Exception {
        mockMvc.perform(post("/api/admin/ml/feedback/7/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"APPROVED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Feedback marked as approved"));

        verify(mlGovernanceService).reviewFeedback(eq(7L), eq("APPROVED"), eq(adminUser), any(), any());

        mockMvc.perform(post("/api/admin/ml/feedback/7/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"decision\":\"   \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void triggerMlRetrainingForwardsStepUpPin() throws Exception {
        when(mlGovernanceService.triggerRetraining(eq("123456"), eq(adminUser), any(), any()))
                .thenReturn(Map.of("status", "TRIGGERED"));

        mockMvc.perform(post("/api/admin/ml/retrain/trigger")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PIN_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("TRIGGERED"));
    }

    @Test
    void broadcastAnnouncementReturnsOk() throws Exception {
        AdminBroadcastRequest req = new AdminBroadcastRequest("Title", "Message", "ALL", "/dashboard", "123456");
        AdminBroadcastResultDto result = new AdminBroadcastResultDto(100, 98, 2, "COMPLETED");
        when(broadcastService.broadcastAnnouncement(any(), any(), any(), any())).thenReturn(result);

        mockMvc.perform(post("/api/admin/notifications/broadcast")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.successCount").value(98));
    }

    @Test
    void getTelemetryReturnsOk() throws Exception {
        AdminTelemetryDto telemetry = new AdminTelemetryDto(
                "21", 3600, 128, 512, 8, 24, true, "H2", "jdbc:h2:mem", 2, 8, 10, 50
        );
        when(systemOpsService.getTelemetry()).thenReturn(telemetry);

        mockMvc.perform(get("/api/admin/system/telemetry"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.virtualThreadsEnabled").value(true));
    }

    @Test
    void getApplicationLogsReturnsOk() throws Exception {
        when(systemOpsService.getApplicationLogs(50, "INFO", null))
                .thenReturn(List.of(new AdminLogEntryDto("2026-10-22T22:00:00Z", "INFO", "main", "TestLogger", "System online")));

        mockMvc.perform(get("/api/admin/system/logs")
                        .param("lines", "50")
                        .param("level", "INFO"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$[0].message").value("System online"));
    }

    @Test
    void getApplicationLogsClampsOutOfRangeLines() throws Exception {
        when(systemOpsService.getApplicationLogs(anyInt(), anyString(), any())).thenReturn(List.of());

        mockMvc.perform(get("/api/admin/system/logs").param("lines", "5000"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/admin/system/logs").param("lines", "-5"))
                .andExpect(status().isOk());

        verify(systemOpsService).getApplicationLogs(1000, "ALL", null);
        verify(systemOpsService).getApplicationLogs(1, "ALL", null);
    }

    @Test
    void purgeCacheReturnsOk() throws Exception {
        mockMvc.perform(post("/api/admin/system/cache/purge"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Metrics and query cache purged successfully."));

        verify(systemOpsService).purgeCaches(eq(adminUser), any(), any());
    }

    @Test
    void deleteUserTakesTheStepUpPinFromTheHeaderNotTheUrl() throws Exception {
        mockMvc.perform(delete("/api/admin/users/2").header("X-Step-Up-Pin", "123456"))
                .andExpect(status().isOk());

        verify(adminUserService).deleteUser(eq(2L), eq("123456"), any(), any(), any());
    }

    @Test
    void deleteUserWithoutThePinHeaderIsRejected() throws Exception {
        mockMvc.perform(delete("/api/admin/users/2").queryParam("stepUpPin", "123456"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(adminUserService);
    }

    @Test
    void getAllExpensesReturnsPaginatedList() throws Exception {
        when(adminDataService.getAllExpenses(any(), any())).thenReturn(new PageImpl<>(List.of()));

        mockMvc.perform(get("/api/admin/expenses"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.content").isArray());
    }

    @Test
    void getAllIncomesReturnsPaginatedListWithNoStore() throws Exception {
        when(adminDataService.getAllIncomes(any(), any())).thenReturn(new PageImpl<>(List.of()));

        mockMvc.perform(get("/api/admin/incomes"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.content").isArray());
    }

    @Test
    void exportPlatformLedgerJsonStreamsDump() throws Exception {
        doAnswer(invocation -> {
            OutputStream out = invocation.getArgument(0);
            out.write("{\"totalUsers\":12}".getBytes(StandardCharsets.UTF_8));
            return null;
        }).when(adminDataService).writePlatformLedger(any());

        mockMvc.perform(post("/api/admin/database/export/json")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PIN_BODY))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentTypeCompatibleWith("application/json"))
                .andExpect(jsonPath("$.totalUsers").value(12));

        verify(adminDataService).authorizeBulkExport(
                any(), eq("123456"), eq("EXPORT_PLATFORM_LEDGER"), any(), any());
    }

    @Test
    void exportPlatformLedgerJsonIsNoLongerReachableWithGet() throws Exception {
        mockMvc.perform(get("/api/admin/database/export/json"))
                .andExpect(status().isMethodNotAllowed());
    }

    @Test
    void exportPlatformLedgerJsonWritesNothingWhenAuthorisationFails() throws Exception {
        doThrow(new BadRequestException("Invalid security PIN"))
                .when(adminDataService).authorizeBulkExport(any(), any(), any(), any(), any());

        mockMvc.perform(post("/api/admin/database/export/json")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().is4xxClientError());

        verify(adminDataService, never()).writePlatformLedger(any());
    }

    @Test
    void downloadDatabaseSnapshotStreamsSqliteFileAndDeletesIt() throws Exception {
        Path temp = Files.createTempFile("et_snapshot_test_", ".sqlite");
        Files.writeString(temp, "SQLite format 3");
        when(adminDataService.createSqliteSnapshotFile()).thenReturn(temp);

        MvcResult started = mockMvc.perform(
                        post("/api/admin/database/snapshot/download")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(PIN_BODY))
                .andExpect(request().asyncStarted())
                .andReturn();

        mockMvc.perform(asyncDispatch(started))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, containsString("expense_tracker_snapshot.sqlite")))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType("application/x-sqlite3"))
                .andExpect(content().string("SQLite format 3"));

        assertFalse(Files.exists(temp),
                "the temporary snapshot must be removed once it has been sent");
        verify(adminDataService).authorizeBulkExport(
                any(), eq("123456"), eq("EXPORT_DATABASE_SNAPSHOT"), any(), any());
    }

    @Test
    void downloadDatabaseSnapshotIsNoLongerReachableWithGet() throws Exception {
        mockMvc.perform(get("/api/admin/database/snapshot/download"))
                .andExpect(status().isMethodNotAllowed());
    }

    @Test
    void triggerDatabaseSnapshotRequiresAndForwardsThePin() throws Exception {
        when(resilienceService.triggerSnapshotBackup(any(), eq("123456"), any(), any())).thenReturn(true);

        mockMvc.perform(post("/api/admin/database/snapshot/trigger")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PIN_BODY))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }
}
