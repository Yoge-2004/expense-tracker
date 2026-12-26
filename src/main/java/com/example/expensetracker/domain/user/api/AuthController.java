package com.example.expensetracker.domain.user.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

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
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.user.dto.auth.AuthResponse;
import com.example.expensetracker.domain.user.dto.profile.BrowserProfileDto;
import com.example.expensetracker.domain.user.dto.recovery.ForgotPasswordRequest;
import com.example.expensetracker.domain.user.dto.auth.LoginRequest;
import com.example.expensetracker.domain.user.dto.auth.OAuthRequest;
import com.example.expensetracker.domain.user.dto.auth.RegisterRequest;
import com.example.expensetracker.domain.user.dto.recovery.ResetPasswordRequest;
import com.example.expensetracker.domain.user.dto.auth.SignupOtpRequest;
import com.example.expensetracker.domain.user.dto.profile.UserDto;
import com.example.expensetracker.domain.user.mapper.UserMapper;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.profile.UserAccountManagementService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.service.recovery.PasswordResetService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.oauth.GoogleIdTokenVerifier;
import com.example.expensetracker.infrastructure.security.oauth.GoogleOAuthProperties;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptGuard;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;

/**
 * REST controller handling authentication, registration, password reset, and
 * OAuth/session flows.
 *
 * @author Yogeshwaran
 */
@Tag(name = "Authentication", description = """
        Handles all identity operations — registration, login, and password reset.

        These endpoints are **publicly accessible** (no JWT token required).
        After a successful login the server returns a signed **JWT Bearer token**.

        **Signup flow (email-verified):**

        1. Call `POST /api/auth/signup/send-otp` with name + email — a 6-digit code is emailed.
        2. Call `POST /api/auth/register` with all fields + the OTP — account is created.
        """)
