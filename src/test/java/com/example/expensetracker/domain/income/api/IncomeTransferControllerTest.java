package com.example.expensetracker.domain.income.api;

import com.example.expensetracker.domain.income.service.transfer.IncomeExportService;
import com.example.expensetracker.domain.income.service.transfer.IncomeImportService;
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
        controllers = IncomeTransferController.class,
        excludeFilters = @ComponentScan.Filter(
                type = FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class IncomeTransferControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private UserProfileService userService;
    @MockitoBean private IncomeExportService exportService;
    @MockitoBean private IncomeImportService incomeImportService;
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
    void exportCsvAndJsonEmitSecurityHeaders() throws Exception {
        byte[] csv = "date,source,amount\n2026-12-20,Salary,5000\n".getBytes();
        byte[] json = "[{\"source\":\"Salary\",\"amount\":5000}]".getBytes();
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportIncomesToCsv(user)).thenReturn(csv);
        when(exportService.exportIncomesToJson(user)).thenReturn(json);

        mockMvc.perform(get("/api/incomes/user/7/export/csv"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"incomes.csv\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentTypeCompatibleWith("text/csv"))
                .andExpect(content().bytes(csv));

        mockMvc.perform(get("/api/incomes/user/7/export/json"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"incomes.json\""))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType(MediaType.APPLICATION_JSON))
                .andExpect(content().bytes(json));
    }

    @Test
    void exportNormalizesNullServiceBytesToEmptyBody() throws Exception {
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportIncomesToCsv(user)).thenReturn(null);

        mockMvc.perform(get("/api/incomes/user/7/export/csv"))
                .andExpect(status().isOk())
                .andExpect(header().longValue(HttpHeaders.CONTENT_LENGTH, 0L))
                .andExpect(content().bytes(new byte[0]));
    }

    @Test
    void exportPdfAndExcelResolveTrimmedCurrencyAndNullOnBlank() throws Exception {
        byte[] pdf = new byte[]{1, 2, 3};
        byte[] xlsx = new byte[]{4, 5, 6};
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(exportService.exportIncomesToPdf(user, "INR")).thenReturn(pdf);
        when(exportService.exportIncomesToExcel(user, "EUR")).thenReturn(xlsx);
        when(exportService.exportIncomesToExcel(user, null)).thenReturn(xlsx);

        mockMvc.perform(get("/api/incomes/user/7/export/pdf")
                        .queryParam("currency", " INR ")
                        .header("X-Currency", "USD"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(content().bytes(pdf));

        mockMvc.perform(get("/api/incomes/user/7/export/xlsx")
                        .header("X-Currency", " EUR "))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"incomes.xlsx\""))
                .andExpect(content().bytes(xlsx));

        mockMvc.perform(get("/api/incomes/user/7/export/excel")
                        .header("X-Currency", "   "))
                .andExpect(status().isOk());

        verify(exportService).exportIncomesToPdf(user, "INR");
        verify(exportService).exportIncomesToExcel(user, "EUR");
        verify(exportService).exportIncomesToExcel(user, null);
    }

    @Test
    void importCsvDelegatesAndEmitsNoStoreHeaders() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "incomes.csv", "text/csv", "Date,Source,Amount\n2026-12-20,Salary,5000\n".getBytes());
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(incomeImportService.importIncomesFromCsv(any(), same(user)))
                .thenReturn(Map.of("imported", 1, "failedRows", 0));

        mockMvc.perform(multipart("/api/incomes/user/7/import/csv").file(file))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.imported").value(1));

        verify(incomeImportService).importIncomesFromCsv(any(), same(user));
    }

    @Test
    void importJsonAndXlsxAliasDelegateAndHandleNullMapSafely() throws Exception {
        MockMultipartFile jsonFile = new MockMultipartFile(
                "file", "incomes.json", MediaType.APPLICATION_JSON_VALUE, "[{\"amount\":5000}]".getBytes());
        MockMultipartFile xlsxFile = new MockMultipartFile(
                "file", "incomes.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", new byte[]{1, 2});
        when(userService.findById(7L)).thenReturn(Optional.of(user));
        when(incomeImportService.importIncomesFromJson(any(), same(user)))
                .thenReturn(Map.of("imported", 2));
        when(incomeImportService.importIncomesFromExcel(any(), same(user)))
                .thenReturn(null);

        mockMvc.perform(multipart("/api/incomes/user/7/import/json").file(jsonFile))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.imported").value(2));

        mockMvc.perform(multipart("/api/incomes/user/7/import/xlsx").file(xlsxFile))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(content().json("{}"));

        verify(incomeImportService).importIncomesFromJson(any(), same(user));
        verify(incomeImportService).importIncomesFromExcel(any(), same(user));
    }

    @Test
    void importRejectsForeignUserWithForbidden() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "incomes.csv", "text/csv", "test".getBytes());
        doThrow(new AccessDeniedException("Forbidden")).when(userSecurity).validateUserAccess(99L);

        mockMvc.perform(multipart("/api/incomes/user/99/import/csv").file(file))
                .andExpect(status().isForbidden());

        verifyNoInteractions(userService, incomeImportService);
    }

    @Test
    void importReturnsBadRequestWhenUserNotFound() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "incomes.csv", "text/csv", "test".getBytes());
        when(userService.findById(7L)).thenReturn(Optional.empty());

        mockMvc.perform(multipart("/api/incomes/user/7/import/csv").file(file))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("User not found"));

        verifyNoInteractions(incomeImportService);
    }

    @Test
    void sanitizeForLogStripsControlCharsAndCapsLength() {
        assertThat(IncomeTransferController.sanitizeForLog("EUR\r\nINJECT", 16)).isEqualTo("EURINJECT");
        assertThat(IncomeTransferController.sanitizeForLog("X".repeat(32), 16))
                .isEqualTo("X".repeat(16) + "...");
        assertThat(IncomeTransferController.sanitizeForLog(null, 16)).isEmpty();
        assertThat(IncomeTransferController.resolvePreferredCurrency(" ", " ")).isNull();
    }

    @Test
    void allSevenTransferEndpointsDeclareRateLimited() throws NoSuchMethodException {
        assertRateLimited(IncomeTransferController.class.getMethod("exportCsv", Long.class), "income-export-csv");
        assertRateLimited(IncomeTransferController.class.getMethod("exportJson", Long.class), "income-export-json");
        assertRateLimited(
                IncomeTransferController.class.getMethod("exportPdf", Long.class, String.class, String.class),
                "income-export-pdf");
        assertRateLimited(
                IncomeTransferController.class.getMethod("exportExcel", Long.class, String.class, String.class),
                "income-export-excel");
        assertRateLimited(
                IncomeTransferController.class.getMethod("importCsv", Long.class, MultipartFile.class),
                "income-import-csv");
        assertRateLimited(
                IncomeTransferController.class.getMethod("importJson", Long.class, MultipartFile.class),
                "income-import-json");
        assertRateLimited(
                IncomeTransferController.class.getMethod("importExcel", Long.class, MultipartFile.class),
                "income-import-excel");
    }

    private static void assertRateLimited(Method method, String expectedKey) {
        RateLimited annotation = method.getAnnotation(RateLimited.class);
        assertThat(annotation).as("@RateLimited on %s", method.getName()).isNotNull();
        assertThat(annotation.key()).isEqualTo(expectedKey);
        assertThat(annotation.maxRequests()).isPositive();
        assertThat(annotation.windowSeconds()).isPositive();
    }
}
