package com.example.expensetracker.domain.expense.api;

import com.example.expensetracker.domain.expense.service.core.BankStatementReconciler;
import com.example.expensetracker.domain.expense.service.transfer.ExpenseExportService;
import com.example.expensetracker.domain.expense.service.transfer.ExpenseImportService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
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
import org.springframework.context.annotation.FilterType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.multipart.MultipartFile;

import java.lang.reflect.Method;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.same;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = ExpenseTransferController.class,
        excludeFilters = @ComponentScan.Filter(
                type = FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class ExpenseTransferControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private ExpenseExportService exportService;
    @MockitoBean private ExpenseImportService expenseImportService;
    @MockitoBean private BankStatementReconciler bankStatementReconciler;
    @MockitoBean private UserProfileService userService;
    @MockitoBean private UserSecurity userSecurity;
    @MockitoBean private JwtService jwtService;
    @MockitoBean private CustomUserDetailsService customUserDetailsService;
    @MockitoBean private BrowserSessionCookieService browserSessionCookieService;

    private User user;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(7L);
        user.setUsername("yoge");
    }

    @Test
    void exportCsvEmitsNoStoreAndNosniffHeaders() throws Exception {
        byte[] csv = "date,category,amount\n2026-12-20,Food,25\n".getBytes();
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportExpensesToCsv(user)).thenReturn(csv);

        mockMvc.perform(get("/api/expenses/user/7/export/csv"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses.csv\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentTypeCompatibleWith("text/csv"))
                .andExpect(content().bytes(csv));

        verify(userSecurity).validateUserAccess(7L);
        verify(exportService).exportExpensesToCsv(user);
    }

    @Test
    void exportJsonReturnsAttachmentWithSecurityHeaders() throws Exception {
        byte[] json = "[{\"amount\":25}]".getBytes();
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportExpensesToJson(user)).thenReturn(json);

        mockMvc.perform(get("/api/expenses/user/7/export/json"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses.json\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(content().bytes(json));

        verify(exportService).exportExpensesToJson(user);
    }

    @Test
    void exportJsonNormalizesNullServiceBytesToEmptyBody() throws Exception {
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportExpensesToJson(user)).thenReturn(null);

        mockMvc.perform(get("/api/expenses/user/7/export/json"))
                .andExpect(status().isOk())
                .andExpect(header().longValue(HttpHeaders.CONTENT_LENGTH, 0L))
                .andExpect(content().bytes(new byte[0]));
    }

    @Test
    void exportPdfTrimsCurrencyParamAndIgnoresBlankHeader() throws Exception {
        byte[] pdf = new byte[]{1, 2, 3};
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportExpensesToPdf(user, "INR")).thenReturn(pdf);

        mockMvc.perform(get("/api/expenses/user/7/export/pdf")
                        .queryParam("currency", "  INR  ")
                        .header("X-Currency", "EUR"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses.pdf\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(content().bytes(pdf));

        verify(exportService).exportExpensesToPdf(user, "INR");
    }

    @Test
    void exportXlsxAliasFallsBackToTrimmedHeaderAndPassesNullWhenBlank() throws Exception {
        byte[] xlsx = new byte[]{4, 5, 6};
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportExpensesToExcel(user, "USD")).thenReturn(xlsx);
        when(exportService.exportExpensesToExcel(user, null)).thenReturn(xlsx);

        mockMvc.perform(get("/api/expenses/user/7/export/xlsx")
                        .header("X-Currency", " USD "))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"expenses.xlsx\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));

        mockMvc.perform(get("/api/expenses/user/7/export/excel")
                        .header("X-Currency", "   "))
                .andExpect(status().isOk());

        verify(exportService).exportExpensesToExcel(user, "USD");
        verify(exportService).exportExpensesToExcel(user, null);
    }

    @Test
    void exportRejectsForeignUserWithForbidden() throws Exception {
        doThrow(new AccessDeniedException("Forbidden")).when(userSecurity).validateUserAccess(99L);

        mockMvc.perform(get("/api/expenses/user/99/export/csv"))
                .andExpect(status().isForbidden());

        verifyNoInteractions(userService, exportService);
    }

    @Test
    void importJsonAndXlsxAliasReturnNoStoreSummary() throws Exception {
        MockMultipartFile jsonFile = new MockMultipartFile(
                "file", "expenses.json", MediaType.APPLICATION_JSON_VALUE, "[{\"amount\":10}]".getBytes());
        MockMultipartFile xlsxFile = new MockMultipartFile(
                "file", "expenses.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", new byte[]{1, 2});
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(expenseImportService.importExpensesFromJson(any(), same(user)))
                .thenReturn(Map.of("imported", 2, "failedRows", 0));
        when(expenseImportService.importExpensesFromExcel(any(), same(user)))
                .thenReturn(Map.of("imported", 3, "failedRows", 1));

        mockMvc.perform(multipart("/api/expenses/user/7/import/json").file(jsonFile))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.imported").value(2));

        mockMvc.perform(multipart("/api/expenses/user/7/import/xlsx").file(xlsxFile))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.imported").value(3))
                .andExpect(jsonPath("$.failedRows").value(1));

        verify(expenseImportService).importExpensesFromJson(any(), same(user));
        verify(expenseImportService).importExpensesFromExcel(any(), same(user));
    }

    @Test
    void reconcileBankStatementHandlesNullResultMapSafely() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "stmt.csv", "text/csv", "test".getBytes());
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(bankStatementReconciler.reconcileBankStatement(any(), same(user))).thenReturn(null);

        mockMvc.perform(multipart("/api/expenses/user/7/import/statement").file(file))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().json("{}"));
    }

    @Test
    void sanitizeForLogStripsControlCharsAndCapsLength() {
        assertThat(ExpenseTransferController.sanitizeForLog("USD\r\nFAKE", 16)).isEqualTo("USDFAKE");
        assertThat(ExpenseTransferController.sanitizeForLog("A".repeat(40), 16))
                .isEqualTo("A".repeat(16) + "...");
        assertThat(ExpenseTransferController.sanitizeForLog(null, 16)).isEmpty();
        assertThat(ExpenseTransferController.resolvePreferredCurrency("  ", "  ")).isNull();
    }

    @Test
    void allEightTransferEndpointsDeclareRateLimited() throws NoSuchMethodException {
        assertRateLimited(ExpenseTransferController.class.getMethod("exportCsv", Long.class), "expense-export-csv");
        assertRateLimited(ExpenseTransferController.class.getMethod("exportJson", Long.class), "expense-export-json");
        assertRateLimited(
                ExpenseTransferController.class.getMethod("exportPdf", Long.class, String.class, String.class),
                "expense-export-pdf");
        assertRateLimited(
                ExpenseTransferController.class.getMethod("exportExcel", Long.class, String.class, String.class),
                "expense-export-excel");
        assertRateLimited(
                ExpenseTransferController.class.getMethod("importCsv", Long.class, MultipartFile.class),
                "expense-import-csv");
        assertRateLimited(
                ExpenseTransferController.class.getMethod("importJson", Long.class, MultipartFile.class),
                "expense-import-json");
        assertRateLimited(
                ExpenseTransferController.class.getMethod("importExcel", Long.class, MultipartFile.class),
                "expense-import-excel");
        assertRateLimited(
                ExpenseTransferController.class.getMethod("reconcileBankStatement", Long.class, MultipartFile.class),
                "expense-import-statement");
    }

    private static void assertRateLimited(Method method, String expectedKey) {
        RateLimited annotation = method.getAnnotation(RateLimited.class);
        assertThat(annotation).as("@RateLimited on %s", method.getName()).isNotNull();
        assertThat(annotation.key()).isEqualTo(expectedKey);
        assertThat(annotation.maxRequests()).isPositive();
        assertThat(annotation.windowSeconds()).isPositive();
    }
}