@Slf4j
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private static final int MAX_DETERMINISTIC_SUFFIX_ATTEMPTS = 8;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Base64.Encoder BASE64_URL = Base64.getUrlEncoder().withoutPadding();
    private static final String DISABLED_OR_LOCKED_MESSAGE =
            "Account is disabled or locked. Please contact support.";

    private final AuthenticationManager authenticationManager;
    private final UserProfileService userProfileService;
    private final UserRegistrationService userRegistrationService;
    private final UserAccountManagementService userAccountManagementService;
    private final JwtService jwtService;
    private final PasswordResetService passwordResetService;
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

    private User ensureAdminRole(User user) {
        if (user == null || user.getEmail() == null || adminEmail == null || adminEmail.isBlank()) {
            return user;
        }
        if (!user.getEmail().equalsIgnoreCase(adminEmail.trim())) {
            return user;
        }
        return userAccountManagementService.ensureAdminRole(user, adminEmail);
    }

    /** Handles HTTP GET {@code /config} to get auth config. */
    @Operation(summary = "Get auth configuration", description = "Returns public configuration flags like whether email OTP verification is required.")
    @ApiResponse(responseCode = "200", description = "Authentication configuration returned")
    @SecurityRequirements
    @GetMapping("/config")
    public ResponseEntity<Map<String, Object>> getAuthConfig() {
        String resolvedGoogleClientId = resolvePrimaryGoogleClientId();
        boolean googleEnabled = !resolvedGoogleClientId.isEmpty();
        log.debug("Auth configuration requested: emailVerificationEnabled={}, googleOAuthEnabled={}",
                emailVerificationEnabled, googleEnabled);
        return ResponseEntity.ok(Map.of(
                "emailVerificationEnabled", emailVerificationEnabled,
                "googleOAuthEnabled", googleEnabled,
                "googleClientId", resolvedGoogleClientId));
    }

    @Operation(summary = "Login with credentials", description = """
            Authenticates a user by email/username and password.
            Returns a signed JWT Bearer token (or sets an HttpOnly session cookie in browser mode).
            Token lifetime defaults to 30 days unless overridden by `jwt.expiration`.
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
                    .map(User::getEmail)
                    .filter(e -> !e.isBlank())
                    .orElse(null);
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

        User user = null;
        if (auth.getPrincipal() instanceof CustomUserDetails cud) {
            user = cud.getUser();
        }
        if (user == null) {
            user = userProfileService.findByIdentifier(identifier)
                    .or(() -> userProfileService.findByEmail(identifier))
                    .or(() -> userProfileService.findByIdentifier(auth.getName()))
                    .or(() -> userProfileService.findByEmail(auth.getName()))
                    .orElseThrow(() -> new IllegalArgumentException("User not found"));
        }
        clearLockoutKeys(identifier, canonicalLockKey, user, httpRequest);

        user = ensureAdminRole(user);
        log.info("User successfully authenticated; userId={}", user.getId());
        return issueAuthResponse(user, request.rememberMe(), httpRequest, httpResponse);
    }

    /** Handles HTTP GET {@code /session} to browser session. */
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
        assertAccountActive(user, "Browser session restore");
        return noStoreOk(BrowserProfileDto.from(user));
    }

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
        assertAccountActive(user, "Legacy session exchange");
        browserSessionCookieService.issue(request, response, jwtService.generateToken(user.getId(), user.getEmail()));
        return noStoreOk(BrowserProfileDto.from(user));
    }

    /** Handles HTTP POST {@code /logout} to logout. */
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
        log.info("Registration request received for email={}, username={}",
                LoggingUtils.maskEmail(request.email()), request.username());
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
        return noStoreStatus(HttpStatus.CREATED, UserMapper.toDto(registeredUser));
    }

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

        User user = userProfileService.findByEmail(identity.email()).map(existingUser -> {
            assertAccountActive(existingUser, "Google OAuth login");
            if (identity.picture() != null && !identity.picture().isBlank()
                    && !identity.picture().equals(existingUser.getProfilePictureUrl())) {
                userProfileService.updateProfilePicture(existingUser.getId(), identity.picture());
                existingUser.setProfilePictureUrl(identity.picture());
            }
            return existingUser;
        }).orElseGet(() -> registerOAuthUser(identity, request));

        user = ensureAdminRole(user);
        assertAccountActive(user, "Google OAuth login");

        log.info("Google OAuth login successful for userId={}", user.getId());
        return issueAuthResponse(user, request.rememberMe(), httpRequest, httpResponse);
    }

    private User registerOAuthUser(GoogleIdTokenVerifier.VerifiedIdentity identity, OAuthRequest request) {
        User newUser = new User();
        newUser.setName(identity.name());
        newUser.setEmail(identity.email());
        newUser.setPassword(generateRandomSecretPassword());
        newUser.setProfilePictureUrl(identity.picture());

        String reqCurrency = request.currency();
        if (reqCurrency != null && reqCurrency.trim().matches("^[A-Za-z]{3}$")) {
            newUser.setCurrency(reqCurrency.trim().toUpperCase(Locale.ROOT));
        } else {
            newUser.setCurrency("INR");
        }

        String targetUsername = null;
        if (request.username() != null && request.username().trim().matches("^[a-zA-Z0-9._]{3,30}$")) {
            String candidate = request.username().trim();
            if (!userRegistrationService.userExistsByUsername(candidate)) {
                targetUsername = candidate;
            }
        }
        if (targetUsername == null) {
            targetUsername = generateUniqueOAuthUsername(identity.email(), identity.name());
        }
        newUser.setUsername(targetUsername);

        log.info("Auto-registering new user via Google OAuth: email={}, username={}, currency={}",
                LoggingUtils.maskEmail(newUser.getEmail()), newUser.getUsername(), newUser.getCurrency());
        return userRegistrationService.registerUser(newUser);
    }

    private ResponseEntity<AuthResponse> issueAuthResponse(
            User user,
            Boolean rememberMeFlag,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String token = jwtService.generateToken(user.getId(), user.getEmail());
        boolean rememberMe = !Boolean.FALSE.equals(rememberMeFlag);
        boolean browserSession = rememberMe
                ? browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token)
                : browserSessionCookieService.issueIfBrowser(httpRequest, httpResponse, token, false);
        return noStoreOk(new AuthResponse(
                browserSession ? null : token,
                user.getId(),
                user.getName(),
                user.getUsername(),
                user.getEmail(),
                user.getCurrency(),
                user.hasSecurityPin(),
                user.getProfilePictureUrl(),
                user.getRole().name()));
    }

    private void clearLockoutKeys(String identifier, String canonicalLockKey, User user, HttpServletRequest request) {
        loginAttemptGuard.recordSuccess(identifier, request);
        if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(identifier)) {
            loginAttemptGuard.recordSuccess(canonicalLockKey, request);
        }
        if (user != null) {
            String email = user.getEmail();
            if (email != null && !email.isBlank()
                    && !email.equalsIgnoreCase(identifier)
                    && !email.equalsIgnoreCase(canonicalLockKey)) {
                loginAttemptGuard.recordSuccess(email, request);
            }
            String username = user.getUsername();
            if (username != null && !username.isBlank()
                    && !username.equalsIgnoreCase(identifier)
                    && !username.equalsIgnoreCase(canonicalLockKey)) {
                loginAttemptGuard.recordSuccess(username, request);
            }
        }
    }

    private void assertAccountActive(User user, String context) {
        if (!user.isEnabled() || user.isAccountLocked()) {
            log.warn("{} rejected for disabled/locked account userId={}", context, user.getId());
            throw new BadCredentialsException(DISABLED_OR_LOCKED_MESSAGE);
        }
    }

    private String resolvePrimaryGoogleClientId() {
        GoogleOAuthProperties props = googleOAuthPropertiesProvider != null
                ? googleOAuthPropertiesProvider.getIfAvailable()
                : null;
        if (props != null) {
            String primary = props.primaryClientId();
            if (!primary.isEmpty()) {
                return primary;
            }
        }
        if (googleClientId == null || googleClientId.isBlank()) {
            return "";
        }
        for (String part : googleClientId.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                return trimmed;
            }
        }
        return "";
    }

    private static <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }

    private static <T> ResponseEntity<T> noStoreStatus(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.PRAGMA, "no-cache")
                .body(body);
    }

    private static String generateRandomSecretPassword() {
        byte[] bytes = new byte[24];
        SECURE_RANDOM.nextBytes(bytes);
        return BASE64_URL.encodeToString(bytes);
    }

    private String generateUniqueOAuthUsername(String email, String name) {
        String base = "";
        if (email != null && email.contains("@")) {
            base = email.substring(0, email.indexOf('@')).replaceAll("[^a-zA-Z0-9._]", "_");
        } else if (name != null && !name.isBlank()) {
            base = name.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-zA-Z0-9._]", "_");
        }
        if (base.isEmpty() || base.chars().noneMatch(c -> (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))) {
            base = "user";
        } else if (base.length() < 3) {
            base = base + "user";
        }
        if (base.length() > 20) {
            base = base.substring(0, 20);
        }
        if (!userRegistrationService.userExistsByUsername(base)) {
            return base;
        }
        for (int suffix = 1; suffix <= MAX_DETERMINISTIC_SUFFIX_ATTEMPTS; suffix++) {
            String candidate = base + suffix;
            if (!userRegistrationService.userExistsByUsername(candidate)) {
                return candidate;
            }
        }
        String randomSuffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String prefix = base.length() > 21 ? base.substring(0, 21) : base;
        return prefix + "_" + randomSuffix;
    }
}
