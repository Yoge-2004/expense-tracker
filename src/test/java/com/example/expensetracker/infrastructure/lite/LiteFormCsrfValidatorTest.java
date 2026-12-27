package com.example.expensetracker.infrastructure.lite;


import com.example.expensetracker.infrastructure.lite.template.LiteHtmlTemplates;
import com.example.expensetracker.infrastructure.lite.web.LiteFormCsrfValidator;
import jakarta.servlet.FilterChain;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.security.web.BrowserCsrfFilter;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class LiteFormCsrfValidatorTest {

    private BrowserSessionCookieService cookieService;
    private LiteFormCsrfValidator validator;
    private BrowserCsrfFilter filter;
    private LiteHtmlTemplates templates;

    @BeforeEach
    void setUp() {
        cookieService = new BrowserSessionCookieService();
        ReflectionTestUtils.setField(cookieService, "jwtSecret", "0123456789abcdef0123456789abcdef0123456789abcdef");
        validator = new LiteFormCsrfValidator(cookieService);
        filter = new BrowserCsrfFilter(cookieService, null, List.of(validator));
        templates = new LiteHtmlTemplates();
    }

    @Test
    void blocksAuthenticatedLitePostWhenHiddenCsrfTokenMissingOrTampered() throws Exception {
        FilterChain chain = mock(FilterChain.class);

        MockHttpServletRequest missingReq = new MockHttpServletRequest("POST", "/lite/expenses");
        missingReq.setServletPath("/lite/expenses");
        missingReq.setCookies(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, "lite-jwt-token"));
        MockHttpServletResponse missingRes = new MockHttpServletResponse();

        filter.doFilter(missingReq, missingRes, chain);

        assertThat(missingRes.getStatus()).isEqualTo(403);
        verifyNoInteractions(chain);

        MockHttpServletRequest tamperedReq = new MockHttpServletRequest("POST", "/lite/expenses/42/delete");
        tamperedReq.setServletPath("/lite/expenses/42/delete");
        tamperedReq.setCookies(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, "lite-jwt-token"));
        tamperedReq.setParameter(BrowserSessionCookieService.CSRF_FORM_PARAM, "forged.token");
        MockHttpServletResponse tamperedRes = new MockHttpServletResponse();

        filter.doFilter(tamperedReq, tamperedRes, chain);

        assertThat(tamperedRes.getStatus()).isEqualTo(403);
        verifyNoInteractions(chain);
    }

    @Test
    void allowsAuthenticatedLitePostWithValidSessionBoundCsrfToken() throws Exception {
        String liteJwt = "lite-jwt-token-abc";
        String signedCsrf = cookieService.createSignedCsrfToken(liteJwt);
        FilterChain chain = mock(FilterChain.class);

        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/lite/expenses");
        req.setServletPath("/lite/expenses");
        req.setCookies(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, liteJwt));
        req.setParameter(BrowserSessionCookieService.CSRF_FORM_PARAM, signedCsrf);
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(200);
        verify(chain).doFilter(req, res);
    }

    @Test
    void rejectsCsrfTokenBoundToDifferentLiteSession() throws Exception {
        String victimCsrf = cookieService.createSignedCsrfToken("victim-lite-jwt");
        FilterChain chain = mock(FilterChain.class);

        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/lite/profile");
        req.setServletPath("/lite/profile");
        req.setCookies(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, "attacker-lite-jwt"));
        req.setParameter(BrowserSessionCookieService.CSRF_FORM_PARAM, victimCsrf);
        MockHttpServletResponse res = new MockHttpServletResponse();

        filter.doFilter(req, res, chain);

        assertThat(res.getStatus()).isEqualTo(403);
        verifyNoInteractions(chain);
    }

    @Test
    void exemptsPublicLiteAuthEntrypointsEvenWithStaleLiteCookie() throws Exception {
        for (String path : List.of("/lite/login", "/lite/register", "/lite/forgot-password")) {
            FilterChain chain = mock(FilterChain.class);
            MockHttpServletRequest req = new MockHttpServletRequest("POST", path);
            req.setServletPath(path);
            req.setCookies(new Cookie(BrowserSessionCookieService.LITE_SESSION_COOKIE, "stale-lite-jwt"));
            MockHttpServletResponse res = new MockHttpServletResponse();

            filter.doFilter(req, res, chain);

            assertThat(res.getStatus()).isEqualTo(200);
            verify(chain).doFilter(req, res);
        }
    }

    @Test
    void embedsHiddenCsrfInputInEveryAuthenticatedLiteForm() {
        User user = new User();
        user.setId(1L);
        user.setName("Yoge");
        user.setEmail("yoge@example.com");
        user.setCurrency("INR");
        user.setRole(Role.ROLE_USER);

        Category cat = new Category();
        cat.setId(10L);
        cat.setName("Food");

        Expense exp = new Expense();
        exp.setId(101L);
        exp.setCategory(cat);
        exp.setDescription("Lunch");
        exp.setAmount(new BigDecimal("250"));
        exp.setExpenseDate(LocalDate.of(2026, 12, 20));

        IncomeDto inc = new IncomeDto(
                201L, new BigDecimal("5000"), "Salary", "Monthly", LocalDate.of(2026, 12, 1),
                false, LocalDateTime.of(2026, 12, 1, 9, 0));
        BudgetStatusDto budget = new BudgetStatusDto(
                301L, 10L, "Food", new BigDecimal("2000"), new BigDecimal("250"), 12.5,
                "MONTHLY", null, LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31));

        String token = cookieService.createSignedCsrfToken("lite-jwt-token");
        String expectedInput = "<input type=\"hidden\" name=\"_csrf\" value=\"" + token + "\">";

        String dashboardHtml = templates.dashboardView(
                user, "INR", new BigDecimal("4750"), new BigDecimal("5000"), new BigDecimal("250"),
                "2026-12-20", List.of(cat), List.of(exp), List.of(inc), null, null, token);
        assertThat(countOccurrences(dashboardHtml, expectedInput)).isEqualTo(5);

        String budgetsHtml = templates.budgetsView(user, List.of(cat), List.of(budget), null, null, token);
        assertThat(countOccurrences(budgetsHtml, expectedInput)).isEqualTo(3);

        String categoriesHtml = templates.categoriesView(user, List.of(cat), List.of(cat), null, null, token);
        assertThat(countOccurrences(categoriesHtml, expectedInput)).isEqualTo(3);

        String profileHtml = templates.profileView(user, null, null, token);
        assertThat(countOccurrences(profileHtml, expectedInput)).isEqualTo(2);
    }

    private static int countOccurrences(String haystack, String needle) {
        int count = 0;
        int idx = 0;
        while ((idx = haystack.indexOf(needle, idx)) >= 0) {
            count++;
            idx += needle.length();
        }
        return count;
    }
}
