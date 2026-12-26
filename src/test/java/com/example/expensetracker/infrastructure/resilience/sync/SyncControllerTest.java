package com.example.expensetracker.infrastructure.resilience.sync;

import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.util.ReflectionTestUtils;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimiterService;




@WebMvcTest(controllers = SyncController.class)
@AutoConfigureMockMvc(addFilters = false)
class SyncControllerTest {
    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired MockMvc mockMvc;
    @Autowired SyncController controller;

    @MockitoBean FileDbSyncService syncService;
    @MockitoBean RateLimiterService rateLimiterService;
    // FIXED: @WebMvcTest scans Filter beans (like JwtAuthenticationFilter) but NOT @Service beans
    // (like JwtService and CustomUserDetailsService). The filter's constructor requires both,
    // which were missing from the context -> "bean could not be found" -> 9 test errors.
    // Adding MockitoBean mocks satisfies both dependencies. Since addFilters=false, the filter
    // never actually runs, so no methods need to be stubbed on the mocks.
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(controller, "syncSecretKey", "sync-secret");
        when(rateLimiterService.tryAcquire(anyString(), anyInt(), any(Duration.class))).thenReturn(true);
        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void fileToDbRejectsMissingTokenAndUnauthenticatedSession() throws Exception {
        mockMvc.perform(post("/api/sync/file-to-db").with(request -> {
                    request.setRemoteAddr("10.0.0.1");
                    return request;
                }))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value("error"))
                .andExpect(jsonPath("$.message")
                        .value("Unauthorized: valid X-Sync-Token required for sync operations."));

