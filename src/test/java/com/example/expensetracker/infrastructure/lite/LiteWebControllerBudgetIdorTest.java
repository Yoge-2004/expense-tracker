package com.example.expensetracker.infrastructure.lite;

import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration regression tests proving {@code POST /lite/budgets/{id}/delete}
 * enforces strict ownership against the {@code ET_LITE_SESSION} user and cannot
 * be bypassed via cross-user IDOR or dual-cookie ({@code ET_SESSION} + {@code ET_LITE_SESSION})
 * principal mismatch.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class LiteWebControllerBudgetIdorTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private BudgetRepository budgetRepository;

    @Autowired
    private JwtService jwtService;

    @Autowired
    private BrowserSessionCookieService cookieService;

    private User victimUser;
    private User attackerUser;
    private User adminUser;
    private Budget victimBudget;

    private String victimLiteJwt;
    private String attackerLiteJwt;
    private String adminSessionJwt;

    @BeforeEach
    void setUp() {
        long ts = System.nanoTime();

        victimUser = userRepository.save(User.builder()
                .name("Lite Victim")
                .username("lite_victim_" + ts)
                .email("lite_victim_" + ts + "@test.com")
                .password("SecurePass123!")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());

        attackerUser = userRepository.save(User.builder()
                .name("Lite Attacker")
                .username("lite_attacker_" + ts)
                .email("lite_attacker_" + ts + "@test.com")
                .password("SecurePass123!")
                .role(Role.ROLE_USER)
                .enabled(true)
                .build());

        adminUser = userRepository.save(User.builder()
                .name("Lite Admin")
                .username("lite_admin_" + ts)
                .email("lite_admin_" + ts + "@test.com")
                .password("SecurePass123!")
                .role(Role.ROLE_ADMIN)
                .enabled(true)
                .build());

        Category victimCategory = categoryRepository.save(Category.builder()
                .name("Lite Groceries " + ts)
                .user(victimUser)
                .build());

        Budget budget = new Budget();
        budget.setUser(victimUser);
        budget.setCategory(victimCategory);
        budget.setLimitAmount(new BigDecimal("1500.00"));
        budget.setPeriod("MONTHLY");
        victimBudget = budgetRepository.save(budget);

        victimLiteJwt = jwtService.generateToken(victimUser.getId(), victimUser.getEmail());
        attackerLiteJwt = jwtService.generateToken(attackerUser.getId(), attackerUser.getEmail());
        adminSessionJwt = jwtService.generateToken(adminUser.getId(), adminUser.getEmail());
    }

    @Test
    @DisplayName("Attacker cannot delete victim's budget through /lite/budgets/{id}/delete")
    void attackerCannotDeleteVictimBudgetInLiteMode() throws Exception {
        String attackerCsrf = cookieService.createSignedCsrfToken(attackerLiteJwt);

        mockMvc.perform(post("/lite/budgets/" + victimBudget.getId() + "/delete")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, attackerLiteJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, attackerCsrf))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", containsString("/lite/budgets?err=")));

        assertThat(budgetRepository.findById(victimBudget.getId())).isPresent();
    }

    @Test
    @DisplayName("Dual-cookie admin ET_SESSION + attacker ET_LITE_SESSION cannot delete victim's budget")
    void dualCookieAdminSessionCannotBypassLiteBudgetOwnership() throws Exception {
        String adminCsrf = cookieService.createSignedCsrfToken(adminSessionJwt);
        String attackerCsrf = cookieService.createSignedCsrfToken(attackerLiteJwt);

        mockMvc.perform(post("/lite/budgets/" + victimBudget.getId() + "/delete")
                        .cookie(
                                new Cookie(BrowserSessionCookieService.SESSION_COOKIE, adminSessionJwt),
                                new Cookie(BrowserSessionCookieService.CSRF_COOKIE, adminCsrf),
                                new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, attackerLiteJwt))
                        .header(BrowserSessionCookieService.CSRF_HEADER, adminCsrf)
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, attackerCsrf))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", containsString("/lite/budgets?err=")));

        assertThat(budgetRepository.findById(victimBudget.getId())).isPresent();
    }

    @Test
    @DisplayName("Owner can delete their own budget through /lite/budgets/{id}/delete")
    void ownerCanDeleteOwnBudgetInLiteMode() throws Exception {
        String victimCsrf = cookieService.createSignedCsrfToken(victimLiteJwt);

        mockMvc.perform(post("/lite/budgets/" + victimBudget.getId() + "/delete")
                        .cookie(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, victimLiteJwt))
                        .param(BrowserSessionCookieService.CSRF_FORM_PARAM, victimCsrf))
                .andExpect(status().is3xxRedirection())
                .andExpect(header().string("Location", "/lite/budgets?msg=Budget+removed"));

        assertThat(budgetRepository.findById(victimBudget.getId())).isEmpty();
    }
}
