package com.example.expensetracker.domain.user.api.webauthn;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.user.dto.recovery.PasskeyRecoveryRequest;
import com.example.expensetracker.domain.user.service.recovery.PasskeyRecoveryService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Public REST controller for WebAuthn passkey-backed password recovery.
 *
 * <p>Both endpoints are strictly rate-limited and emit {@code Cache-Control: no-store} and
 * {@code X-Content-Type-Options: nosniff} headers so challenges and recovery responses are never cached.</p>
 */
@Tag(name = "Passkey Recovery", description = "Password reset flows authenticated with registered WebAuthn passkeys")
@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/webauthn/recovery")
public class PasskeyRecoveryController {


    private final PasskeyRecoveryService passkeyRecoveryService;

    /** Handles HTTP POST {@code /options} to options. */
    @Operation(summary = "Start password reset with a passkey",
            description = "Issues a single-use WebAuthn assertion challenge without revealing account existence.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Recovery challenge generated",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE)),
        @ApiResponse(responseCode = "429", description = "Too many recovery option requests",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/options")
    @RateLimited(key = "webauthn-recovery-options", windowSeconds = 600, message = "Too many attempts. Please try again in %d seconds.")
    public ResponseEntity<Map<String, String>> options() {
        Map<String, String> raw = passkeyRecoveryService.startRecovery();
        Map<String, String> challenge = raw != null ? raw : Map.of();
        log.info("Issued passkey recovery challenge");
        return noStoreOk().body(challenge);
    }

    /** Handles HTTP POST {@code /finish} to finish. */
    @Operation(summary = "Reset password with a signed passkey assertion",
            description = "Verifies the single-use user-verified passkey assertion and sets the new password.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Password reset successfully"),
        @ApiResponse(responseCode = "400", description = "Invalid request or malformed assertion",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Passkey assertion failed verification",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many password reset attempts",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/finish")
    @RateLimited(key = "webauthn-recovery-finish", maxRequests = 5, windowSeconds = 600, message = "Too many password reset attempts. Please try again in %d seconds.")
    public ResponseEntity<Void> finish(@Valid @RequestBody PasskeyRecoveryRequest request) {
        passkeyRecoveryService.resetPassword(request.transactionId(), request.credential(), request.newPassword());
        log.info("Completed passkey recovery password reset");
        return noStoreOk().build();
    }

    private static ResponseEntity.BodyBuilder noStoreOk() {
        return HttpResponseSupport.noStoreOk();
    }
}
