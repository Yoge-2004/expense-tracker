package com.example.expensetracker.domain.user.api.auth;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.user.dto.auth.AuthResponse;
import com.example.expensetracker.domain.user.dto.auth.LoginRequest;
import com.example.expensetracker.domain.user.dto.auth.OAuthRequest;
import com.example.expensetracker.domain.user.dto.profile.BrowserProfileDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.profile.account.UserAccountManagementService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptGuard;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.oauth.GoogleIdTokenVerifier;
import com.example.expensetracker.infrastructure.security.oauth.GoogleOAuthProperties;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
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
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * REST controller handling credential login, browser session lifecycle,
 * public auth config, and Google OAuth sign-in under {@code /api/auth}.
 * Registration and password recovery live in {@link AuthRegistrationAndRecoveryController}.
 *
 * @author Yogeshwaran
 */
@Tag(name = "Authentication", description = """
        Handles credential login, browser session management, public auth configuration, and Google OAuth sign-in.
        After a successful login the server returns a signed **JWT Bearer token** or sets an HttpOnly session cookie.
        """)
@Slf4j
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthenticationManager authenticationManager;
    private final UserProfileService userProfileService;
    private final UserRegistrationService userRegistrationService;
    private final UserAccountManagementService userAccountManagementService;
    private final JwtService jwtService;
    private final GoogleIdTokenVerifier googleIdTokenVerifier;
    private final LoginAttemptGuard loginAttemptGuard;
    private final BrowserSessionCookieService browserSessionCookieService;
    private final ObjectProvider<GoogleOAuthProperties> googleOAuthPropertiesProvider;

    @Value("${app.auth.email-verification-enabled:false}")
    private boolean emailVerificationEnabled;

    @Value("${google.oauth.client-id:}")
    private String googleClientId;

    @Value("${app.admin.bootstrap.email:${ADMIN_EMAIL:}}")
    private String adminEmail;

    /** Handles HTTP GET {@code /config} to get auth config. */
    @Operation(summary = "Get auth configuration", description = "Returns public configuration flags like whether email OTP verification is required.")
    @ApiResponse(responseCode = "200", description = "Authentication configuration returned")
    @SecurityRequirements
    @GetMapping("/config")
    public ResponseEntity<Map<String, Object>> getAuthConfig() {
        String resolvedGoogleClientId = AuthFlowSupport.resolvePrimaryGoogleClientId(
                googleOAuthPropertiesProvider, googleClientId);
        boolean googleEnabled = !resolvedGoogleClientId.isEmpty();
        log.debug("Auth configuration requested: emailVerificationEnabled={}, googleOAuthEnabled={}",
                emailVerificationEnabled, googleEnabled);
        return ResponseEntity.ok(Map.of(
                "emailVerificationEnabled", emailVerificationEnabled,
                "googleOAuthEnabled", googleEnabled,
                "googleClientId", resolvedGoogleClientId));
    }

    /** Handles HTTP POST {@code /login} to authenticate a user with credentials. */
    @Operation(summary = "Login with credentials", description = """
            Authenticates a user by email/username and password.
            Returns a signed JWT Bearer token (or sets an HttpOnly session cookie in browser mode).
            Rate limited per IP address and per account after repeated failures.
            """)
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Authentication successful", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = AuthResponse.class), examples = @ExampleObject(name = "auth-login-200", value = """
                    {"token": "eyJ...", "userId": 1, "name": "John Doe", "username": "johndoe", "email": "john@example.com", "currency": "INR", "hasSecurityPin": false, "profilePictureUrl": null, "role": "USER"}
                    """))),
            @ApiResponse(responseCode = "401", description = "Invalid email or password", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(responseCode = "400", description = "Request body is missing required fields", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(responseCode = "429", description = "Too many login attempts (rate limit exceeded)", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/login")
    @RateLimited(key = "auth-login", message = "Too many login attempts. Please try again in %d seconds.")
    public ResponseEntity<AuthResponse> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String identifier = request.email() != null ? request.email().trim() : "";
        log.info("Login attempt received for user identifier={}", LoggingUtils.maskEmail(identifier));
        loginAttemptGuard.checkAllowed(identifier, httpRequest);
        String canonicalLockKey = null;
        if (!identifier.contains("@") && !identifier.isBlank()) {
            canonicalLockKey = userProfileService.findByIdentifier(identifier)
                    .map(User::getEmail).filter(e -> !e.isBlank()).orElse(null);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(identifier)) {
                loginAttemptGuard.checkAllowed(canonicalLockKey, httpRequest);
            }
        }
        Authentication auth;
        try {
            auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(identifier, request.password()));
        } catch (BadCredentialsException ex) {
            loginAttemptGuard.recordFailure(identifier, httpRequest);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(identifier)) {
                loginAttemptGuard.recordFailure(canonicalLockKey, httpRequest);
            }
            throw ex;
        }

        User user = AuthFlowSupport.resolveAuthenticatedUser(auth, identifier, userProfileService);
        AuthFlowSupport.clearLockoutKeys(loginAttemptGuard, identifier, canonicalLockKey, user, httpRequest);
        user = AuthFlowSupport.ensureAdminRole(user, adminEmail, userAccountManagementService);
        log.info("User successfully authenticated; userId={}", user.getId());
        return AuthFlowSupport.issueAuthResponse(
                jwtService, browserSessionCookieService, user, request.rememberMe(), httpRequest, httpResponse);
    }

    /** Handles HTTP GET {@code /session} to restore a browser session. */
    @Operation(summary = "Restore a browser session", description = "Returns the signed-in profile without exposing a JWT to browser JavaScript.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Browser session profile returned"),
            @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PreAuthorize("isAuthenticated()")
    @GetMapping("/session")
    public ResponseEntity<BrowserProfileDto> browserSession(Authentication authentication) {
        User user = userProfileService.findByEmail(authentication.getName())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        AuthFlowSupport.assertAccountActive(user, "Browser session restore");
        return HttpResponseSupport.noStoreOk(BrowserProfileDto.from(user));
    }

    /** Handles HTTP POST {@code /session} to exchange a legacy bearer token for an HttpOnly cookie. */
    @Operation(summary = "Exchange a legacy browser bearer token for an HttpOnly session cookie")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Session cookie issued and profile returned"),
            @ApiResponse(responseCode = "400", description = "Not called in browser session mode"),
            @ApiResponse(responseCode = "401", description = "Not authenticated")
    })
    @PreAuthorize("isAuthenticated()")
    @PostMapping("/session")
    @RateLimited(key = "auth-session-exchange", message = "Too many session exchange requests. Please try again in %d seconds.")
    public ResponseEntity<BrowserProfileDto> exchangeLegacyBrowserSession(
            Authentication authentication,
            HttpServletRequest request,
            HttpServletResponse response) {
        if (!browserSessionCookieService.isBrowserRequest(request)) {
            throw new IllegalArgumentException("Browser session mode is required.");
        }
        User user = userProfileService.findByEmail(authentication.getName())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        AuthFlowSupport.assertAccountActive(user, "Legacy session exchange");
        browserSessionCookieService.issue(request, response, jwtService.generateToken(user.getId(), user.getEmail()));
        return HttpResponseSupport.noStoreOk(BrowserProfileDto.from(user));
    }

    /** Handles HTTP POST {@code /logout} to clear the browser session cookie. */
    @Operation(summary = "Sign out of the browser session")
    @ApiResponse(responseCode = "204", description = "Browser session cookie cleared")
    @SecurityRequirements
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest request, HttpServletResponse response) {
        browserSessionCookieService.clear(request, response);
        return ResponseEntity.noContent()
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.PRAGMA, "no-cache")
                .build();
    }

    /** Handles HTTP POST {@code /oauth/google} for Google Sign-In login or signup. */
    @Operation(summary = "OAuth Login / Signup", description = "Authenticates or registers a user via Google Sign-In. "
            + "Google OAuth users bypass the OTP signup flow.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Google OAuth login successful"),
            @ApiResponse(responseCode = "401", description = "Invalid Google ID token", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
            @ApiResponse(responseCode = "429", description = "Too many OAuth requests (rate limit exceeded)", content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @SecurityRequirements
    @PostMapping("/oauth/google")
    @RateLimited(key = "auth-oauth", maxRequests = 15, message = "Too many OAuth login attempts. Please try again in %d seconds.")
    public ResponseEntity<AuthResponse> oauthLogin(
            @Valid @RequestBody OAuthRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        log.info("Google OAuth login verification initiated");
        GoogleIdTokenVerifier.VerifiedIdentity identity = googleIdTokenVerifier.verify(request.idToken());
        log.info("Google OAuth token verified for email={}", LoggingUtils.maskEmail(identity.email()));

        User user = AuthFlowSupport.resolveOrProvisionOAuthUser(
                userProfileService, userRegistrationService, identity, request);
        user = AuthFlowSupport.ensureAdminRole(user, adminEmail, userAccountManagementService);
        AuthFlowSupport.assertAccountActive(user, "Google OAuth login");
        log.info("Google OAuth login successful for userId={}", user.getId());
        return AuthFlowSupport.issueAuthResponse(
                jwtService, browserSessionCookieService, user, request.rememberMe(), httpRequest, httpResponse);
    }
}
