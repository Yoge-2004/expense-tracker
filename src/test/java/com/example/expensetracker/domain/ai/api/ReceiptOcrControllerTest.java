package com.example.expensetracker.domain.ai.api;

import com.example.expensetracker.domain.ai.dto.ReceiptTextRequest;
import com.example.expensetracker.domain.ai.service.receipt.ReceiptOcrService;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.multipart.MultipartFile;

import java.lang.reflect.Method;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = ReceiptOcrController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class ReceiptOcrControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;
    @Autowired MockMvc mockMvc;
    @MockitoBean ReceiptOcrService receiptOcrService;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    @Test
    @DisplayName("POST /api/expenses/ocr processes uploaded image with no-store headers")
    void scanReceipt_processesFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "receipt.png", "image/png", "fake-img".getBytes());
        when(receiptOcrService.processReceipt(any())).thenReturn(Map.of(
                "success", true,
                "amount", 45.50,
                "merchant", "Shell Oil",
                "category", "Transportation"
        ));

        mockMvc.perform(multipart("/api/expenses/ocr").file(file))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.amount").value(45.50))
                .andExpect(jsonPath("$.merchant").value("Shell Oil"));
    }

    @Test
    @DisplayName("POST /api/receipts/ocr alias accepts generic octet-stream with allowed extension")
    void scanReceipt_aliasRouteAcceptsAllowedExtension() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "bill.jpg", MediaType.APPLICATION_OCTET_STREAM_VALUE, "fake-jpg".getBytes());
        when(receiptOcrService.processReceipt(any())).thenReturn(Map.of("success", true, "amount", 19.99));

        mockMvc.perform(multipart("/api/receipts/ocr").file(file))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.amount").value(19.99));
    }

    @Test
    @DisplayName("POST /api/expenses/ocr rejects empty file with 400")
    void scanReceipt_rejectsEmptyFile() throws Exception {
        MockMultipartFile emptyFile = new MockMultipartFile("file", "empty.png", "image/png", new byte[0]);

        mockMvc.perform(multipart("/api/expenses/ocr").file(emptyFile))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(receiptOcrService);
    }

    @Test
    @DisplayName("POST /api/expenses/ocr rejects file exceeding 10 MB limit with 400")
    void scanReceipt_rejectsOversizedFile() throws Exception {
        byte[] oversized = new byte[(int) ReceiptOcrController.MAX_RECEIPT_FILE_BYTES + 1];
        MockMultipartFile bigFile = new MockMultipartFile("file", "huge.png", "image/png", oversized);

        mockMvc.perform(multipart("/api/expenses/ocr").file(bigFile))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(receiptOcrService);
    }

    @Test
    @DisplayName("POST /api/expenses/ocr rejects unsupported content types (HTML, SVG) with 400")
    void scanReceipt_rejectsUnsupportedContentTypes() throws Exception {
        MockMultipartFile htmlFile = new MockMultipartFile("file", "evil.html", "text/html", "<html>x</html>".getBytes());
        MockMultipartFile svgFile = new MockMultipartFile("file", "vector.svg", "image/svg+xml", "<svg/>".getBytes());

        mockMvc.perform(multipart("/api/expenses/ocr").file(htmlFile))
                .andExpect(status().isBadRequest());
        mockMvc.perform(multipart("/api/expenses/ocr").file(svgFile))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(receiptOcrService);
    }

    @Test
    @DisplayName("POST /api/expenses/ocr falls back to empty JSON object when service returns null")
    void scanReceipt_nullServiceResultFallsBackToEmptyMap() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "receipt.png", "image/png", "fake-img".getBytes());
        when(receiptOcrService.processReceipt(any())).thenReturn(null);

        mockMvc.perform(multipart("/api/expenses/ocr").file(file))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    @DisplayName("POST /api/receipts/parse-text parses raw text with no-store headers")
    void parseText_parsesDirectText() throws Exception {
        when(receiptOcrService.parseReceiptText("Sample text")).thenReturn(Map.of(
                "amount", 12.00,
                "merchant", "Coffee Shop"
        ));

        mockMvc.perform(post("/api/receipts/parse-text")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Sample text\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.amount").value(12.00))
                .andExpect(jsonPath("$.merchant").value("Coffee Shop"));
    }

    @Test
    @DisplayName("POST /api/expenses/ocr/parse-text alias parses raw text")
    void parseText_aliasRouteWorks() throws Exception {
        when(receiptOcrService.parseReceiptText("Total 80.00")).thenReturn(Map.of("amount", 80.00));

        mockMvc.perform(post("/api/expenses/ocr/parse-text")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Total 80.00\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.amount").value(80.00));
    }

    @Test
    @DisplayName("POST /api/receipts/parse-text rejects missing or blank text with 400")
    void parseText_rejectsMissingOrBlankText() throws Exception {
        mockMvc.perform(post("/api/receipts/parse-text")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/receipts/parse-text")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"   \"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(receiptOcrService);
    }

    @Test
    @DisplayName("POST /api/receipts/parse-text rejects oversized text (>20,000 chars) with 400")
    void parseText_rejectsOversizedText() throws Exception {
        String tooLong = "x".repeat(ReceiptOcrController.MAX_RECEIPT_TEXT_LENGTH + 1);
        mockMvc.perform(post("/api/receipts/parse-text")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"" + tooLong + "\"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(receiptOcrService);
    }

    @Test
    @DisplayName("POST /api/receipts/parse-text falls back to empty JSON object when service returns null")
    void parseText_nullServiceResultFallsBackToEmptyMap() throws Exception {
        when(receiptOcrService.parseReceiptText("Store A")).thenReturn(null);

        mockMvc.perform(post("/api/receipts/parse-text")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\":\"Store A\"}"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    @DisplayName("ReceiptTextRequest.toString() redacts raw receipt text")
    void receiptTextRequest_redactsTextInToString() {
        ReceiptTextRequest req = new ReceiptTextRequest("Sensitive Pharmacy Bill Card ****1234");
        String rendered = req.toString();

        assertFalse(rendered.contains("Sensitive"));
        assertFalse(rendered.contains("1234"));
        assertTrue(rendered.contains("textLength=" + req.text().length()));
    }

    @Test
    @DisplayName("Both ReceiptOcrController endpoints declare @RateLimited annotations")
    void endpoints_declareRateLimitedAnnotations() throws Exception {
        Method scanMethod = ReceiptOcrController.class.getMethod("scanReceipt", MultipartFile.class);
        RateLimited scanLimit = scanMethod.getAnnotation(RateLimited.class);
        assertNotNull(scanLimit);
        assertEquals("receipt-ocr-scan", scanLimit.key());
        assertEquals(15, scanLimit.maxRequests());
        assertEquals(60, scanLimit.windowSeconds());

        Method parseMethod = ReceiptOcrController.class.getMethod("parseText", ReceiptTextRequest.class);
        RateLimited parseLimit = parseMethod.getAnnotation(RateLimited.class);
        assertNotNull(parseLimit);
        assertEquals("receipt-ocr-parse-text", parseLimit.key());
        assertEquals(60, parseLimit.maxRequests());
        assertEquals(60, parseLimit.windowSeconds());
    }
}
