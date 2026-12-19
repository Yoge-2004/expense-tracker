package com.example.expensetracker.domain.user.api;

import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.Map;

import com.example.expensetracker.domain.user.dto.WebAuthnFinishRequest;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.service.webauthn.WebAuthnService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;

/**
 * REST controller providing passkey / WebAuthn passwordless authentication endpoints.
 *
 * <p>Flow:
 * <ul>
 *   <li><b>Registration:</b> authenticated user calls {@code /register/options} to obtain the
 *       PublicKeyCredentialCreationOptions challenge, then submits the authenticator response
 *       to {@code /register/finish} to bind the credential to their account.</li>
 *   <li><b>Login:</b> unauthenticated visitor calls {@code /login/options} to get the assertion
 *       challenge, then presents the signed assertion to {@code /login/finish} which validates
 *       the signature and generates a JWT.</li>
 * </ul>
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
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> status(Authentication authentication) {
        User user = currentUser(authentication);
        List<Map<String, Object>> credentials = webAuthnService.listCredentials(user);
        boolean enabled = !credentials.isEmpty() || webAuthnService.isWebAuthnEnabled(user);
        log.info("Checking WebAuthn status for userId={}, enabled={}, count={}", user.getId(), enabled, credentials.size());
        return ResponseEntity.ok(Map.of(
                "enabled", enabled,
                "userId", user.getId(),
                "count", credentials.size(),
                "credentials", credentials));
    }

    @Operation(summary = "List registered passkeys",
            description = "Returns metadata for every passkey bound to the signed-in user.")
    @ApiResponse(responseCode = "200", description = "Passkey list")
    @GetMapping("/credentials")
    public ResponseEntity<List<Map<String, Object>>> listCredentials(Authentication authentication) {
        User user = currentUser(authentication);
        return ResponseEntity.ok(webAuthnService.listCredentials(user));
    }

    @Operation(summary = "Start passkey registration",
            description = "Returns the WebAuthn creation options for the signed-in user. "
                    + "Pass them to the browser or device, then call `register/finish`.")
    @ApiResponse(responseCode = "200", description = "Registration options")
    @PostMapping("/register/options")
    public ResponseEntity<Map<String, String>> registrationOptions(Authentication authentication) {
        User user = currentUser(authentication);
        log.info("Initiating WebAuthn registration options for userId={}", user.getId());
        return ResponseEntity.ok(webAuthnService.startRegistration(user));
    }

    @Operation(summary = "Finish passkey registration",
            description = "Verifies the device's response and stores the new passkey.")
    @ApiResponse(responseCode = "200", description = "Passkey registered")
    @ApiResponse(responseCode = "400", description = "Missing or invalid registration response")
    @PostMapping("/register/finish")
    public ResponseEntity<Map<String, String>> registrationFinish(
        Authentication authentication,
        @Valid @RequestBody(required = false) WebAuthnFinishRequest request
    ) {
        User user = currentUser(authentication);
        String txId = request != null ? request.transactionId() : null;
        String cred = request != null ? request.credential() : null;
        String label = request != null ? request.label() : null;
        log.info("Completing WebAuthn registration for userId={}, transactionId={}", user.getId(), txId);
        webAuthnService.finishRegistration(user, txId, cred, label);
        log.info("WebAuthn registration finished successfully for userId={}", user.getId());
        return ResponseEntity.ok(Map.of("message", "Biometric sign-in is now enabled on this device."));
    }

    @Operation(summary = "Start passkey sign-in",
            description = "Returns the WebAuthn request options. Public endpoint, no token needed.")
    @SecurityRequirements
    @ApiResponse(responseCode = "200", description = "Sign-in options")
    @ApiResponse(responseCode = "429", description = "Too many passkey sign-in challenge requests")
    @RateLimited(key = "webauthn-login-options", maxRequests = 15, windowSeconds = 60,
            message = "Too many passkey sign-in attempts. Please wait %d seconds before trying again.")
    @PostMapping("/login/options")
    public ResponseEntity<Map<String, String>> loginOptions(
            @RequestBody(required = false) Map<String, String> body) {
        String identifier = null;
        if (body != null) {
            String candidate = body.get("identifier");
            if (candidate == null || candidate.isBlank()) {
                candidate = body.get("email");
            }
            if (candidate != null && !candidate.isBlank()) {
                identifier = candidate.trim();
            }
        }
        log.info("Initiating WebAuthn biometric login options (targeted={})", identifier != null);
        Map<String, String> options = identifier != null
                ? webAuthnService.startAuthentication(identifier)
                : webAuthnService.startAuthentication();
        return ResponseEntity.ok(options);
    }

    @Operation(summary = "Finish passkey sign-in",
            description = "Verifies the device's response and, on success, returns a JWT. "
                    + "Public endpoint, no token needed.")
    @SecurityRequirements
    @ApiResponse(responseCode = "200", description = "Authenticated; token returned")
    @ApiResponse(responseCode = "401", description = "Passkey could not be verified")
    @ApiResponse(responseCode = "429", description = "Too many passkey sign-in verification attempts")
    @RateLimited(key = "webauthn-login-finish", maxRequests = 10, windowSeconds = 300,
            message = "Too many passkey sign-in verification attempts. Please wait %d seconds before trying again.")
    @PostMapping("/login/finish")
    public ResponseEntity<Map<String, Object>> loginFinish(
            @Valid @RequestBody(required = false) WebAuthnFinishRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String txId = request != null ? request.transactionId() : null;
        String cred = request != null ? request.credential() : null;
        log.info("Completing WebAuthn biometric login for transactionId={}", txId);
        Map<String, Object> result = new java.util.LinkedHashMap<>(webAuthnService.finishAuthentication(txId, cred));
        String token = (String) result.get("token");
        boolean rememberMe = request == null || !Boolean.FALSE.equals(request.rememberMe());
        if (token != null) {
            boolean issued = rememberMe
                    ? browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token)
                    : browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token, false);
            if (issued) {
                result.remove("token");
            }
        }
        log.info("WebAuthn biometric login successful for transactionId={}", txId);
        return ResponseEntity.ok(result);
    }

    @Operation(summary = "Remove all passkeys",
            description = "Disables passkey sign-in for the signed-in user.")
    @ApiResponse(responseCode = "204", description = "Passkey removed")
    @DeleteMapping("/credentials")
    public ResponseEntity<Void> disable(Authentication authentication) {
        User user = currentUser(authentication);
        log.info("Disabling WebAuthn credentials for userId={}", user.getId());
        webAuthnService.disableForUser(user);
        log.info("WebAuthn credentials disabled successfully for userId={}", user.getId());
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Remove a specific passkey",
            description = "Deletes one registered passkey credential belonging to the signed-in user.")
    @ApiResponse(responseCode = "204", description = "Passkey removed")
    @DeleteMapping("/credentials/{id}")
    public ResponseEntity<Void> deleteCredential(
            Authentication authentication,
            @PathVariable("id") Long credentialId) {
        User user = currentUser(authentication);
        webAuthnService.deleteCredential(user, credentialId);
        return ResponseEntity.noContent().build();
    }

    private User currentUser(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            log.warn("WebAuthn endpoint accessed without valid authentication");
            throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.UNAUTHORIZED, "Authentication required."
            );
        }
        return users.findByIdentifier(authentication.getName())
            .orElseThrow(() -> {
                log.warn("WebAuthn principal '{}' not found in database", LoggingUtils.maskEmail(authentication.getName()));
                return new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.UNAUTHORIZED, "User account not found."
                );
            });
    }
}
