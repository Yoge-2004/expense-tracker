package com.example.expensetracker.domain.loan.api;

import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import com.example.expensetracker.domain.loan.model.LoanType;
import com.example.expensetracker.domain.loan.service.LoanAdjustmentService;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.security.UserSecurity;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = LoanAdjustmentController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class LoanAdjustmentControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired MockMvc mockMvc;

    @MockitoBean LoanAdjustmentService loanAdjustmentService;
    @MockitoBean UserSecurity userSecurity;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    @Test
    @DisplayName("getLoansForUser returns list of loans and adjustments with no-store headers")
    void getLoansForUser_returnsList() throws Exception {
        LoanAdjustmentDto dto = new LoanAdjustmentDto(
                1L, "Rahul", LoanType.LENT, new BigDecimal("1200.00"),
                LocalDate.of(2026, 10, 15), null, "Dinner", false, null, null
        );

        when(loanAdjustmentService.getLoansForUser(7L)).thenReturn(List.of(dto));

        mockMvc.perform(get("/api/loans/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$[0].id").value(1))
                .andExpect(jsonPath("$[0].counterparty").value("Rahul"))
                .andExpect(jsonPath("$[0].type").value("LENT"))
                .andExpect(jsonPath("$[0].amount").value(1200.00));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    @DisplayName("getLoansForUser returns empty array when service returns null")
    void getLoansForUser_handlesNullListGracefully() throws Exception {
        when(loanAdjustmentService.getLoansForUser(7L)).thenReturn(null);

        mockMvc.perform(get("/api/loans/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    @DisplayName("getLoanMetrics returns aggregated calculation metrics")
    void getLoanMetrics_returnsMetrics() throws Exception {
        LoanMetricsDto metrics = new LoanMetricsDto(
                new BigDecimal("5000.00"), new BigDecimal("2000.00"),
                new BigDecimal("3000.00"), new BigDecimal("1200.00"),
                new BigDecimal("1800.00"), 4, 2, 2
        );

        when(loanAdjustmentService.getLoanMetrics(7L)).thenReturn(metrics);

        mockMvc.perform(get("/api/loans/metrics/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.totalLent").value(5000.00))
                .andExpect(jsonPath("$.totalBorrowed").value(2000.00))
                .andExpect(jsonPath("$.lentPending").value(3000.00))
                .andExpect(jsonPath("$.borrowedPending").value(1200.00))
                .andExpect(jsonPath("$.netBalance").value(1800.00))
                .andExpect(jsonPath("$.pendingCount").value(2))
                .andExpect(jsonPath("$.settledCount").value(2));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    @DisplayName("getLoanById returns a single loan record with no-store headers")
    void getLoanById_returnsSingleRecord() throws Exception {
        LoanAdjustmentDto dto = new LoanAdjustmentDto(
                10L, "Priya", LoanType.BORROWED, new BigDecimal("500.00"),
                LocalDate.of(2026, 10, 20), null, "Tickets", false, null, null
        );
        when(loanAdjustmentService.getLoanById(10L, 7L)).thenReturn(dto);

        mockMvc.perform(get("/api/loans/10/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.counterparty").value("Priya"));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    @DisplayName("createLoan validates payload and returns 201 Created")
    void createLoan_returnsCreated() throws Exception {
        LoanAdjustmentDto created = new LoanAdjustmentDto(
                10L, "Priya", LoanType.BORROWED, new BigDecimal("500.00"),
                LocalDate.of(2026, 10, 20), null, null, false, null, null
        );

        when(loanAdjustmentService.createLoan(any(LoanAdjustmentRequest.class), eq(7L))).thenReturn(created);

        mockMvc.perform(post("/api/loans/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "counterparty": "Priya",
                                  "type": "BORROWED",
                                  "amount": 500.00,
                                  "adjustmentDate": "2026-10-20",
                                  "reminderTime": "10:00",
                                  "reminderFrequency": "DAILY"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.counterparty").value("Priya"))
                .andExpect(jsonPath("$.type").value("BORROWED"));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    @DisplayName("createLoan rejects invalid precision, negative expenseId, and malformed reminder fields")
    void createLoan_rejectsInvalidBounds() throws Exception {
        mockMvc.perform(post("/api/loans/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "counterparty": "Priya",
                                  "type": "BORROWED",
                                  "amount": 500.123,
                                  "adjustmentDate": "2026-10-20",
                                  "expenseId": -5,
                                  "reminderTime": "99:99",
                                  "reminderFrequency": "HOURLY"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(userSecurity, loanAdjustmentService);
    }

    @Test
    @DisplayName("updateLoan validates payload and returns updated record")
    void updateLoan_updatesRecord() throws Exception {
        LoanAdjustmentDto updated = new LoanAdjustmentDto(
                10L, "Priya Updated", LoanType.LENT, new BigDecimal("750.00"),
                LocalDate.of(2026, 10, 20), null, "Updated", false, null, null
        );
        when(loanAdjustmentService.updateLoan(eq(10L), any(LoanAdjustmentRequest.class), eq(7L)))
                .thenReturn(updated);

        mockMvc.perform(put("/api/loans/10/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "counterparty": "Priya Updated",
                                  "type": "LENT",
                                  "amount": 750.00,
                                  "adjustmentDate": "2026-10-20"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.counterparty").value("Priya Updated"))
                .andExpect(jsonPath("$.amount").value(750.00));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    @DisplayName("toggleSettleLoan calls service and returns updated record")
    void toggleSettleLoan_togglesStatus() throws Exception {
        LoanAdjustmentDto toggled = new LoanAdjustmentDto(
                10L, "Priya", LoanType.BORROWED, new BigDecimal("500.00"),
                LocalDate.of(2026, 10, 20), null, null, true, LocalDate.of(2026, 10, 21), null
        );

        when(loanAdjustmentService.toggleSettleLoan(10L, 7L)).thenReturn(toggled);

        mockMvc.perform(put("/api/loans/10/settle/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.isSettled").value(true));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    @DisplayName("deleteLoan returns 204 No Content with no-store headers")
    void deleteLoan_returnsNoContent() throws Exception {
        mockMvc.perform(delete("/api/loans/10/user/7"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        verify(userSecurity).validateUserAccess(7L);
        verify(loanAdjustmentService).deleteLoan(10L, 7L);
    }

    @Test
    @DisplayName("foreign user access returns 403 before service call")
    void foreignUserAccess_returnsForbidden() throws Exception {
        doThrow(new AccessDeniedException("Access denied")).when(userSecurity).validateUserAccess(99L);

        mockMvc.perform(get("/api/loans/user/99"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(loanAdjustmentService);
    }

    @Test
    @DisplayName("mutation endpoints declare expected @RateLimited annotations")
    void mutationEndpoints_declareExpectedRateLimits() throws NoSuchMethodException {
        Method create = LoanAdjustmentController.class.getMethod(
                "createLoan", Long.class, LoanAdjustmentRequest.class);
        Method update = LoanAdjustmentController.class.getMethod(
                "updateLoan", Long.class, Long.class, LoanAdjustmentRequest.class);
        Method settle = LoanAdjustmentController.class.getMethod(
                "toggleSettleLoan", Long.class, Long.class);
        Method delete = LoanAdjustmentController.class.getMethod(
                "deleteLoan", Long.class, Long.class);

        assertRateLimit(create, "loan-create", 30, 60);
        assertRateLimit(update, "loan-update", 30, 60);
        assertRateLimit(settle, "loan-settle", 30, 60);
        assertRateLimit(delete, "loan-delete", 20, 60);
    }

    private static void assertRateLimit(Method method, String key, int maxRequests, int windowSeconds) {
        RateLimited rl = method.getAnnotation(RateLimited.class);
        assertThat(rl).isNotNull();
        assertThat(rl.key()).isEqualTo(key);
        assertThat(rl.maxRequests()).isEqualTo(maxRequests);
        assertThat(rl.windowSeconds()).isEqualTo(windowSeconds);
    }
}
