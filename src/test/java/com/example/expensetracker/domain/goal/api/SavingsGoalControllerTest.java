package com.example.expensetracker.domain.goal.api;

import com.example.expensetracker.domain.goal.dto.SavingsDepositRequest;
import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalRequest;
import com.example.expensetracker.domain.goal.service.SavingsGoalService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.junit.jupiter.api.BeforeEach;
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
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.same;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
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
        controllers = SavingsGoalController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class SavingsGoalControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired MockMvc mockMvc;

    @MockitoBean SavingsGoalService savingsGoalService;
    @MockitoBean UserService userService;
    @MockitoBean UserSecurity userSecurity;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    private User user;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(7L);
        user.setName("Jane Doe");
    }

    @Test
    void createGoalReturnsCreatedDtoAndDelegatesOwner() throws Exception {
        SavingsGoalDto created = goal(10L, "Emergency Fund", "100000", "15000", "2026-12-31", "IN_PROGRESS", 15);
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.createGoal(any(), same(user))).thenReturn(created);

        mockMvc.perform(post("/api/savings/goals/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Emergency Fund",
                                  "targetAmount": 100000,
                                  "currentAmount": 15000,
                                  "targetDate": "2026-12-31"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.name").value("Emergency Fund"))
                .andExpect(jsonPath("$.targetAmount").value(100000))
                .andExpect(jsonPath("$.currentAmount").value(15000))
                .andExpect(jsonPath("$.progressPercentage").value(15.0));

        verify(userSecurity).validateUserAccess(7L);
        verify(savingsGoalService).createGoal(any(), same(user));
    }

    @Test
    void createGoalRejectsInvalidPayloadBeforeLookup() throws Exception {
        mockMvc.perform(post("/api/savings/goals/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"\",\"targetAmount\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(userSecurity, userService, savingsGoalService);
    }

    @Test
    void createGoalRejectsOversizedNameAndNegativeCurrentAmount() throws Exception {
        String longName = "A".repeat(121);
        mockMvc.perform(post("/api/savings/goals/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + longName + "\",\"targetAmount\":5000,\"currentAmount\":-10}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(userSecurity, userService, savingsGoalService);
    }

    @Test
    void createGoalRejectsInvalidRecurringBounds() throws Exception {
        mockMvc.perform(post("/api/savings/goals/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "SIP",
                                  "targetAmount": 50000,
                                  "isRecurring": true,
                                  "recurringAmount": 0,
                                  "intervalDays": 5000
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(userSecurity, userService, savingsGoalService);
    }

    @Test
    void createGoalReturnsBadRequestWhenUserMissing() throws Exception {
        when(userService.findById(7L)).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/savings/goals/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Travel\",\"targetAmount\":50000}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("User not found"));

        verify(savingsGoalService, never()).createGoal(any(), any(User.class));
    }

    @Test
    void getUserGoalsReturnsServiceResults() throws Exception {
        SavingsGoalDto first = goal(10L, "Emergency Fund", "100000", "45000", "2026-12-31", "IN_PROGRESS", 45);
        SavingsGoalDto second = goal(11L, "Travel", "50000", "50000", "2026-10-31", "COMPLETED", 100);
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.getUserGoals(user)).thenReturn(List.of(first, second));

        mockMvc.perform(get("/api/savings/goals/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$[0].id").value(10))
                .andExpect(jsonPath("$[0].progressPercentage").value(45.0))
                .andExpect(jsonPath("$[1].status").value("COMPLETED"));

        verify(savingsGoalService).getUserGoals(user);
    }

    @Test
    void getUserGoalsAndRecurringGoalsHandleNullListsWithNoStoreHeaders() throws Exception {
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.getUserGoals(user)).thenReturn(null);
        when(savingsGoalService.getRecurringGoals(user)).thenReturn(null);

        mockMvc.perform(get("/api/savings/goals/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/savings/goals/recurring/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$").isArray())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void updateGoalValidatesOwnerAndReturnsUpdatedGoal() throws Exception {
        SavingsGoalDto updated = goal(
                10L, "Emergency Fund Plus", "120000", "50000", "2027-01-31", "IN_PROGRESS", 41.6667);
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.updateGoal(eq(10L), any(), same(user))).thenReturn(updated);

        mockMvc.perform(put("/api/savings/goals/10/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Emergency Fund Plus",
                                  "targetAmount": 120000,
                                  "currentAmount": 50000,
                                  "targetDate": "2027-01-31"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.name").value("Emergency Fund Plus"))
                .andExpect(jsonPath("$.targetAmount").value(120000));

        verify(userSecurity).validateUserAccess(7L);
        verify(savingsGoalService).updateGoal(eq(10L), any(), same(user));
    }

    @Test
    void depositReturnsUpdatedGoalAndPassesAmount() throws Exception {
        SavingsGoalDto updated = goal(10L, "Emergency Fund", "100000", "100000", "2026-12-31", "COMPLETED", 100);
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.depositToGoal(eq(10L), eq(new BigDecimal("55000")), same(user))).thenReturn(updated);

        mockMvc.perform(post("/api/savings/goals/10/deposit/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":55000}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.currentAmount").value(100000))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.progressPercentage").value(100.0));

        verify(userSecurity).validateUserAccess(7L);
        verify(savingsGoalService).depositToGoal(10L, new BigDecimal("55000"), user);
    }

    @Test
    void depositWithQueryParamReturnsUpdatedGoalAndPassesAmount() throws Exception {
        SavingsGoalDto updated = goal(10L, "Emergency Fund", "100000", "75000", "2026-12-31", "IN_PROGRESS", 75);
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.depositToGoal(eq(10L), eq(new BigDecimal("20000")), same(user))).thenReturn(updated);

        mockMvc.perform(post("/api/savings/goals/10/deposit/user/7?amount=20000"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.currentAmount").value(75000))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.progressPercentage").value(75.0));

        verify(userSecurity).validateUserAccess(7L);
        verify(savingsGoalService).depositToGoal(10L, new BigDecimal("20000"), user);
    }

    @Test
    void depositRejectsNonPositiveAmountBeforeService() throws Exception {
        mockMvc.perform(post("/api/savings/goals/10/deposit/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(userSecurity, userService, savingsGoalService);
    }

    @Test
    void depositRejectsMissingOrOutOfBoundsQueryParamAmount() throws Exception {
        mockMvc.perform(post("/api/savings/goals/10/deposit/user/7"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Deposit amount must be positive"));

        mockMvc.perform(post("/api/savings/goals/10/deposit/user/7?amount=-50"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Deposit amount must be positive"));

        mockMvc.perform(post("/api/savings/goals/10/deposit/user/7?amount=10.123"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message")
                        .value("Deposit amount must have at most 15 integer digits and 2 decimal places"));

        verifyNoInteractions(userService, savingsGoalService);
    }

    @Test
    void deleteGoalReturnsNoContentWithNoStoreHeadersAndDelegates() throws Exception {
        when(userService.findById(7L)).thenReturn(Optional.of(user));

        mockMvc.perform(delete("/api/savings/goals/10/user/7"))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        verify(userSecurity).validateUserAccess(7L);
        verify(savingsGoalService).deleteGoal(10L, user);
    }

    @Test
    void getRecurringGoalsValidatesUserAndReturnsRecurringSubset() throws Exception {
        SavingsGoalDto recurring = new SavingsGoalDto(
                12L, "Monthly SIP", new BigDecimal("120000"), new BigDecimal("30000"),
                LocalDate.of(2027, 6, 30), "IN_PROGRESS", 25,
                true, new BigDecimal("10000"), "MONTHLY", null, LocalDate.of(2026, 10, 1), null
        );
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(savingsGoalService.getRecurringGoals(user)).thenReturn(List.of(recurring));

        mockMvc.perform(get("/api/savings/goals/recurring/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$[0].id").value(12))
                .andExpect(jsonPath("$[0].isRecurring").value(true))
                .andExpect(jsonPath("$[0].frequency").value("MONTHLY"))
                .andExpect(jsonPath("$[0].nextDueDate").value("2026-10-01"));

        verify(userSecurity).validateUserAccess(7L);
        verify(savingsGoalService).getRecurringGoals(user);
    }

    @Test
    void foreignUserAccessReturnsForbiddenBeforeServiceCall() throws Exception {
        doThrow(new AccessDeniedException("Access denied")).when(userSecurity).validateUserAccess(99L);

        mockMvc.perform(get("/api/savings/goals/user/99"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(userService, savingsGoalService);
    }

    @Test
    void goalServiceFailureIsMappedToConflict() throws Exception {
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        doThrow(new IllegalStateException("Goal name already exists")).when(savingsGoalService).deleteGoal(10L, user);

        mockMvc.perform(delete("/api/savings/goals/10/user/7"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Goal name already exists"));
    }

    @Test
    void sanitizeForLogStripsControlCharsAndCapsLength() {
        assertThat(SavingsGoalController.sanitizeForLog(null)).isEmpty();
        assertThat(SavingsGoalController.sanitizeForLog("Travel\r\nFAKE LOG\tEntry"))
                .isEqualTo("TravelFAKE LOGEntry");
        String longName = "X".repeat(80);
        assertThat(SavingsGoalController.sanitizeForLog(longName))
                .isEqualTo("X".repeat(64) + "...");
    }

    @Test
    void mutationEndpointsDeclareExpectedRateLimits() throws NoSuchMethodException {
        Method create = SavingsGoalController.class.getMethod("createGoal", Long.class, SavingsGoalRequest.class);
        Method update = SavingsGoalController.class.getMethod(
                "updateGoal", Long.class, Long.class, SavingsGoalRequest.class);
        Method deposit = SavingsGoalController.class.getMethod(
                "depositToGoal", Long.class, Long.class, SavingsDepositRequest.class, BigDecimal.class);
        Method delete = SavingsGoalController.class.getMethod("deleteGoal", Long.class, Long.class);

        assertRateLimit(create, "goal-create", 20, 60);
        assertRateLimit(update, "goal-update", 30, 60);
        assertRateLimit(deposit, "goal-deposit", 30, 60);
        assertRateLimit(delete, "goal-delete", 20, 60);
    }

    private static void assertRateLimit(Method method, String key, int maxRequests, int windowSeconds) {
        RateLimited rl = method.getAnnotation(RateLimited.class);
        assertThat(rl).isNotNull();
        assertThat(rl.key()).isEqualTo(key);
        assertThat(rl.maxRequests()).isEqualTo(maxRequests);
        assertThat(rl.windowSeconds()).isEqualTo(windowSeconds);
    }

    private static SavingsGoalDto goal(Long id, String name, String target, String current,
                                       String targetDate, String status, double progress) {
        return new SavingsGoalDto(
                id,
                name,
                new BigDecimal(target),
                new BigDecimal(current),
                LocalDate.parse(targetDate),
                status,
                progress,
                null,
                null,
                null,
                null,
                null,
                null
        );
    }
}
