package com.example.expensetracker.domain.user.api;

import com.example.expensetracker.infrastructure.security.BrowserSessionCookieService;
import com.example.expensetracker.domain.user.service.profile.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.Authentication;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import java.util.Map;
import java.util.Optional;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.service.webauthn.WebAuthnService;
import com.example.expensetracker.domain.user.security.CustomUserDetailsService;
import com.example.expensetracker.infrastructure.security.JwtAuthenticationFilter;
import com.example.expensetracker.infrastructure.security.JwtService;




@WebMvcTest(
        controllers = WebAuthnController.class,
        excludeFilters = @ComponentScan.Filter(
                type = org.springframework.context.annotation.FilterType.ASSIGNABLE_TYPE,
                classes = JwtAuthenticationFilter.class))
@AutoConfigureMockMvc(addFilters = false)
class WebAuthnControllerTest {
    @MockitoBean UserService userService;
    @MockitoBean BrowserSessionCookieService browserSessionCookieService;

    @Autowired MockMvc mockMvc;

    @MockitoBean WebAuthnService webAuthnService;
    @MockitoBean JwtService jwtService;
    @MockitoBean CustomUserDetailsService customUserDetailsService;

    private User user;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(7L);
        user.setEmail("jane@example.com");
        user.setUsername("jane_01");
        SecurityContextHolder.clearContext();
    }

    @Test
    void registrationOptionsRequiresAuthenticatedUserAndFindsByEmail() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "jane@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("jane@example.com")).thenReturn(Optional.of(user));
        when(webAuthnService.startRegistration(user)).thenReturn(Map.of("transactionId", "tx-1", "challenge", "abc"));

        mockMvc.perform(post("/api/webauthn/register/options").principal(authentication))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").value("tx-1"))
                .andExpect(jsonPath("$.challenge").value("abc"));

        verify(webAuthnService).startRegistration(user);
        verify(userService).findByIdentifier("jane@example.com");
    }

    @Test
    void registrationOptionsResolvesUsernamePrincipalThroughIdentifierLookup() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken("jane_01", null, java.util.List.of());
        when(userService.findByIdentifier("jane_01")).thenReturn(Optional.of(user));
        when(webAuthnService.startRegistration(user)).thenReturn(Map.of("transactionId", "tx-2"));

        mockMvc.perform(post("/api/webauthn/register/options").principal(authentication))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").value("tx-2"));

        verify(webAuthnService).startRegistration(user);
        verify(userService).findByIdentifier("jane_01");
    }

    @Test
    void registrationOptionsRejectsAnonymousRequests() throws Exception {
        mockMvc.perform(post("/api/webauthn/register/options"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Authentication required."));

        verifyNoInteractions(userService, webAuthnService);
    }

    @Test
    void registrationOptionsRejectsUnknownAuthenticatedUser() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "missing@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("missing@example.com")).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/webauthn/register/options").principal(authentication))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("User account not found."));

        verifyNoInteractions(webAuthnService);
    }

    @Test
    void registrationFinishPassesTransactionAndCredentialToService() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "jane@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("jane@example.com")).thenReturn(Optional.of(user));

        mockMvc.perform(post("/api/webauthn/register/finish")
                        .principal(authentication)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-1\",\"credential\":\"cred-json\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Biometric sign-in is now enabled on this device."));

        verify(webAuthnService).finishRegistration(user, "tx-1", "cred-json", null);
    }

    @Test
    void registrationFinishAllowsNullFieldsToReachServiceForValidation() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "jane@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("jane@example.com")).thenReturn(Optional.of(user));

        mockMvc.perform(post("/api/webauthn/register/finish")
                        .principal(authentication)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk());

        verify(webAuthnService).finishRegistration(user, null, null, null);
    }

    @Test
    void loginOptionsDoesNotRequireExistingUserLookupAndReturnsChallengeData() throws Exception {
        when(webAuthnService.startAuthentication())
                .thenReturn(Map.of("transactionId", "tx-9", "challenge", "challenge"));

        mockMvc.perform(post("/api/webauthn/login/options"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").value("tx-9"))
                .andExpect(jsonPath("$.challenge").value("challenge"));

        verify(webAuthnService).startAuthentication();
        verifyNoInteractions(userService);
    }

    @Test
    void loginFinishDelegatesTransactionAndCredential() throws Exception {
        when(webAuthnService.finishAuthentication("tx-9", "cred-json"))
                .thenReturn(Map.of("token", "jwt", "userId", 7));

        mockMvc.perform(post("/api/webauthn/login/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-9\",\"credential\":\"cred-json\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").value("jwt"))
                .andExpect(jsonPath("$.userId").value(7));

        verify(webAuthnService).finishAuthentication("tx-9", "cred-json");
    }

    @Test
    void disableCredentialsRequiresAuthenticatedUserAndDeletesForResolvedAccount() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "jane@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("jane@example.com")).thenReturn(Optional.of(user));

        mockMvc.perform(delete("/api/webauthn/credentials").principal(authentication))
                .andExpect(status().isNoContent());

        verify(webAuthnService).disableForUser(user);
    }

    @Test
    void disableCredentialsRejectsUnknownUser() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "missing@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("missing@example.com")).thenReturn(Optional.empty());

        mockMvc.perform(delete("/api/webauthn/credentials").principal(authentication))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("User account not found."));

        verifyNoInteractions(webAuthnService);
    }

    @Test
    void loginFinishRemovesRawTokenFromBodyInBrowserCookieMode() throws Exception {
        when(webAuthnService.finishAuthentication("tx-browser", "cred-json"))
                .thenReturn(Map.of("token", "secret-jwt", "userId", 7));
        when(browserSessionCookieService.issueIfBrowser(any(), any(), eq("secret-jwt"))).thenReturn(true);

        mockMvc.perform(post("/api/webauthn/login/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-browser\",\"credential\":\"cred-json\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(7))
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    @Test
    void loginFinishRejectsOversizedTransactionIdViaBeanValidation() throws Exception {
        String tooLongTxId = "a".repeat(129);
        mockMvc.perform(post("/api/webauthn/login/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"" + tooLongTxId + "\",\"credential\":\"cred-json\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("transactionId: Transaction id is too long"));

        verifyNoInteractions(webAuthnService);
    }

    @Test
    void loginOptionsWithIdentifierDelegatesToTargetedAuthentication() throws Exception {
        when(webAuthnService.startAuthentication("jane@example.com"))
                .thenReturn(Map.of("transactionId", "tx-id", "publicKey", "{}"));

        mockMvc.perform(post("/api/webauthn/login/options")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"  jane@example.com  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactionId").value("tx-id"));

        verify(webAuthnService).startAuthentication("jane@example.com");
    }

    @Test
    void deleteSingleCredentialDelegatesToService() throws Exception {
        Authentication authentication = new UsernamePasswordAuthenticationToken(
                "jane@example.com", null, java.util.List.of());
        when(userService.findByIdentifier("jane@example.com")).thenReturn(Optional.of(user));

        mockMvc.perform(delete("/api/webauthn/credentials/55").principal(authentication))
                .andExpect(status().isNoContent());

        verify(webAuthnService).deleteCredential(user, 55L);
    }

    @Test
    void loginFinishWithRememberFalseRequestsEphemeralCookie() throws Exception {
        when(webAuthnService.finishAuthentication("tx-eph", "cred-json"))
                .thenReturn(Map.of("token", "ephemeral-jwt", "userId", 7));
        when(browserSessionCookieService.issueIfBrowser(any(), any(), eq("ephemeral-jwt"), eq(false)))
                .thenReturn(true);

        mockMvc.perform(post("/api/webauthn/login/finish")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"transactionId\":\"tx-eph\",\"credential\":\"cred-json\",\"rememberMe\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(7))
                .andExpect(jsonPath("$.token").doesNotExist());

        verify(browserSessionCookieService).issueIfBrowser(any(), any(), eq("ephemeral-jwt"), eq(false));
    }

    @Test
    void publicLoginEndpointsDeclareExplicitRateLimits() throws NoSuchMethodException {
        var loginOptionsRateLimit = WebAuthnController.class
                .getMethod("loginOptions", java.util.Map.class)
                .getAnnotation(com.example.expensetracker.infrastructure.security.RateLimited.class);
        var loginFinishRateLimit = WebAuthnController.class
                .getMethod("loginFinish",
                        com.example.expensetracker.domain.user.dto.WebAuthnFinishRequest.class,
                        jakarta.servlet.http.HttpServletRequest.class,
                        jakarta.servlet.http.HttpServletResponse.class)
                .getAnnotation(com.example.expensetracker.infrastructure.security.RateLimited.class);

        org.assertj.core.api.Assertions.assertThat(loginOptionsRateLimit).isNotNull();
        org.assertj.core.api.Assertions.assertThat(loginOptionsRateLimit.key()).isEqualTo("webauthn-login-options");
        org.assertj.core.api.Assertions.assertThat(loginFinishRateLimit).isNotNull();
        org.assertj.core.api.Assertions.assertThat(loginFinishRateLimit.key()).isEqualTo("webauthn-login-finish");
    }
}
