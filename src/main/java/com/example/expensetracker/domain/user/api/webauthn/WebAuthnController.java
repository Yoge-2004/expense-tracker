package com.example.expensetracker.domain.user.api.webauthn;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.user.dto.auth.WebAuthnFinishRequest;
import com.example.expensetracker.domain.user.dto.auth.WebAuthnLoginOptionsRequest;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.service.webauthn.WebAuthnService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * REST controller providing passkey / WebAuthn passwordless authentication endpoints.
 */
@Tag(
    name = "Passkeys (WebAuthn)",
    description = """
        Passwordless sign-in with a device passkey (fingerprint, face or security key).

        **Registering** (signed-in user): call `register/options`, pass the returned options to the
        browser or device, then send the result to `register/finish`.

        **Signing in** (no token needed): call `login/options`, complete the device prompt, then
        send the result to `login/finish` to receive a JWT.

        `status` and `credentials` manage the passkey on the signed-in account.
        """
)
@SecurityRequirement(name = "BearerAuth")
@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/webauthn")
public class WebAuthnController {

    private final WebAuthnService webAuthnService;
    private final UserProfileService users;
    private final BrowserSessionCookieService browserSessionCookieService;

    @Operation(summary = "Passkey status",
            description = "Tells whether the signed-in user has passkeys registered and lists them.")
    @ApiResponse(responseCode = "200", description = "`enabled` flag, user id, count, and registered passkeys")
    @ApiResponse(responseCode = "401", description = "Authentication required")
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status(Authentication authentication) {
        User user = WebAuthnSessionResponder.currentUser(authentication, users);
        List<Map<String, Object>> credentials = webAuthnService.listCredentials(user);
        boolean enabled = !credentials.isEmpty();
        log.info("Checking WebAuthn status for userId={}, enabled={}, count={}", user.getId(), enabled, credentials.size());
        return HttpResponseSupport.noStoreOk(Map.of(
                "enabled", enabled,
                "userId", user.getId(),
                "count", credentials.size(),
                "credentials", credentials));
    }

    @Operation(summary = "List registered passkeys",
            description = "Returns metadata for every passkey bound to the signed-in user.")
    @ApiResponse(responseCode = "200", description = "Passkey list")
    @ApiResponse(responseCode = "401", description = "Authentication required")
    @GetMapping("/credentials")
    public ResponseEntity<List<Map<String, Object>>> listCredentials(Authentication authentication) {
        User user = WebAuthnSessionResponder.currentUser(authentication, users);
        return HttpResponseSupport.noStoreOk(webAuthnService.listCredentials(user));
    }

    @Operation(summary = "Start passkey registration",
            description = "Returns the WebAuthn creation options for the signed-in user. "
                    + "Pass them to the browser or device, then call `register/finish`.")
    @ApiResponse(responseCode = "200", description = "Registration options")
    @ApiResponse(responseCode = "401", description = "Authentication required")
    @ApiResponse(responseCode = "429", description = "Too many passkey registration challenge requests")
    @RateLimited(key = "webauthn-register-options", maxRequests = 15, windowSeconds = 300,
            message = "Too many passkey registration attempts. Please wait %d seconds before trying again.")
    @PostMapping("/register/options")
    public ResponseEntity<Map<String, String>> registrationOptions(Authentication authentication) {
        User user = WebAuthnSessionResponder.currentUser(authentication, users);
        log.info("Initiating WebAuthn registration options for userId={}", user.getId());
        return HttpResponseSupport.noStoreOk(webAuthnService.startRegistration(user));
    }

    @Operation(summary = "Finish passkey registration",
            description = "Verifies the device's response and stores the new passkey.")
    @ApiResponse(responseCode = "200", description = "Passkey registered")
    @ApiResponse(responseCode = "400", description = "Missing or invalid registration response")
    @ApiResponse(responseCode = "401", description = "Authentication required")
    @ApiResponse(responseCode = "429", description = "Too many passkey registration verification attempts")
    @RateLimited(key = "webauthn-register-finish", maxRequests = 15, windowSeconds = 300,
            message = "Too many passkey registration attempts. Please wait %d seconds before trying again.")
    @PostMapping("/register/finish")
    public ResponseEntity<Map<String, String>> registrationFinish(
            Authentication authentication,
            @Valid @RequestBody(required = false) WebAuthnFinishRequest request) {
        User user = WebAuthnSessionResponder.currentUser(authentication, users);
        String txId = request != null ? request.transactionId() : null;
        String cred = request != null ? request.credential() : null;
        String label = request != null ? request.label() : null;
        log.info("Completing WebAuthn registration for userId={}, transactionId={}", user.getId(), sanitizeForLog(txId));
        webAuthnService.finishRegistration(user, txId, cred, label);
        log.info("WebAuthn registration finished successfully for userId={}", user.getId());
        return HttpResponseSupport.noStoreOk(Map.of("message", "Biometric sign-in is now enabled on this device."));
    }

