package com.example.expensetracker.domain.expense.api;

import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.service.recurring.RecurringExpenseService;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.lang.reflect.Method;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = RecurringExpenseController.class,
        excludeFilters = @ComponentScan.Filter(
                type = FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class RecurringExpenseControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private RecurringExpenseService recurringExpenseService;
    @MockitoBean private UserSecurity userSecurity;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;
    @MockitoBean private BrowserSessionCookieService browserSessionCookieService;

    @Test
    void addRecurringEmitsNoStoreAndNosniffHeaders() throws Exception {
        mockMvc.perform(post("/api/expenses/recurring/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"amount":499,"description":"Music Plan",
                                 "expenseDate":"2026-12-20","categoryId":2,"frequency":"MONTHLY"}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.message").value("Recurring Expense Setup Successfully"));

        verify(userSecurity).validateUserAccess(7L);
        verify(recurringExpenseService).createRecurringExpense(eq(7L), any(ExpenseDto.class));
    }

    @Test
    void addRecurringRejectsOversizedDescriptionAndFrequency() throws Exception {
        String longDesc = "D".repeat(501);
        mockMvc.perform(post("/api/expenses/recurring/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":100,\"description\":\"" + longDesc + "\",\"expenseDate\":\"2026-12-20\",\"categoryId\":1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Description must not exceed 500 characters"));

        String longFreq = "F".repeat(33);
        mockMvc.perform(post("/api/expenses/recurring/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":100,\"description\":\"Plan\",\"expenseDate\":\"2026-12-20\",\"categoryId\":1,\"frequency\":\"" + longFreq + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Frequency must not exceed 32 characters"));

        verifyNoInteractions(recurringExpenseService);
    }

    @Test
    void getSubscriptionsEmitsSecurityHeadersAndHandlesNullServiceList() throws Exception {
        when(recurringExpenseService.getUserSubscriptions(7L)).thenReturn(null);

        mockMvc.perform(get("/api/expenses/recurring/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().json("[]"));

        verify(userSecurity).validateUserAccess(7L);
    }

    @Test
    void updateSubscriptionRejectsMissingRecIdAndEmptyOrOversizedMap() throws Exception {
        mockMvc.perform(put("/api/expenses/recurring")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":150}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Subscription ID is required"));

        mockMvc.perform(put("/api/expenses/recurring/9")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("At least one field to update is required"));

        StringBuilder oversized = new StringBuilder("{");
        for (int i = 0; i < 17; i++) {
            if (i > 0) {
                oversized.append(',');
            }
            oversized.append("\"k").append(i).append("\":").append(i);
        }
        oversized.append('}');

        mockMvc.perform(put("/api/expenses/recurring/9")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(oversized.toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Too many update fields supplied"));

        verifyNoInteractions(recurringExpenseService);
    }

    @Test
    void updateSubscriptionByIdWithoutUserIdDelegatesAndEmitsNoStore() throws Exception {
        mockMvc.perform(put("/api/expenses/recurring/15")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":299}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.message").value("Subscription updated successfully"));

        verify(recurringExpenseService).updateSubscription(eq(15L), anyMap());
    }

    @Test
    void deleteSubscriptionRejectsMissingRecIdAndForeignUser() throws Exception {
        mockMvc.perform(delete("/api/expenses/recurring"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Subscription ID is required"));

        doThrow(new AccessDeniedException("Forbidden")).when(userSecurity).validateUserAccess(99L);
        mockMvc.perform(delete("/api/expenses/recurring/15/user/99"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(recurringExpenseService);
    }

    @Test
    void deleteSubscriptionByIdEmitsNoStoreAndDelegates() throws Exception {
        mockMvc.perform(delete("/api/expenses/recurring/15"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.message").value("Subscription cancelled successfully"));

        verify(recurringExpenseService).deleteSubscription(15L);
    }

    @Test
    void sanitizeForLogStripsControlCharsAndCapsLength() {
        assertThat(RecurringExpenseController.sanitizeForLog("MONTHLY\r\nSPOOF")).isEqualTo("MONTHLYSPOOF");
        assertThat(RecurringExpenseController.sanitizeForLog("A".repeat(40)))
                .isEqualTo("A".repeat(32) + "...");
        assertThat(RecurringExpenseController.sanitizeForLog(null)).isEmpty();
    }

    @Test
    void mutationEndpointsDeclareRateLimited() throws NoSuchMethodException {
        assertRateLimited(
                RecurringExpenseController.class.getMethod("addRecurring", Long.class, ExpenseDto.class),
                "recurring-create");
        assertRateLimited(
                RecurringExpenseController.class.getMethod("updateSubscription", Long.class, Long.class, Map.class),
                "recurring-update");
        assertRateLimited(
                RecurringExpenseController.class.getMethod("deleteSubscription", Long.class, Long.class),
                "recurring-delete");
    }

    private static void assertRateLimited(Method method, String expectedKey) {
        RateLimited annotation = method.getAnnotation(RateLimited.class);
        assertThat(annotation).as("@RateLimited on %s", method.getName()).isNotNull();
        assertThat(annotation.key()).isEqualTo(expectedKey);
        assertThat(annotation.maxRequests()).isPositive();
        assertThat(annotation.windowSeconds()).isPositive();
    }
}
