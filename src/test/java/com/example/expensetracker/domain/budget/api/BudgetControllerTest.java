package com.example.expensetracker.domain.budget.api;

import com.example.expensetracker.domain.budget.dto.BudgetDto;
import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.budget.service.BudgetService;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.NoSuchElementException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = BudgetController.class,
        excludeFilters = @ComponentScan.Filter(
                type = FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class BudgetControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private BudgetService budgetService;
    @MockitoBean private UserSecurity userSecurity;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;
    @MockitoBean private BrowserSessionCookieService browserSessionCookieService;

    @Test
    void setBudgetRejectsNullCategoryIdViaBeanValidation() throws Exception {
        mockMvc.perform(post("/api/expenses/budget/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"limitAmount\": 1000.00, \"period\": \"MONTHLY\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("categoryId: Category ID is required"));

        verifyNoInteractions(budgetService);
    }

    @Test
    void setBudgetRejectsNegativeCategoryIdAndOversizedPeriod() throws Exception {
        mockMvc.perform(post("/api/expenses/budget/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryId\": -1, \"limitAmount\": 1000.00}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("categoryId")));

        String oversizedPeriod = "P".repeat(33);
        mockMvc.perform(post("/api/expenses/budget/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryId\": 1, \"limitAmount\": 1000.00, \"period\": \"" + oversizedPeriod + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(containsString("period")));

        verifyNoInteractions(budgetService);
    }

    @Test
    void setBudgetRejectsNonPositiveLimitAmount() throws Exception {
        mockMvc.perform(post("/api/expenses/budget/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryId\": 3, \"limitAmount\": 0}"))
                .andExpect(status().isBadRequest())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.error").value("Budget limit must be a positive number"));

        verify(userSecurity).validateUserAccess(7L);
        verifyNoInteractions(budgetService);
    }

    @Test
    void setBudgetAcceptsLimitAliasAndDelegatesToService() throws Exception {
        mockMvc.perform(post("/api/expenses/budget/user/7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryId\": 3, \"limit\": 2500.50, \"period\": \"MONTHLY\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.message").value("Budget set successfully"));

        verify(userSecurity).validateUserAccess(7L);
        verify(budgetService).setBudget(eq(7L), any());
    }

    @Test
    void deleteBudgetByIdDelegatesAndReturnsOk() throws Exception {
        mockMvc.perform(delete("/api/expenses/budget/9"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Budget limit deleted successfully"));

        verify(budgetService).deleteBudgetById(9L);
    }

    @Test
    void deleteBudgetByIdReturnsNotFoundWhenMissing() throws Exception {
        doThrow(new NoSuchElementException("Budget not found with id=404"))
                .when(budgetService).deleteBudgetById(404L);

        mockMvc.perform(delete("/api/expenses/budget/404"))
                .andExpect(status().isNotFound());
    }

    @Test
    void deleteBudgetByCategoryValidatesAccessAndDelegates() throws Exception {
        mockMvc.perform(delete("/api/expenses/budget/user/7/category/3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Budget limit deleted successfully"));

        verify(userSecurity).validateUserAccess(7L);
        verify(budgetService).deleteBudgetByCategory(7L, 3L);
    }

    @Test
    void getBudgetStatusReturnsServiceStatusesWithNoStoreHeaders() throws Exception {
        when(budgetService.getBudgetStatus(7L)).thenReturn(List.of(
                new BudgetStatusDto(1L, 3L, "Food", new BigDecimal("5000"),
                        new BigDecimal("1250"), 25.0, "MONTHLY", null,
                        LocalDate.of(2026, 11, 1), LocalDate.of(2026, 11, 30))));

        mockMvc.perform(get("/api/expenses/budget/status/user/7"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$[0].categoryName").value("Food"))
                .andExpect(jsonPath("$[0].percentage").value(25.0));
    }

    @Test
    void budgetMutationEndpointsDeclareExplicitRateLimits() throws NoSuchMethodException {
        var setLimit = BudgetController.class
                .getMethod("setBudget", Long.class, BudgetDto.class)
                .getAnnotation(RateLimited.class);
        var deleteByIdLimit = BudgetController.class
                .getMethod("deleteBudgetById", Long.class)
                .getAnnotation(RateLimited.class);
        var deleteByCategoryLimit = BudgetController.class
                .getMethod("deleteBudgetByCategory", Long.class, Long.class)
                .getAnnotation(RateLimited.class);

        assertThat(setLimit).isNotNull();
        assertThat(setLimit.key()).isEqualTo("budget-set");
        assertThat(deleteByIdLimit).isNotNull();
        assertThat(deleteByIdLimit.key()).isEqualTo("budget-delete");
        assertThat(deleteByCategoryLimit).isNotNull();
        assertThat(deleteByCategoryLimit.key()).isEqualTo("budget-delete-category");
    }

    @Test
    void sanitizeForLogStripsControlCharacters() {
        assertThat(BudgetController.sanitizeForLog("MONTHLY\r\nFAKE")).isEqualTo("MONTHLY__FAKE");
        assertThat(BudgetController.sanitizeForLog(null)).isEqualTo("null");
    }
}
