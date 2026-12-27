package com.example.expensetracker.infrastructure.lite;


import com.example.expensetracker.infrastructure.lite.web.LiteWebController;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration regression tests for {@link LiteWebController} hardening:
 * dual-cookie principal and CSRF isolation, ID-oracle normalization,
 * atomic profile updates, stale cookie clearing, CSV cache control,
 * and email-verification gating on {@code POST /lite/register}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LiteWebControllerSecurityHardeningTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private LiteWebController liteWebController;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private BudgetRepository budgetRepository;

    @Autowired
    private ExpenseRepository expenseRepository;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private BrowserSessionCookieService cookieService;

    private User userA;
    private User userB;
    private Category userBCategory;
    private Budget userBBudget;
    private Expense userBExpense;
    private String userASessionJwt;
    private String userBLiteJwt;

    @BeforeEach
    void setUp() {
        long ts = System.nanoTime();

        userA = userRepository.save(User.builder()
                .name("SPA User A")
                .username("spa_user_a_" + ts)
                .email("spa_user_a_" + ts + "@test.com")
                .password("SecurePass123!")
                .currency("INR")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());

        userB = userRepository.save(User.builder()
                .name("Lite User B")
                .username("lite_user_b_" + ts)
                .email("lite_user_b_" + ts + "@test.com")
                .password("SecurePass123!")
                .currency("INR")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());

        userBCategory = categoryRepository.save(Category.builder()
                .name("UserB Food " + ts)
                .user(userB)
                .build());

        Budget budget = new Budget();
        budget.setUser(userB);
        budget.setCategory(userBCategory);
        budget.setLimitAmount(new BigDecimal("1000.00"));
        budget.setPeriod("MONTHLY");
        userBBudget = budgetRepository.save(budget);

        Expense expense = new Expense();
        expense.setUser(userB);
        expense.setCategory(userBCategory);
        expense.setAmount(new BigDecimal("250.00"));
        expense.setDescription("Lunch");
        expense.setExpenseDate(LocalDate.now());
        userBExpense = expenseRepository.save(expense);

        userASessionJwt = jwtService.generateToken(userA.getId(), userA.getEmail());
        userBLiteJwt = jwtService.generateToken(userB.getId(), userB.getEmail());
    }

    @Test
    @DisplayName("Dual-cookie GET and POST /lite/budgets authenticate as ET_LITE_SESSION user without SPA CSRF lockout")
    void dualCookieBudgetsUsesLitePrincipalAndCsrf() throws Exception {
        String userBCsrf = cookieService.createSignedCsrfToken(userBLiteJwt);

        mockMvc.perform(get("/lite/budgets")
                        .cookie(
                                new Cookie(BrowserSessionCookieService.SESSION_COOKIE, userASessionJwt),
                                new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userBLiteJwt)))
                .andExpect(status().isOk());

        mockMvc.perform(post("/lite/budgets")
                        .cookie(
                                new Cookie(BrowserSessionCookieService.SESSION_COOKIE, userASessionJwt),
                                new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userBLiteJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, userBCsrf)
                        .param("categoryId", String.valueOf(userBCategory.getId()))
                        .param("limitAmount", "2500.00")
                        .param("period", "MONTHLY"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", "/lite/budgets?msg=Budget+saved"));

        Budget updated = budgetRepository.findById(userBBudget.getId()).orElseThrow();
        assertThat(updated.getLimitAmount()).isEqualByComparingTo("2500.00");
    }

    @Test
    @DisplayName("Foreign-owned and non-existent resource deletes return identical error redirects (no ID oracle)")
    void deleteResourceErrorsDoNotLeakExistenceOracle() throws Exception {
        String userACsrf = cookieService.createSignedCsrfToken(userASessionJwt);

        MvcResult foreignBudget = mockMvc.perform(post("/lite/budgets/" + userBBudget.getId() + "/delete")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userASessionJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, userACsrf))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        MvcResult missingBudget = mockMvc.perform(post("/lite/budgets/999999999/delete")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userASessionJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, userACsrf))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertThat(foreignBudget.getResponse().getHeader("Location"))
                .isEqualTo(missingBudget.getResponse().getHeader("Location"));

        MvcResult foreignExpense = mockMvc.perform(post("/lite/expenses/" + userBExpense.getId() + "/delete")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userASessionJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, userACsrf))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        MvcResult missingExpense = mockMvc.perform(post("/lite/expenses/999999999/delete")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userASessionJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, userACsrf))
                .andExpect(status().is3xxRedirection())
                .andReturn();

        assertThat(foreignExpense.getResponse().getHeader("Location"))
                .isEqualTo(missingExpense.getResponse().getHeader("Location"));
    }

    @Test
    @DisplayName("POST /lite/profile updates name and currency atomically and rolls back both on invalid currency")
    void profileUpdateIsAtomicWhenCurrencyInvalid() throws Exception {
        String userBCsrf = cookieService.createSignedCsrfToken(userBLiteJwt);

        mockMvc.perform(post("/lite/profile")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userBLiteJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, userBCsrf)
                        .param("name", "Changed Name Should Rollback")
                        .param("currency", "NOT_A_CODE"))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", containsString("/lite/profile?err=")));

        User reloaded = userRepository.findById(userB.getId()).orElseThrow();
        assertThat(reloaded.getName()).isEqualTo("Lite User B");
        assertThat(reloaded.getCurrency()).isEqualTo("INR");
    }

    @Test
    @DisplayName("Stale ET_LITE_SESSION cookie is cleared on redirect to /lite/login")
    void staleLiteCookieClearedOnUnauthorizedRedirect() throws Exception {
        mockMvc.perform(get("/lite/dashboard")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, "malformed.jwt.token")))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", "/lite/login?err=Please+sign+in"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
    }

    @Test
    @DisplayName("POST /lite/register enforces signup OTP when email verification is enabled")
    void liteRegisterEnforcesEmailVerificationWhenEnabled() throws Exception {
        boolean previous = Boolean.TRUE.equals(
                ReflectionTestUtils.getField(liteWebController, "emailVerificationEnabled"));
        ReflectionTestUtils.setField(liteWebController, "emailVerificationEnabled", true);
        try {
            String email = "otp_gated_" + System.nanoTime() + "@test.com";
            mockMvc.perform(post("/lite/register")
                            .param("name", "OTP Gated User")
                            .param("username", "otpgated_" + System.nanoTime())
                            .param("email", email)
                            .param("password", "SecurePass123!")
                            .param("currency", "USD"))
                    .andExpect(status().is3xxRedirection())
                    .andExpect(header().string("Location", containsString("/lite/register?err=")));

            assertThat(userRepository.findByEmailIgnoreCase(email)).isEmpty();
        } finally {
            ReflectionTestUtils.setField(liteWebController, "emailVerificationEnabled", previous);
        }
    }

    @Test
    @DisplayName("GET /lite/export/csv returns Cache-Control: no-store")
    void exportCsvSetsNoStoreCacheControl() throws Exception {
        mockMvc.perform(get("/lite/export/csv")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, userBLiteJwt)))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")));
    }
}
