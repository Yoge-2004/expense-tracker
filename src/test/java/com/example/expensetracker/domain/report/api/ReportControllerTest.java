package com.example.expensetracker.domain.report.api;

import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.report.service.monthly.MonthlyReportService;
import com.example.expensetracker.domain.report.service.transfer.ExportService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserService;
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
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Collections;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = ReportController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class ReportControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired private MockMvc mockMvc;

    @MockitoBean private MonthlyReportService monthlyReportService;
    @MockitoBean private ExportService exportService;
    @MockitoBean private UserService userService;
    @MockitoBean private UserSecurity userSecurity;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;

    private MonthlyReportDto createSampleReportDto(int year, int month) {
        return new MonthlyReportDto(
                year + "-" + month,
                year,
                month,
                new BigDecimal("2000.00"),
                new BigDecimal("5000.00"),
                new BigDecimal("3000.00"),
                60.0,
                "INR",
                12,
                new BigDecimal("66.67"),
                new BigDecimal("500.00"),
                "Groceries",
                new BigDecimal("100.00"),
                Collections.singletonList("Great savings rate!"),
                90,
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList(),
                Collections.emptyList()
        );
    }

    @Test
    @DisplayName("GET /api/reports/monthly/user/{userId} returns monthly report JSON with no-store headers")
    void testGetMonthlyReportJson() throws Exception {
        MonthlyReportDto dto = createSampleReportDto(2026, 9);

        when(monthlyReportService.generateMonthlyReport(eq(1L), eq(2026), eq(9)))
                .thenReturn(dto);

        mockMvc.perform(get("/api/reports/monthly/user/1")
                        .param("year", "2026")
                        .param("month", "9"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.year").value(2026))
                .andExpect(jsonPath("$.month").value(9))
                .andExpect(jsonPath("$.totalIncome").value(5000.00))
                .andExpect(jsonPath("$.totalOutflow").value(2000.00))
                .andExpect(jsonPath("$.netCashFlow").value(3000.00))
                .andExpect(jsonPath("$.savingsRate").value(60.0));

        verify(userSecurity).validateUserAccess(1L);
        verify(monthlyReportService).generateMonthlyReport(1L, 2026, 9);
    }

    @Test
    @DisplayName("GET /api/reports/monthly/user/{userId} defaults to current UTC year and month when omitted")
    void testGetMonthlyReportJson_DefaultsCurrentDate() throws Exception {
        LocalDate now = LocalDate.now(Clock.systemUTC());
        MonthlyReportDto dto = createSampleReportDto(now.getYear(), now.getMonthValue());

        when(monthlyReportService.generateMonthlyReport(eq(1L), eq(now.getYear()), eq(now.getMonthValue())))
                .thenReturn(dto);

        mockMvc.perform(get("/api/reports/monthly/user/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.year").value(now.getYear()))
                .andExpect(jsonPath("$.month").value(now.getMonthValue()));

        verify(userSecurity).validateUserAccess(1L);
    }

    @Test
    @DisplayName("GET /api/reports/monthly/user/{userId} rejects out-of-range year or month with 400")
    void testGetMonthlyReportRejectsInvalidPeriod() throws Exception {
        mockMvc.perform(get("/api/reports/monthly/user/1")
                        .param("year", "1900")
                        .param("month", "6"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Year must be between 1970 and 2100"));

        mockMvc.perform(get("/api/reports/monthly/user/1")
                        .param("year", "2026")
                        .param("month", "13"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Month must be between 1 and 12"));

        verifyNoInteractions(monthlyReportService);
    }

    @Test
    @DisplayName("GET /api/reports/monthly/user/{userId}/html returns sandboxed HTML with no-store headers")
    void testGetMonthlyReportHtml() throws Exception {
        String htmlContent = "<!DOCTYPE html><html><body>Report for User 1</body></html>";
        when(monthlyReportService.generateMonthlyReportHtml(eq(1L), eq(2026), eq(9)))
                .thenReturn(htmlContent);

        mockMvc.perform(get("/api/reports/monthly/user/1/html")
                        .param("year", "2026")
                        .param("month", "9"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Content-Security-Policy", containsString("sandbox")))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=\"financial-report-2026-9.html\""))
                .andExpect(content().string(htmlContent));

        verify(userSecurity).validateUserAccess(1L);
    }

    @Test
    @DisplayName("POST /api/reports/monthly/user/{userId}/send-email triggers monthly report delivery")
    void testSendMonthlyReportEmail() throws Exception {
        mockMvc.perform(post("/api/reports/monthly/user/1/send-email")
                        .param("year", "2026")
                        .param("month", "9"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.message").value("Monthly report email successfully sent."));

        verify(userSecurity).validateUserAccess(1L);
        verify(monthlyReportService).sendMonthlyReportEmail(1L, 2026, 9);
    }

    @Test
    @DisplayName("GET /api/reports/user/{userId}/export/excel streams the financial statement workbook")
    void testExportExcel() throws Exception {
        byte[] dummyBytes = "DummyExcelData".getBytes();
        User user = new User();
        user.setId(1L);
        when(userService.findById(1L)).thenReturn(Optional.of(user));
        when(exportService.exportFinancialStatementExcel(user, "INR")).thenReturn(dummyBytes);

        mockMvc.perform(get("/api/reports/user/1/export/excel"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"financial-summary.xlsx\""))
                .andExpect(content().bytes(dummyBytes));

        verify(exportService).exportFinancialStatementExcel(user, "INR");
    }

    @Test
    @DisplayName("GET /api/reports/user/{userId}/export/excel normalizes X-Currency header fallback")
    void testExportExcelUsesNormalizedCurrencyHeader() throws Exception {
        byte[] dummyBytes = "ExcelEur".getBytes();
        User user = new User();
        user.setId(1L);
        when(userService.findById(1L)).thenReturn(Optional.of(user));
        when(exportService.exportFinancialStatementExcel(user, "EUR")).thenReturn(dummyBytes);

        mockMvc.perform(get("/api/reports/user/1/export/xlsx")
                        .header("X-Currency", " eur "))
                .andExpect(status().isOk())
                .andExpect(content().bytes(dummyBytes));

        verify(exportService).exportFinancialStatementExcel(user, "EUR");
    }

    @Test
    @DisplayName("GET /api/reports/user/{userId}/export/pdf streams the financial statement with requested currency")
    void testExportPdf() throws Exception {
        byte[] dummyPdfBytes = "%PDF-1.4 DummyPdf".getBytes();
        User user = new User();
        user.setId(1L);
        when(userService.findById(1L)).thenReturn(Optional.of(user));
        when(exportService.exportFinancialStatementPdf(user, "USD")).thenReturn(dummyPdfBytes);

        mockMvc.perform(get("/api/reports/user/1/export/pdf")
                        .param("currency", "USD"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"financial-statement.pdf\""))
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(content().bytes(dummyPdfBytes));

        verify(exportService).exportFinancialStatementPdf(user, "USD");
    }

    @Test
    @DisplayName("GET /api/reports/user/{userId}/export/pdf rejects invalid currency code before user lookup")
    void testExportPdfRejectsInvalidCurrency() throws Exception {
        mockMvc.perform(get("/api/reports/user/1/export/pdf")
                        .param("currency", "US$1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Currency must be a 3-letter ISO 4217 code"));

        verifyNoInteractions(userService, exportService);
    }

    @Test
    @DisplayName("GET /api/reports/user/{userId}/export/excel returns 400 when user missing and handles null payload")
    void testExportExcelMissingUserAndNullPayload() throws Exception {
        when(userService.findById(99L)).thenReturn(Optional.empty());
        mockMvc.perform(get("/api/reports/user/99/export/excel"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("User not found"));

        User user = new User();
        user.setId(1L);
        when(userService.findById(1L)).thenReturn(Optional.of(user));
        when(exportService.exportFinancialStatementExcel(user, "INR")).thenReturn(null);

        mockMvc.perform(get("/api/reports/user/1/export/excel"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_LENGTH, "0"));
    }

    @Test
    @DisplayName("Foreign user access returns 403 before invoking report or export services")
    void testForeignUserAccessReturnsForbidden() throws Exception {
        doThrow(new AccessDeniedException("Access denied")).when(userSecurity).validateUserAccess(42L);

        mockMvc.perform(get("/api/reports/monthly/user/42"))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/reports/user/42/export/pdf"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(monthlyReportService, userService, exportService);
    }

    @Test
    @DisplayName("Heavy export and email endpoints declare expected @RateLimited annotations")
    void testHeavyAndEmailEndpointsDeclareRateLimits() throws NoSuchMethodException {
        Method html = ReportController.class.getMethod(
                "getMonthlyReportHtml", Long.class, Integer.class, Integer.class);
        Method email = ReportController.class.getMethod(
                "sendMonthlyReportEmail", Long.class, Integer.class, Integer.class);
        Method excel = ReportController.class.getMethod(
                "exportFinancialStatementExcel", Long.class, String.class, HttpHeaders.class);
        Method pdf = ReportController.class.getMethod(
                "exportFinancialStatementPdf", Long.class, String.class, HttpHeaders.class);

        assertRateLimit(html, "report-monthly-html", 20, 60);
        assertRateLimit(email, "report-monthly-email", 5, 300);
        assertRateLimit(excel, "report-export-excel", 10, 60);
        assertRateLimit(pdf, "report-export-pdf", 10, 60);
    }

    @Test
    @DisplayName("ReportController does not declare class-level @Transactional")
    void testControllerDoesNotDeclareClassLevelTransactional() {
        assertThat(ReportController.class.getAnnotation(Transactional.class)).isNull();
    }

    private static void assertRateLimit(Method method, String key, int maxRequests, int windowSeconds) {
        RateLimited rl = method.getAnnotation(RateLimited.class);
        assertThat(rl).isNotNull();
        assertThat(rl.key()).isEqualTo(key);
        assertThat(rl.maxRequests()).isEqualTo(maxRequests);
        assertThat(rl.windowSeconds()).isEqualTo(windowSeconds);
    }
}