        verify(syncService, never()).syncFileToDb();
    }

    @Test
    void fileToDbAcceptsConstantTimeValidatedSyncToken() throws Exception {
        when(syncService.syncFileToDb()).thenReturn(Map.of("status", "success", "imported", 4));

        mockMvc.perform(post("/api/sync/file-to-db")
                        .header("X-Sync-Token", "sync-secret")
                        .with(request -> {
                            request.setRemoteAddr("10.0.0.2");
                            return request;
                        }))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("success"))
                .andExpect(jsonPath("$.imported").value(4));

        verify(syncService).syncFileToDb();
        verify(rateLimiterService).tryAcquire(eq("sync:10.0.0.2"), eq(15), any(Duration.class));
    }

    @Test
    void fileToDbRejectsAuthenticatedSessionWithoutSyncToken() throws Exception {
        // SECURITY FIX: previously an authenticated session was accepted as authorization for
        // global sync/backup operations. That was an IDOR / privilege-escalation issue because
        // those operations affect ALL users' data. Now only a valid X-Sync-Token is accepted.
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("jane@example.com", null, List.of()));

        mockMvc.perform(post("/api/sync/file-to-db").with(request -> {
                    request.setRemoteAddr("10.0.0.3");
                    return request;
                }))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value("error"));

        verify(syncService, never()).syncFileToDb();
    }

    @Test
    void dbToFileAcceptsSyncTokenAndReturnsServiceResult() throws Exception {
        when(syncService.syncDbToFile()).thenReturn(Map.of("status", "success", "exported", 9));

        mockMvc.perform(post("/api/sync/db-to-file")
                        .header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exported").value(9));

        verify(syncService).syncDbToFile();
    }

    @Test
    void hfPushRequiresSyncTokenEvenWhenSessionIsAuthenticated() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("jane@example.com", null, List.of()));

        mockMvc.perform(post("/api/sync/push-to-hf"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message")
                        .value("Unauthorized: valid X-Sync-Token required for Hugging Face backup operations."));

        verifyNoInteractions(syncService);
    }

    @Test
    void hfPushAcceptsAdministratorSessionWithoutSyncToken() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("admin@example.com", null,
                        List.of(new SimpleGrantedAuthority("ROLE_SUPER_ADMIN"))));

        when(syncService.pushJsonBackupToHuggingFace()).thenReturn(Map.of("status", "success", "pushed", true));

        mockMvc.perform(post("/api/sync/push-to-hf"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pushed").value(true));

        verify(syncService).pushJsonBackupToHuggingFace();
    }

    @Test
    void hfPushRejectsStandardAdminSessionWithoutSyncToken() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("opsadmin@example.com", null,
                        List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));

        mockMvc.perform(post("/api/sync/push-to-hf"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value("error"));

        verifyNoInteractions(syncService);
    }

    @Test
    void hfPushRunsExactlyOneBackup() throws Exception {
        when(syncService.pushJsonBackupToHuggingFace()).thenReturn(Map.of("status", "success", "pushed", true));

        mockMvc.perform(post("/api/sync/push-to-hf").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pushed").value(true));

        // syncDbToFile() and pushJsonBackupToHuggingFace() both export the whole database; one is enough.
        verify(syncService, never()).syncDbToFile();
        verify(syncService, times(1)).pushJsonBackupToHuggingFace();
    }

    @Test
    void hfPullTriggersFileToDbOnlyAfterSuccessfulDownload() throws Exception {
        when(syncService.downloadJsonBackupFromHuggingFace())
                .thenReturn(Map.of("status", "success", "downloaded", true));

        mockMvc.perform(post("/api/sync/pull-from-hf").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("success"));

        var inOrder = inOrder(syncService);
        inOrder.verify(syncService).downloadJsonBackupFromHuggingFace();
        inOrder.verify(syncService).syncFileToDb();
    }

    @Test
    void hfPullDoesNotImportWhenDownloadFails() throws Exception {
        when(syncService.downloadJsonBackupFromHuggingFace())
                .thenReturn(Map.of("status", "error", "message", "backup unavailable"));

        mockMvc.perform(post("/api/sync/pull-from-hf").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.status").value("error"))
                .andExpect(jsonPath("$.message").value("backup unavailable"));

        verify(syncService).downloadJsonBackupFromHuggingFace();
        verify(syncService, never()).syncFileToDb();
    }

    @Test
    void rateLimitBlocksSyncBeforeServiceInvocation() throws Exception {
        when(rateLimiterService.tryAcquire(anyString(), anyInt(), any(Duration.class))).thenReturn(false);

        mockMvc.perform(post("/api/sync/file-to-db").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.status").value("error"));

        verifyNoInteractions(syncService);
    }

    // ── Loopback bypass hardening ─────────────────────────────────────────────

    @Test
    void loopbackWithoutTokenIsRejectedByDefault() throws Exception {
        // Default deployments (including every reverse-proxied one, where all
        // traffic arrives from 127.0.0.1) must require the sync token.
        mockMvc.perform(post("/api/sync/file-to-db").with(request -> {
                    request.setRemoteAddr("127.0.0.1");
                    return request;
                }))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value("error"));

        verify(syncService, never()).syncFileToDb();
    }

    @Test
    void loopbackBypassCanBeEnabledExplicitlyForLocalCron() throws Exception {
        ReflectionTestUtils.setField(controller, "loopbackBypassEnabled", true);
        when(syncService.syncFileToDb()).thenReturn(Map.of("status", "success"));

        mockMvc.perform(post("/api/sync/file-to-db").with(request -> {
                    request.setRemoteAddr("127.0.0.1");
                    return request;
                }))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("success"));

        verify(syncService).syncFileToDb();
    }

    @Test
    void loopbackBypassDoesNotApplyToProxiedRequests() throws Exception {
        // Behind nginx every request is socket-level loopback WITH forwarding
        // headers — exactly the shape that previously bypassed authentication.
        ReflectionTestUtils.setField(controller, "loopbackBypassEnabled", true);

        mockMvc.perform(post("/api/sync/file-to-db")
                        .header("X-Forwarded-For", "203.0.113.9")
                        .with(request -> {
                            request.setRemoteAddr("127.0.0.1");
                            return request;
                        }))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value("error"));

        verify(syncService, never()).syncFileToDb();
    }

    @Test
    void hfStatusRequiresSyncTokenOrAdministratorSession() throws Exception {
        mockMvc.perform(get("/api/sync/hf-status"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value("error"));

        verifyNoInteractions(syncService);
    }

    @Test
    void hfStatusIsServedForAValidSyncToken() throws Exception {
        when(syncService.getHuggingFaceStatus()).thenReturn(Map.of("configured", true));

        mockMvc.perform(get("/api/sync/hf-status").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured").value(true));
    }

    @Test
    void hfStatusIsServedForAnAdministratorSession() throws Exception {
        when(syncService.getHuggingFaceStatus()).thenReturn(Map.of("configured", true));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "admin@example.com", null, List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));

        mockMvc.perform(get("/api/sync/hf-status"))
                .andExpect(status().isOk());
    }

    @Test
    void hfStatusRejectsOrdinaryUserSession() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "jane@example.com", null, List.of(new SimpleGrantedAuthority("ROLE_USER"))));

        mockMvc.perform(get("/api/sync/hf-status"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void unauthorizedCallersCannotUseUpTheBucketTheCronNeeds() throws Exception {
        mockMvc.perform(post("/api/sync/file-to-db")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/sync/hf-status")).andExpect(status().isUnauthorized());

        verify(rateLimiterService, never()).tryAcquire(startsWith("sync:"), anyInt(), any(Duration.class));
        verify(rateLimiterService, never()).tryAcquire(startsWith("sync-status:"), anyInt(), any(Duration.class));
        verify(rateLimiterService, atLeastOnce()).tryAcquire(startsWith("sync-fail:"), eq(20), any(Duration.class));
    }

    @Test
    void noStoreAndNosniffHeadersReturnedOnSuccessAndUnauthorized() throws Exception {
        when(syncService.getHuggingFaceStatus()).thenReturn(Map.of("configured", true));

        mockMvc.perform(get("/api/sync/hf-status").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        mockMvc.perform(get("/api/sync/hf-status"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void rateLimitResponseIncludesRetryAfterAndNoStoreHeaders() throws Exception {
        when(rateLimiterService.tryAcquire(anyString(), anyInt(), any(Duration.class))).thenReturn(false);

        mockMvc.perform(post("/api/sync/file-to-db").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "60"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void hfPullReturnsServerErrorWhenPostDownloadFileToDbImportFails() throws Exception {
        when(syncService.downloadJsonBackupFromHuggingFace())
                .thenReturn(Map.of("status", "success", "downloaded", true));
        when(syncService.syncFileToDb())
                .thenReturn(Map.of("status", "error", "message", "import failed"));

        mockMvc.perform(post("/api/sync/pull-from-hf").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isInternalServerError())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.status").value("error"))
                .andExpect(jsonPath("$.message").value("import failed"));
    }

    @Test
    void nullServiceResultReturnsServerErrorInsteadOfNpe() throws Exception {
        when(syncService.syncFileToDb()).thenReturn(null);

        mockMvc.perform(post("/api/sync/file-to-db").header("X-Sync-Token", "sync-secret"))
                .andExpect(status().isInternalServerError())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.status").value("error"));
    }

    @Test
    void loopbackBypassRejectsCdnAndViaProxyHeaders() throws Exception {
        ReflectionTestUtils.setField(controller, "loopbackBypassEnabled", true);

        mockMvc.perform(post("/api/sync/file-to-db")
                        .header("CF-Connecting-IP", "198.51.100.4")
                        .with(request -> {
                            request.setRemoteAddr("127.0.0.1");
                            return request;
                        }))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/sync/file-to-db")
                        .header("Via", "1.1 varnish")
                        .with(request -> {
                            request.setRemoteAddr("127.0.0.1");
                            return request;
                        }))
                .andExpect(status().isUnauthorized());

        verify(syncService, never()).syncFileToDb();
    }
}