    @Operation(summary = "Start passkey sign-in",
            description = "Returns the WebAuthn request options. Public endpoint, no token needed.")
    @SecurityRequirements
    @ApiResponse(responseCode = "200", description = "Sign-in options")
    @ApiResponse(responseCode = "400", description = "Invalid account identifier")
    @ApiResponse(responseCode = "429", description = "Too many passkey sign-in challenge requests")
    @RateLimited(key = "webauthn-login-options", maxRequests = 15,
            message = "Too many passkey sign-in attempts. Please wait %d seconds before trying again.")
    @PostMapping("/login/options")
    public ResponseEntity<Map<String, String>> loginOptions(
            @Valid @RequestBody(required = false) WebAuthnLoginOptionsRequest body) {
        String identifier = body != null ? body.resolvedIdentifier() : null;
        log.info("Initiating WebAuthn biometric login options (targeted={})", identifier != null);
        Map<String, String> options = identifier != null
                ? webAuthnService.startAuthentication(identifier)
                : webAuthnService.startAuthentication();
        return HttpResponseSupport.noStoreOk(options);
    }

    @Operation(summary = "Finish passkey sign-in",
            description = "Verifies the device's response and, on success, returns a JWT. "
                    + "Public endpoint, no token needed.")
    @SecurityRequirements
    @ApiResponse(responseCode = "200", description = "Authenticated; token returned or browser session cookie issued")
    @ApiResponse(responseCode = "401", description = "Passkey could not be verified")
    @ApiResponse(responseCode = "429", description = "Too many passkey sign-in verification attempts")
    @RateLimited(key = "webauthn-login-finish", windowSeconds = 300,
            message = "Too many passkey sign-in verification attempts. Please wait %d seconds before trying again.")
    @PostMapping("/login/finish")
    public ResponseEntity<Map<String, Object>> loginFinish(
            @Valid @RequestBody(required = false) WebAuthnFinishRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String txId = request != null ? request.transactionId() : null;
        String cred = request != null ? request.credential() : null;
        String safeTxId = sanitizeForLog(txId);
        log.info("Completing WebAuthn biometric login for transactionId={}", safeTxId);
        Map<String, Object> rawResult = webAuthnService.finishAuthentication(txId, cred);
        boolean rememberMe = request == null || !Boolean.FALSE.equals(request.rememberMe());
        Map<String, Object> result = WebAuthnSessionResponder.finalizeLoginResponse(
                rawResult, rememberMe, httpRequest, httpResponse, browserSessionCookieService);
        log.info("WebAuthn biometric login successful for transactionId={}", safeTxId);
        return HttpResponseSupport.noStoreOk(result);
    }

    @Operation(summary = "Remove all passkeys",
            description = "Disables passkey sign-in for the signed-in user.")
    @ApiResponse(responseCode = "204", description = "Passkey removed")
    @ApiResponse(responseCode = "401", description = "Authentication required")
    @ApiResponse(responseCode = "429", description = "Too many passkey removal requests")
    @RateLimited(key = "webauthn-delete-all", windowSeconds = 300,
            message = "Too many passkey removal attempts. Please wait %d seconds before trying again.")
    @DeleteMapping("/credentials")
    public ResponseEntity<Void> disable(Authentication authentication) {
        User user = WebAuthnSessionResponder.currentUser(authentication, users);
        log.info("Disabling WebAuthn credentials for userId={}", user.getId());
        webAuthnService.disableForUser(user);
        log.info("WebAuthn credentials disabled successfully for userId={}", user.getId());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Remove a specific passkey",
            description = "Deletes one registered passkey credential belonging to the signed-in user.")
    @ApiResponse(responseCode = "204", description = "Passkey removed")
    @ApiResponse(responseCode = "401", description = "Authentication required")
    @ApiResponse(responseCode = "404", description = "Passkey not found")
    @ApiResponse(responseCode = "429", description = "Too many passkey removal requests")
    @RateLimited(key = "webauthn-delete-credential", maxRequests = 15, windowSeconds = 300,
            message = "Too many passkey removal attempts. Please wait %d seconds before trying again.")
    @DeleteMapping("/credentials/{id}")
    public ResponseEntity<Void> deleteCredential(
            Authentication authentication,
            @PathVariable("id") Long credentialId) {
        User user = WebAuthnSessionResponder.currentUser(authentication, users);
        webAuthnService.deleteCredential(user, credentialId);
        return ResponseEntity.noContent().build();
    }

    static String sanitizeForLog(String value) {
        return WebAuthnSessionResponder.sanitizeForLog(value);
    }
}
