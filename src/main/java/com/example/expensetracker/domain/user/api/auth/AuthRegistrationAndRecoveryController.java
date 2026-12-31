package com.example.expensetracker.domain.user.api.auth;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.user.dto.auth.RegisterRequest;
import com.example.expensetracker.domain.user.dto.auth.SignupOtpRequest;
import com.example.expensetracker.domain.user.dto.profile.UserDto;
import com.example.expensetracker.domain.user.dto.recovery.ForgotPasswordRequest;
import com.example.expensetracker.domain.user.dto.recovery.ResetPasswordRequest;
import com.example.expensetracker.domain.user.mapper.UserMapper;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.recovery.PasswordResetService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.NoSuchElementException;

/**
 * REST controller handling public account registration, signup OTP dispatch,
 * and password recovery flows under {@code /api/auth}.
 */
@Tag(name = "Authentication", description = "Public account signup, OTP verification, and password recovery endpoints.")
@Slf4j
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/auth")
public class AuthRegistrationAndRecoveryController {

    private final UserRegistrationService userRegistrationService;
    private final JwtService jwtService;
    private final PasswordResetService passwordResetService;
    private final BrowserSessionCookieService browserSessionCookieService;

    @Value("${app.auth.email-verification-enabled:false}")
    private boolean emailVerificationEnabled;

    /** Handles HTTP POST {@code /signup/send-otp} to dispatch a 6-digit signup verification code. */
    @Operation(summary = "Send signup verification OTP", description = """
            Sends a 6-digit email verification code required before account creation.
            Returns a generic response whether or not the email is already registered.
            The code expires in 10 minutes. A new call invalidates any previous code.
            """)
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "OTP request processed"),
            @ApiResponse(responseCode = "429", description = "Too many OTP requests (rate limit exceeded)", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/signup/send-otp")
    @RateLimited(key = "auth-signup-otp", maxRequests = 5, windowSeconds = 300, message = "Too many OTP requests. Please try again in %d seconds.")
    public ResponseEntity<Map<String, String>> sendSignupOtp(
            @Valid @RequestBody SignupOtpRequest request) {
        log.info("Request received to send signup OTP for email={}", LoggingUtils.maskEmail(request.email()));
        passwordResetService.sendSignupOtp(request.email(), request.name());
        return ResponseEntity.ok(Map.of(
                "message", "If this email is eligible, a verification code has been dispatched.",
                "emailVerificationEnabled", String.valueOf(emailVerificationEnabled)));
    }

    /** Handles HTTP POST {@code /register} to create a new user account. */
    @Operation(summary = "Register", description = """
            Creates a new user account. If email verification is enabled, verifies the OTP
            issued by `POST /api/auth/signup/send-otp`.
            Fields: name, username, email, password (min 8 chars), optional securityPin (6 digits), currency.
            """)
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Account created successfully", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = UserDto.class))),
            @ApiResponse(responseCode = "400", description = "Validation failed or email already registered", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(responseCode = "401", description = "OTP is invalid, expired, or already used", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(responseCode = "429", description = "Too many registration attempts (rate limit exceeded)", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/register")
    @RateLimited(key = "auth-register", message = "Too many registration attempts. Please try again in %d seconds.")
    public ResponseEntity<UserDto> register(
            @Valid @RequestBody RegisterRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        // The username is attacker-controlled: sanitize it so CR/LF cannot forge log lines.
        log.info("Registration request received for email={}, username={}",
                LoggingUtils.maskEmail(request.email()), LoggingUtils.sanitize(request.username()));
        boolean hasOtp = request.otp() != null && !request.otp().isBlank();
        if (emailVerificationEnabled || hasOtp) {
            passwordResetService.verifySignupOtp(request.email(), request.otp());
        }

        User user = new User();
        user.setName(request.name());
        user.setUsername(request.username());
        user.setEmail(request.email());
        user.setPassword(request.password());
        user.setCurrency(request.currency());
        if (request.securityPin() != null && !request.securityPin().isBlank()) {
            user.setSecurityPinHash(request.securityPin().trim());
        }
        User registeredUser = userRegistrationService.registerUser(user);
        String token = jwtService.generateToken(registeredUser.getId(), registeredUser.getEmail());
        browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token);
        log.info("User registered successfully with id={}", registeredUser.getId());
        return AuthFlowSupport.noStoreStatus(HttpStatus.CREATED, UserMapper.toDto(registeredUser));
    }

    /** Handles HTTP POST {@code /forgot-password} to initiate password recovery. */
    @Operation(summary = "Request password reset", description = "Initializes password recovery without revealing whether the email "
            + "exists or which recovery factors are configured.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Reset request processed"),
            @ApiResponse(responseCode = "429", description = "Too many password recovery requests (rate limit exceeded)", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/forgot-password")
    @RateLimited(key = "auth-forgot-password", maxRequests = 5, windowSeconds = 300, message = "Too many password recovery requests. Please try again in %d seconds.")
    public ResponseEntity<Map<String, Object>> forgotPassword(
            @Valid @RequestBody ForgotPasswordRequest request) {
        String email = request.email().trim();
        log.info("Password reset request received for email={}", LoggingUtils.maskEmail(email));
        try {
            passwordResetService.requestReset(email);
        } catch (NoSuchElementException _) {
            log.info("Password reset request for unknown account processed without exposing account state");
        }
        return ResponseEntity.ok(Map.of(
                "message", "If an account exists for that email, recovery instructions have been prepared.",
                "emailVerificationEnabled", emailVerificationEnabled));
    }

    /** Handles HTTP PUT {@code /reset-password} to complete a password reset. */
    @Operation(summary = "Reset password", description = "Resets the password given a valid 6-digit Security PIN or email OTP.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Password reset successfully"),
            @ApiResponse(responseCode = "401", description = "Invalid, expired or already-used OTP/PIN. Also returned when no account exists for the "
                    + "email — deliberately indistinguishable, so this endpoint cannot be used to discover "
                    + "which addresses are registered", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(responseCode = "429", description = "Too many password reset attempts (rate limit exceeded)", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PutMapping("/reset-password")
    @RateLimited(key = "auth-reset-password", maxRequests = 5, windowSeconds = 600, message = "Too many password reset attempts. Please try again in %d seconds.")
    public ResponseEntity<Void> resetPassword(
            @Valid @RequestBody ResetPasswordRequest request) {
        log.info("Password reset execution requested for email={}", LoggingUtils.maskEmail(request.email()));
        String code = request.resolveVerificationCode();
        passwordResetService.resetPassword(request.email(), code, request.newPassword());
        log.info("Password successfully updated for email={}", LoggingUtils.maskEmail(request.email()));
        return ResponseEntity.ok().build();
    }
}
