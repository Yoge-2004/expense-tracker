package com.example.expensetracker.infrastructure.health;

import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.fallback.ResilientRoutingDataSource;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.lang.reflect.Method;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = HealthController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class HealthControllerTest {

    @MockitoBean FallbackRecoveryCoordinator fallbackRecoveryCoordinator;
    @MockitoBean BrowserSessionCookieService browserSessionCookieService;
    @Autowired private MockMvc mockMvc;
    @MockitoBean private JdbcTemplate jdbcTemplate;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;

    @Test
    @DisplayName("GET /api/health returns 200 UP with PRIMARY mode and no-store headers")
    void testGetHealth_DatabaseUp() throws Exception {
        when(jdbcTemplate.queryForObject(eq("SELECT 1"), eq(Integer.class))).thenReturn(1);

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.database").value("UP"))
                .andExpect(jsonPath("$.databaseMode").value("PRIMARY"))
                .andExpect(jsonPath("$.uptimeMs").isNumber())
                .andExpect(jsonPath("$.memory").isMap())
                .andExpect(jsonPath("$.memory.totalMemoryBytes").isNumber());
    }

    @Test
    @DisplayName("GET /api/health returns 503 DOWN with no-store headers when database is unreachable")
    void testGetHealth_DatabaseDown() throws Exception {
        when(jdbcTemplate.queryForObject(eq("SELECT 1"), eq(Integer.class)))
                .thenThrow(new DataAccessException("Connection refused") {});

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.status").value("DOWN"))
                .andExpect(jsonPath("$.database").value("DOWN"))
                .andExpect(jsonPath("$.message").value("Database service is unavailable."));
    }

    @Test
    @DisplayName("GET /api/health returns 503 DOWN when query result is null")
    void testGetHealth_QueryReturnsNull() throws Exception {
        when(jdbcTemplate.queryForObject(eq("SELECT 1"), eq(Integer.class))).thenReturn(null);

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.status").value("DOWN"))
                .andExpect(jsonPath("$.database").value("DOWN"));
    }

    @Test
    @DisplayName("GET /api/health reports FALLBACK mode warning when FallbackRecoveryCoordinator is active")
    void testGetHealth_FallbackModeActive() throws Exception {
        when(jdbcTemplate.queryForObject(eq("SELECT 1"), eq(Integer.class))).thenReturn(1);
        when(fallbackRecoveryCoordinator.isActive()).thenReturn(true);
        when(fallbackRecoveryCoordinator.mode()).thenReturn(ResilientRoutingDataSource.Mode.FALLBACK);

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.databaseMode").value("FALLBACK"))
                .andExpect(jsonPath("$.warning").exists())
                .andExpect(jsonPath("$.message").exists());
    }

    @Test
    @DisplayName("GET /api/health/live returns 200 UP with timestamp and no-store headers")
    void testLiveness_returnsUp() throws Exception {
        mockMvc.perform(get("/api/health/live"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.timestamp").isNumber());
    }

    @Test
    @DisplayName("GET /api/health/ready mirrors database readiness with no-store headers")
    void testReadiness_mirrorsDatabaseHealth() throws Exception {
        when(jdbcTemplate.queryForObject(eq("SELECT 1"), eq(Integer.class))).thenReturn(1);

        mockMvc.perform(get("/api/health/ready"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.status").value("UP"));

        when(jdbcTemplate.queryForObject(eq("SELECT 1"), eq(Integer.class))).thenReturn(0);
        mockMvc.perform(get("/api/health/ready"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value("DOWN"));
    }

    @Test
    @DisplayName("GET /api/health/architecture returns coarsened stack metadata with no-store headers")
    void testArchitecture_returnsCoarsenedVersions() throws Exception {
        mockMvc.perform(get("/api/health/architecture"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.springBootVersion").isString())
                .andExpect(jsonPath("$.springVersion").isString())
                .andExpect(jsonPath("$.javaVersion", not(containsString("+"))))
                .andExpect(jsonPath("$.javaMajor").isString())
                .andExpect(jsonPath("$.backendStack").isString())
                .andExpect(jsonPath("$.virtualThreads").value(true));
    }

    @Test
    @DisplayName("Direct 1-arg constructor defaults databaseMode to PRIMARY without false fallback warning")
    void testDirectConstructor_defaultsDatabaseModeToPrimary() {
        JdbcTemplate directJdbc = mock(JdbcTemplate.class);
        when(directJdbc.queryForObject("SELECT 1", Integer.class)).thenReturn(1);

        HealthController controller = new HealthController(directJdbc);
        ResponseEntity<Map<String, Object>> response = controller.getHealth();

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals("PRIMARY", response.getBody().get("databaseMode"));
        assertFalse(response.getBody().containsKey("warning"));
    }

    @Test
    @DisplayName("DB-backed and architecture health endpoints declare @RateLimited annotations")
    void endpoints_declareRateLimitedAnnotations() throws Exception {
        assertRateLimit(HealthController.class.getMethod("getHealth"), "health-check", 60, 60);
        assertRateLimit(HealthController.class.getMethod("readiness"), "health-ready", 60, 60);
        assertRateLimit(HealthController.class.getMethod("getArchitecture"), "health-architecture", 30, 60);
    }

    private static void assertRateLimit(Method method, String expectedKey, int expectedMax, int expectedWindow) {
        RateLimited limit = method.getAnnotation(RateLimited.class);
        assertNotNull(limit, () -> "Missing @RateLimited on " + method.getName());
        assertEquals(expectedKey, limit.key());
        assertEquals(expectedMax, limit.maxRequests());
        assertEquals(expectedWindow, limit.windowSeconds());
    }
}
