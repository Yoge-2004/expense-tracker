package com.example.expensetracker.system;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Full-Stack Backend System & Security Lifecycle Integration Tests.
 * Exercises the live Spring Security filter chain, JWT validation, multi-tenant IDOR
 * boundaries, immediate session revocation (tokensValidAfter), 16-flag admin RBAC,
 * DTO contract validation, and concurrent HTTP load against the real H2 database.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class BackendSystemLifecycleIntegrationTest {

    private static final Pattern ID_PATTERN = Pattern.compile("\"id\"\\s*:\\s*(\\d+)");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtService jwtService;

    private User tenantA;
    private User tenantB;
    private User supportUser;
    private User superAdmin;

    private String tokenA;
    private String tokenB;
    private String supportToken;
    private String superAdminToken;

    @BeforeEach
    void setUp() {
        long ts = System.nanoTime();
        tenantA = userRepository.save(User.builder()
                .name("Tenant Alpha")
                .username("alpha_" + ts)
                .email("alpha_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());
        tenantB = userRepository.save(User.builder()
                .name("Tenant Beta")
                .username("beta_" + ts)
                .email("beta_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());
        supportUser = userRepository.save(User.builder()
                .name("Support Agent")
                .username("sup_" + ts)
                .email("sup_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_SUPPORT)
                .enabled(true)
                .build());
        superAdmin = userRepository.save(User.builder()
                .name("Root SuperAdmin")
                .username("root_" + ts)
                .email("root_" + ts + "@test.com")
                .password("Password123!")
                .role(Role.ROLE_SUPER_ADMIN)
                .enabled(true)
                .build());

        tokenA = jwtService.generateToken(tenantA.getId(), tenantA.getEmail());
        tokenB = jwtService.generateToken(tenantB.getId(), tenantB.getEmail());
        supportToken = jwtService.generateToken(supportUser.getId(), supportUser.getEmail());
        superAdminToken = jwtService.generateToken(superAdmin.getId(), superAdmin.getEmail());
    }

    @Test
    @DisplayName("System security rejects missing, malformed, and tampered JWTs across user and admin routes")
    void unauthenticatedAndTamperedTokensAreRejected() throws Exception {
        String tampered = tokenA.substring(0, tokenA.length() - 1) + (tokenA.endsWith("A") ? "B" : "A");

        mockMvc.perform(get("/api/expenses/user/" + tenantA.getId())).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/expenses/user/" + tenantA.getId()).header("Authorization", "Bearer not.a.jwt"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/expenses/user/" + tenantA.getId()).header("Authorization", "Bearer " + tampered))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/users")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/me/permissions")).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Full expense lifecycle enforces cross-tenant IDOR isolation and rejects invalid amounts")
    void multiTenantExpenseLifecycleAndIdorIsolation() throws Exception {
        // Reject negative expense amount at Bean Validation layer
        mockMvc.perform(post("/api/expenses/user/" + tenantA.getId())
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":-50.00,\"description\":\"Invalid\",\"expenseDate\":\"2026-12-20\"}"))
                .andExpect(status().isBadRequest());

        // Tenant A creates a category first (categoryId is @NotNull on ExpenseRequest)
        MvcResult catRes = mockMvc.perform(post("/api/categories/user/" + tenantA.getId())
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Lifecycle Coffee\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        Matcher cm = ID_PATTERN.matcher(catRes.getResponse().getContentAsString());
        assertTrue(cm.find(), "Expected created category ID in response JSON");
        long categoryId = Long.parseLong(cm.group(1));

        // Tenant A creates a valid expense
        MvcResult createRes = mockMvc.perform(post("/api/expenses/user/" + tenantA.getId())
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":245.75,\"description\":\"Chennai Filter Coffee\",\"expenseDate\":\"2026-12-20\",\"categoryId\":" + categoryId + "}"))
                .andExpect(status().isCreated())
                .andReturn();

        Matcher m = ID_PATTERN.matcher(createRes.getResponse().getContentAsString());
        assertTrue(m.find(), "Expected created expense ID in response JSON");
        long expenseId = Long.parseLong(m.group(1));

        // Tenant B MUST NOT read Tenant A's ledger or delete Tenant A's expense (IDOR guards)
        mockMvc.perform(get("/api/expenses/user/" + tenantA.getId())
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isForbidden());

        int delCrossPathStatus = mockMvc.perform(delete("/api/expenses/" + expenseId + "/user/" + tenantA.getId())
                        .header("Authorization", "Bearer " + tokenB))
                .andReturn().getResponse().getStatus();
        assertTrue(delCrossPathStatus == 403 || delCrossPathStatus == 404,
                "IDOR breach! Tenant B got HTTP " + delCrossPathStatus + " deleting Tenant A's expense");

        int delOwnPathStatus = mockMvc.perform(delete("/api/expenses/" + expenseId + "/user/" + tenantB.getId())
                        .header("Authorization", "Bearer " + tokenB))
                .andReturn().getResponse().getStatus();
        assertTrue(delOwnPathStatus == 400 || delOwnPathStatus == 403 || delOwnPathStatus == 404,
                "IDOR breach! Tenant B got HTTP " + delOwnPathStatus + " deleting Tenant A's expense via own userId");

        // Tenant A still owns and can delete their own expense
        mockMvc.perform(delete("/api/expenses/" + expenseId + "/user/" + tenantA.getId())
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNoContent());
    }

    @Test
    @DisplayName("Admin revoke-sessions immediately invalidates active user JWT via tokensValidAfter")
    void adminSessionRevocationImmediatelyInvalidatesUserJwt() throws Exception {
        // Token A works before revocation
        mockMvc.perform(get("/api/expenses/user/" + tenantA.getId()).header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk());

        // Advance past JWT 1-second iat granularity so tokensValidAfter.truncatedTo(SECONDS) is strictly after iat
        Thread.sleep(1_100);

        // SuperAdmin revokes Tenant A's active sessions
        mockMvc.perform(post("/api/admin/users/" + tenantA.getId() + "/revoke-sessions")
                        .header("Authorization", "Bearer " + superAdminToken))
                .andExpect(status().is2xxSuccessful());

        // Previously valid Token A MUST be rejected immediately with 401
        mockMvc.perform(get("/api/expenses/user/" + tenantA.getId()).header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Admin RBAC matrix exposes exact support permissions and blocks privilege escalation & bad enums")
    void adminRbacMatrixAndDtoContractEnforcement() throws Exception {
        // Support gets exact limited capability matrix
        mockMvc.perform(get("/api/admin/me/permissions").header("Authorization", "Bearer " + supportToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ROLE_SUPPORT"))
                .andExpect(jsonPath("$.canUnlockSecurityPin").value(true))
                .andExpect(jsonPath("$.canModifyRoles").value(false))
                .andExpect(jsonPath("$.canBroadcastNotifications").value(false))
                .andExpect(jsonPath("$.canDeleteUsers").value(false));

        // Support is forbidden from broadcasting
        mockMvc.perform(post("/api/admin/notifications/broadcast")
                        .header("Authorization", "Bearer " + supportToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Test\",\"body\":\"Body\",\"targetAudience\":\"ALL\",\"route\":\"/dashboard\"}"))
                .andExpect(status().isForbidden());

        // Invalid role enum without ROLE_ prefix must return 400 (contract regression guard)
        mockMvc.perform(post("/api/admin/users/" + tenantA.getId() + "/role")
                        .header("Authorization", "Bearer " + superAdminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"role\":\"ADMIN\",\"reason\":\"test\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Live Spring Security + JPA stack handles 80 concurrent mixed HTTP requests with zero 500s")
    void concurrentSystemHttpLoadBurst() throws Exception {
        int threads = 8;
        int requestsPerThread = 10;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);
        AtomicInteger serverErrors = new AtomicInteger(0);
        AtomicInteger mismatches = new AtomicInteger(0);

        for (int t = 0; t < threads; t++) {
            final int tid = t;
            pool.submit(() -> {
                try {
                    start.await();
                    for (int i = 0; i < requestsPerThread; i++) {
                        int mod = (tid + i) % 3;
                        int status;
                        int expected;
                        if (mod == 0) {
                            status = mockMvc.perform(get("/api/expenses/user/" + tenantB.getId())
                                            .header("Authorization", "Bearer " + tokenB))
                                    .andReturn().getResponse().getStatus();
                            expected = 200;
                        } else if (mod == 1) {
                            status = mockMvc.perform(get("/api/admin/me/permissions")
                                            .header("Authorization", "Bearer " + superAdminToken))
                                    .andReturn().getResponse().getStatus();
                            expected = 200;
                        } else {
                            status = mockMvc.perform(get("/api/admin/users")
                                            .header("Authorization", "Bearer " + tokenB))
                                    .andReturn().getResponse().getStatus();
                            expected = 403;
                        }
                        if (status >= 500) {
                            serverErrors.incrementAndGet();
                        }
                        if (status != expected) {
                            mismatches.incrementAndGet();
                        }
                    }
                } catch (Throwable ex) {
                    serverErrors.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }

        start.countDown();
        assertTrue(done.await(30, TimeUnit.SECONDS), "Concurrent HTTP load burst timed out");
        pool.shutdown();

        assertEquals(0, serverErrors.get(), "Server 5xx or exceptions occurred under concurrent load");
        assertEquals(0, mismatches.get(), "Unexpected HTTP status codes under concurrent load");
    }
}
