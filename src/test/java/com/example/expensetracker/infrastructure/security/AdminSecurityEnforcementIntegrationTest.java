package com.example.expensetracker.infrastructure.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MvcResult;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;



/**
 * Real Spring Security & RBAC slice test verifying the LIVE filter chain and method security.
 * Unlike controller unit tests that disable filters (addFilters = false), this test proves
 * that unauthorized access is strictly blocked at the HTTP and role level.
 */
@SpringBootTest
@AutoConfigureMockMvc // FILTERS ARE ACTIVELY RUNNING
@ActiveProfiles("test")
class AdminSecurityEnforcementIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private User regularUser;
    private User supportUser;
    private User adminUser;
    private User superAdminUser;

    private String regularUserToken;
    private String supportToken;
    private String adminToken;
    private String superAdminToken;

    @BeforeEach
    void setUp() {
        long ts = System.currentTimeMillis();

        regularUser = userRepository.save(User.builder()
                .name("Regular Joe")
                .username("regular_" + ts)
                .email("regular_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());

        supportUser = userRepository.save(User.builder()
                .name("Support Sam")
                .username("support_" + ts)
                .email("support_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_SUPPORT)
                .enabled(true)
                .build());

        adminUser = userRepository.save(User.builder()
                .name("Admin Smith")
                .username("admin_" + ts)
                .email("admin_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_ADMIN)
                .enabled(true)
                .build());

        superAdminUser = userRepository.save(User.builder()
                .name("Super Admin Boss")
                .username("superadmin_" + ts)
                .email("superadmin_" + ts + "@test.com")
                .password("Password123!")
                .securityPinHash(passwordEncoder.encode("123456"))
                .role(Role.ROLE_SUPER_ADMIN)
                .enabled(true)
                .build());

        regularUserToken = jwtService.generateToken(regularUser.getEmail());
        supportToken = jwtService.generateToken(supportUser.getEmail());
        adminToken = jwtService.generateToken(adminUser.getEmail());
        superAdminToken = jwtService.generateToken(superAdminUser.getEmail());
    }

    @Test
    @DisplayName("Unauthenticated request to /api/admin/metrics/summary yields 401 Unauthorized")
    void unauthenticatedAdminAccess_returns401() throws Exception {
        mockMvc.perform(get("/api/admin/metrics/summary"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("ROLE_USER calling /api/admin/metrics/summary yields 403 Forbidden")
    void regularUserAdminAccess_returns403() throws Exception {
        mockMvc.perform(get("/api/admin/metrics/summary")
                        .header("Authorization", "Bearer " + regularUserToken))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("ROLE_SUPPORT can view metrics/users but is blocked from ops telemetry & audit logs")
    void supportRoleScope_enforced() throws Exception {
        mockMvc.perform(get("/api/admin/metrics/summary")
                        .header("Authorization", "Bearer " + supportToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/admin/users")
                        .header("Authorization", "Bearer " + supportToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/admin/system/telemetry")
                        .header("Authorization", "Bearer " + supportToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/audit-logs")
                        .header("Authorization", "Bearer " + supportToken))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("ROLE_ADMIN calling /api/admin/metrics/summary and /system/telemetry yields 200 OK")
    void adminUserAdminAccess_returns200() throws Exception {
        mockMvc.perform(get("/api/admin/metrics/summary")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/admin/system/telemetry")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("ROLE_ADMIN attempting SUPER_ADMIN actions (roles, create user, broadcast, export, expenses, retrain) yields 403 Forbidden")
    void adminCannotExecuteSuperAdminGovernanceActions() throws Exception {
        String rolePayload = """
                {
                    "newRole": "ROLE_ADMIN",
                    "reason": "Privilege escalation attempt",
                    "stepUpPin": "123456"
                }
                """;
        mockMvc.perform(post("/api/admin/users/" + regularUser.getId() + "/role")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rolePayload))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/admin/users")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/admin/notifications/broadcast")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/admin/ml/retrain/trigger")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"stepUpPin\":\"123456\"}"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/audit-logs/export")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/expenses")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/expenses")
                        .header("Authorization", "Bearer " + superAdminToken))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Unauthenticated request with malformed or bogus token yields 401 Unauthorized")
    void malformedToken_returns401() throws Exception {
        mockMvc.perform(get("/api/admin/metrics/summary")
                        .header("Authorization", "Bearer this.is.a.fake.jwt.token"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("SUPER_ADMIN SQLite snapshot download completes ASYNC dispatch without AuthorizationDeniedException")
    void superAdminSnapshotDownload_completesAsyncDispatch() throws Exception {
        mockMvc.perform(post("/api/admin/database/snapshot/download")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"stepUpPin\":\"123456\"}"))
                .andExpect(status().isForbidden());

        MvcResult started = mockMvc.perform(post("/api/admin/database/snapshot/download")
                        .header("Authorization", "Bearer " + superAdminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"stepUpPin\":\"123456\"}"))
                .andExpect(request().asyncStarted())
                .andReturn();

        mockMvc.perform(asyncDispatch(started))
                .andExpect(status().isOk());
    }
}
