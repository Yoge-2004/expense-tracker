package com.example.expensetracker.domain.user.api;


import com.example.expensetracker.domain.user.api.webauthn.PasskeyRecoveryController;
import com.example.expensetracker.domain.user.dto.recovery.PasskeyRecoveryRequest;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.domain.user.service.recovery.PasskeyRecoveryService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.jwt.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.lang.reflect.Method;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = PasskeyRecoveryController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class PasskeyRecoveryControllerTest {

    @MockitoBean BrowserSessionCookieService browserSessionCookieService;
    @MockitoBean PasskeyRecoveryService passkeyRecoveryService;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    @Autowired MockMvc mockMvc;

    @Test
    void optionsReturnsChallengeWithNoStoreHeaders() throws Exception {
        when(passkeyRecoveryService.startRecovery())
                .thenReturn(Map.of("transactionId", "tx-123", "optionsJson", "{\"challenge\":\"abc\"}"));

        mockMvc.perform(post("/api/webauthn/recovery/options"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(jsonPath("$.transactionId").value("tx-123"))
                .andExpect(jsonPath("$.optionsJson").value("{\"challenge\":\"abc\"}"));

        verify(passkeyRecoveryService).startRecovery();
    }

    @Test
    void optionsHandlesNullServiceResponseGracefully() throws Exception {
        when(passkeyRecoveryService.startRecovery()).thenReturn(null);

        mockMvc.perform(post("/api/webauthn/recovery/options"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$").isEmpty());
    }

    @Test
    void finishResetsPasswordAndEmitsNoStoreHeaders() throws Exception {
        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "transactionId": "tx-123",
                                  "credential": "{\\"id\\":\\"cred-1\\"}",
                                  "newPassword": "StrongPassword!99"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.PRAGMA, "no-cache"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));

        verify(passkeyRecoveryService).resetPassword("tx-123", "{\"id\":\"cred-1\"}", "StrongPassword!99");
    }

    @Test
    void finishRejectsBlankFieldsBeforeService() throws Exception {
        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"\",\"credential\":\"\",\"newPassword\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(passkeyRecoveryService);
    }

    @Test
    void finishRejectsShortAndOversizedPasswordsBeforeService() throws Exception {
        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-1\",\"credential\":\"{}\",\"newPassword\":\"short7!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        String over72 = "P".repeat(73);
        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-1\",\"credential\":\"{}\",\"newPassword\":\"" + over72 + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400));

        verifyNoInteractions(passkeyRecoveryService);
    }

    @Test
    void finishRejectsOversizedTransactionIdAndCredentialBeforeService() throws Exception {
        String longTx = "t".repeat(129);
        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"" + longTx + "\",\"credential\":\"{}\",\"newPassword\":\"ValidPass123!\"}"))
                .andExpect(status().isBadRequest());

        String hugeCred = "c".repeat(16385);
        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-1\",\"credential\":\"" + hugeCred + "\",\"newPassword\":\"ValidPass123!\"}"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(passkeyRecoveryService);
    }

    @Test
    void finishMapsServiceFailuresToExpectedHttpStatuses() throws Exception {
        doThrow(new IllegalArgumentException("Malformed assertion"))
                .when(passkeyRecoveryService).resetPassword("tx-bad", "{}", "ValidPass123!");

        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-bad\",\"credential\":\"{}\",\"newPassword\":\"ValidPass123!\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Malformed assertion"));

        doThrow(new BadCredentialsException("Assertion verification failed"))
                .when(passkeyRecoveryService).resetPassword("tx-unauth", "{}", "ValidPass123!");

        mockMvc.perform(post("/api/webauthn/recovery/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-unauth\",\"credential\":\"{}\",\"newPassword\":\"ValidPass123!\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void requestToStringRedactsSensitiveFields() {
        PasskeyRecoveryRequest req = new PasskeyRecoveryRequest(
                "tx-secret-id", "{\"raw\":\"assertion-secret\"}", "SuperSecretPass!99");
        String rendered = req.toString();

        assertThat(rendered)
                .doesNotContain("tx-secret-id")
                .doesNotContain("assertion-secret")
                .doesNotContain("SuperSecretPass!99")
                .contains("***");
    }

    @Test
    void endpointsDeclareExpectedRateLimits() throws NoSuchMethodException {
        Method options = PasskeyRecoveryController.class.getMethod("options");
        Method finish = PasskeyRecoveryController.class.getMethod("finish", PasskeyRecoveryRequest.class);

        RateLimited optRl = options.getAnnotation(RateLimited.class);
        assertThat(optRl).isNotNull();
        assertThat(optRl.key()).isEqualTo("webauthn-recovery-options");
        assertThat(optRl.maxRequests()).isEqualTo(10);
        assertThat(optRl.windowSeconds()).isEqualTo(600);

        RateLimited finRl = finish.getAnnotation(RateLimited.class);
        assertThat(finRl).isNotNull();
        assertThat(finRl.key()).isEqualTo("webauthn-recovery-finish");
        assertThat(finRl.maxRequests()).isEqualTo(5);
        assertThat(finRl.windowSeconds()).isEqualTo(600);
    }
}
