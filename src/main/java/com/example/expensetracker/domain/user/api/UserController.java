package com.example.expensetracker.domain.user.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.user.dto.profile.AvatarUploadResponse;
import com.example.expensetracker.domain.user.dto.profile.DeleteAccountRequest;
import com.example.expensetracker.domain.user.dto.recovery.PinVerificationResponse;
import com.example.expensetracker.domain.user.dto.recovery.SecurityPinRequest;
import com.example.expensetracker.domain.user.dto.profile.UpdateCurrencyRequest;
import com.example.expensetracker.domain.user.dto.profile.UpdateProfileRequest;
import com.example.expensetracker.domain.user.dto.profile.UserAppearanceDto;
import com.example.expensetracker.domain.user.dto.profile.UserProfileDto;
import com.example.expensetracker.domain.user.dto.profile.UsernameAvailabilityDto;
import com.example.expensetracker.domain.user.dto.profile.UsernameSuggestionsDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.auth.AccountDeletionReauthVerifier;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.auth.UserSecurityPinService;
import com.example.expensetracker.domain.user.service.profile.UserAccountManagementService;
import com.example.expensetracker.domain.user.service.profile.UserAppearanceService;
import com.example.expensetracker.domain.user.service.profile.UserAvatarService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import com.example.expensetracker.infrastructure.security.oauth.GoogleIdTokenVerifier;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.net.URI;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * REST controller for user account lookup, profile updates, appearance preferences, avatar uploads, and deletion.
 */
@Tag(
    name        = "User Management",
    description = """
        User account lookup, profile management, and cascading account deletion.
        """
)
@Slf4j
@RestController
@RequestMapping("/api/users")
public class UserController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";
    private static final String CACHE_CONTROL_PRIVATE_AVATAR = "private, max-age=3600";
    private static final int MAX_LOG_FIELD_LENGTH = 64;

    private static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-zA-Z0-9._]{3,30}$");
    private static final Pattern SIX_DIGIT_PIN_PATTERN = Pattern.compile("^\\d{6}$");
    private static final Set<String> VALID_ISO_4217_CODES = Currency.getAvailableCurrencies().stream()
            .map(Currency::getCurrencyCode)
            .collect(Collectors.toUnmodifiableSet());

    private final UserProfileService userProfileService;
    private final UserRegistrationService userRegistrationService;
    private final UserSecurityPinService userSecurityPinService;
    private final UserAccountManagementService userAccountManagementService;
    private final UserSecurity userSecurity;
    private final PasswordEncoder passwordEncoder;
    private final GoogleIdTokenVerifier googleIdTokenVerifier;
    private final UserAppearanceService userAppearanceService;
    private final UserAvatarService userAvatarService;
    private final BrowserSessionCookieService browserSessionCookieService;
    private final List<AccountDeletionReauthVerifier> deletionReauthVerifiers;

    /** Spring constructor wiring user domain services, optional cookie service, and custom re-auth verifiers. */
    @Autowired
    public UserController(
            UserProfileService userProfileService,
            UserRegistrationService userRegistrationService,
            UserSecurityPinService userSecurityPinService,
            UserAccountManagementService userAccountManagementService,
            UserSecurity userSecurity,
            PasswordEncoder passwordEncoder,
            GoogleIdTokenVerifier googleIdTokenVerifier,
            UserAppearanceService userAppearanceService,
            UserAvatarService userAvatarService,
            ObjectProvider<BrowserSessionCookieService> browserSessionCookieServiceProvider,
            ObjectProvider<AccountDeletionReauthVerifier> deletionReauthVerifierProvider) {
        this.userProfileService = userProfileService;
        this.userRegistrationService = userRegistrationService;
        this.userSecurityPinService = userSecurityPinService;
        this.userAccountManagementService = userAccountManagementService;
        this.userSecurity = userSecurity;
        this.passwordEncoder = passwordEncoder;
        this.googleIdTokenVerifier = googleIdTokenVerifier;
        this.userAppearanceService = userAppearanceService;
        this.userAvatarService = userAvatarService;
        this.browserSessionCookieService = browserSessionCookieServiceProvider != null
                ? browserSessionCookieServiceProvider.getIfAvailable() : null;
        this.deletionReauthVerifiers = deletionReauthVerifierProvider != null
                ? deletionReauthVerifierProvider.orderedStream().toList() : List.of();
    }

    // ─── GET /api/users/check-username ────────────────────────────────────────

    @Operation(
        summary = "Check username availability",
        description = "Returns whether a username is available, valid, or already taken in real time."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Availability status returned"),
        @ApiResponse(responseCode = "400", description = "Username query parameter is empty")
    })
    @RateLimited(key = "user-check-username", maxRequests = 30, message = "Too many username checks. Please try again in %d seconds.")
    @GetMapping("/check-username")
    public ResponseEntity<UsernameAvailabilityDto> checkUsername(
            @RequestParam(required = false) String username) {
        if (username == null || username.isBlank()) {
            return ResponseEntity.badRequest().body(new UsernameAvailabilityDto(false, null, "Username cannot be empty"));
        }

        String trimmed = username.trim();
        if (!USERNAME_PATTERN.matcher(trimmed).matches()) {
            return ResponseEntity.ok(new UsernameAvailabilityDto(
                    false, null, "Username must be 3-30 alphanumeric characters, dots, or underscores"));
        }

        boolean exists = userRegistrationService.userExistsByUsername(trimmed);
        return ResponseEntity.ok(new UsernameAvailabilityDto(
                !exists, trimmed, exists ? "Username is already taken" : "Username is available!"));
    }

    // ─── GET /api/users/suggest-usernames ──────────────────────────────────────

    @Operation(
        summary = "Generate username suggestions",
        description = "Generates up to 3 unique username suggestions based on a name or keyword."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Username suggestions generated"),
        @ApiResponse(responseCode = "429", description = "Too many suggestion requests")
    })
    @RateLimited(key = "user-suggest-usernames", maxRequests = 20, message = "Too many username suggestion requests. Please try again later.")
    @GetMapping("/suggest-usernames")
    public ResponseEntity<UsernameSuggestionsDto> suggestUsernames(
            @RequestParam(required = false, defaultValue = "user") String base) {
        List<String> suggestions = userProfileService.suggestUsernames(base);
        log.info("Generated {} username suggestions for base='{}'", suggestions.size(), sanitizeForLog(base));
        return ResponseEntity.ok(new UsernameSuggestionsDto(suggestions));
    }

    // ─── GET /api/users/{userId} ──────────────────────────────────────────────

    @Operation(
        summary = "Get user profile",
        description = "Returns basic profile fields: id, name, username, email, currency, and hasSecurityPin."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile returned successfully"),
        @ApiResponse(responseCode = "400", description = "No user found with the given ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/{userId}")
    public ResponseEntity<UserProfileDto> getUserProfile(
            @Parameter(description = "Database ID of the user whose profile to fetch.", required = true, example = "1")
            @PathVariable Long userId) {
        log.info("Received request for user profile: userId={}", userId);
        userSecurity.validateUserAccess(userId);
        User user = userProfileService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        return noStoreOk(UserProfileDto.from(user));
    }

    // ─── PUT /api/users/{userId} ───────────────────────────────────────────────

    @Operation(
        summary = "Update user profile",
        description = "Updates editable profile fields such as display name and avatar picture URL."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile updated successfully"),
        @ApiResponse(responseCode = "400", description = "Invalid request or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PutMapping("/{userId}")
    public ResponseEntity<UserProfileDto> updateProfile(
            @Parameter(description = "Database ID of the user.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody UpdateProfileRequest request) {
        log.info("Received request to update profile for userId={}", userId);
        userSecurity.validateUserAccess(userId);
        User updated = userProfileService.updateProfile(userId, request.name(), request.profilePictureUrl());
        return noStoreOk(UserProfileDto.from(updated));
    }

    // ─── PUT /api/users/{userId}/security-pin ──────────────────────────────────

    @Operation(
        summary = "Set or update 6-digit Security PIN",
        description = """
            Sets or updates the user's 6-digit Security PIN for zero-email account recovery and biometrics.

            The first PIN can be set directly. Changing an existing PIN additionally requires proof of identity:
            the current PIN (`currentPin`) or, if it was forgotten, the account password (`currentPassword`).
            A stolen session token alone therefore cannot replace the PIN or clear its lockout.
            """
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Security PIN updated successfully"),
        @ApiResponse(responseCode = "400", description = "Invalid PIN format or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many attempts (rate limit exceeded)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PutMapping("/{userId}/security-pin")
    @RateLimited(key = "update-pin", windowSeconds = 300, message = "Too many PIN update attempts. Please try again in %d seconds.")
    public ResponseEntity<Map<String, String>> updateSecurityPin(
            @Parameter(description = "Database ID of the user.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) SecurityPinRequest body) {
        log.info("Received request to update Security PIN for userId={}", userId);
        userSecurity.validateUserAccess(userId);

        String normalizedPin = requireValidPin(body);
        if (userSecurityPinService.hasSecurityPin(userId)) {
            requireCurrentCredentialForPinChange(userId, body);
        }
        userSecurityPinService.updateSecurityPin(userId, normalizedPin);
        log.info("Security PIN successfully updated for userId={}", userId);
        return noStoreOk(Map.of("message", "Security PIN updated successfully"));
    }

    // ─── POST /api/users/{userId}/verify-security-pin ──────────────────────────

    @Operation(
        summary = "Verify 6-digit Security PIN",
        description = "Verifies the provided 6-digit PIN. Tracks failed attempts to prevent brute force."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "PIN verification evaluated"),
        @ApiResponse(responseCode = "400", description = "Invalid PIN format or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many failed attempts (rate limit exceeded)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PostMapping("/{userId}/verify-security-pin")
    @RateLimited(key = "verify-pin", windowSeconds = 300, message = "Too many verification attempts. Please try again later.")
    public ResponseEntity<PinVerificationResponse> verifySecurityPin(
            @Parameter(description = "Database ID of the user.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) SecurityPinRequest body) {
        log.info("Received request to verify Security PIN for userId={}", userId);
        userSecurity.validateUserAccess(userId);

        String normalizedPin = requireValidPin(body);
        boolean valid = userSecurityPinService.verifySecurityPin(userId, normalizedPin);
        return noStoreOk(new PinVerificationResponse(valid, valid ? null : "Incorrect Security PIN"));
    }

    // ─── DELETE /api/users/{userId} ───────────────────────────────────────────

    @Operation(
        summary = "Permanently delete user account",
        description = """
            Permanently deletes a user account and cascades deletion to all associated expenses,
            budgets, recurring rules, and custom categories.
            Requires re-authentication with current password, 6-digit PIN, or Google ID token.
            """
    )
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Account permanently deleted"),
        @ApiResponse(responseCode = "400", description = "No user found with the given ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Missing or invalid password confirmation",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many account deletion attempts",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @DeleteMapping("/{userId}")
    @RateLimited(key = "delete-account", maxRequests = 5, windowSeconds = 300, message = "Too many account deletion attempts. Please try again in %d seconds.")
    public ResponseEntity<Void> deleteAccount(
            @Parameter(description = "Database ID of the user account to delete.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) DeleteAccountRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        log.info("Received request to permanently delete account for userId={}", userId);
        userSecurity.validateUserAccess(userId);

        User user = userProfileService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (!verifyDeletionCredentials(user, request)) {
            log.warn("Account deletion denied for userId={}: Invalid credentials confirmation", userId);
            boolean hasPassword = request != null && request.password() != null && !request.password().isBlank();
            String errorMsg = hasPassword
                    ? "Incorrect password. Account deletion requires valid password confirmation."
                    : "Invalid or missing password confirmation. Account deletion requires re-authentication.";
            throw new BadCredentialsException(errorMsg);
        }

        userAccountManagementService.deleteUser(userId);
        if (browserSessionCookieService != null && httpRequest != null && httpResponse != null) {
            browserSessionCookieService.clear(httpRequest, httpResponse);
            browserSessionCookieService.clearLite(httpRequest, httpResponse);
        }
        log.info("Account userId={} permanently deleted", userId);
        return ResponseEntity.noContent()
                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                .header(HttpHeaders.PRAGMA, PRAGMA_NO_CACHE)
                .build();
    }

    // ─── PUT /api/users/{userId}/currency ─────────────────────────────────────

    @Operation(
        summary = "Update currency preference",
        description = "Updates the preferred display currency for the given user account. Accepts any ISO 4217 code."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Currency preference updated"),
        @ApiResponse(responseCode = "400", description = "User not found or invalid currency code",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE,
                schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PutMapping("/{userId}/currency")
    public ResponseEntity<Map<String, String>> updateCurrency(
            @Parameter(description = "Database ID of the user whose currency to update.",
                       required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) UpdateCurrencyRequest body) {
        log.info("Received request to update currency for userId={}", userId);
        userSecurity.validateUserAccess(userId);

        String rawCurrency = body != null ? body.currency() : null;
        String normalizedCurrency = rawCurrency != null ? rawCurrency.trim().toUpperCase(Locale.ROOT) : "";
        if (!VALID_ISO_4217_CODES.contains(normalizedCurrency)) {
            throw new IllegalArgumentException("Currency must be a valid 3-letter ISO 4217 code (e.g., USD, EUR, INR)");
        }

        userProfileService.updateCurrency(userId, normalizedCurrency);
        log.info("Currency successfully updated to '{}' for userId={}", normalizedCurrency, userId);
        return noStoreOk(Map.of(
                "message", "Currency preference updated successfully",
                "currency", normalizedCurrency
        ));
    }

    // ─── GET /api/users/{userId}/appearance ───────────────────────────────────

    @Operation(
        summary = "Get user appearance preferences",
        description = "Returns font, theme palette, and studio personalization preferences for cross-device cloud sync."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Appearance preferences returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized"),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)")
    })
    @GetMapping("/{userId}/appearance")
    public ResponseEntity<UserAppearanceDto> getUserAppearance(
            @Parameter(description = "Database ID of the user whose appearance to fetch.", required = true, example = "1")
            @PathVariable Long userId) {
        log.info("Received request for user appearance: userId={}", userId);
        userSecurity.validateUserAccess(userId);
        return noStoreOk(userAppearanceService.getAppearance(userId));
    }

    // ─── PUT /api/users/{userId}/appearance ───────────────────────────────────

    @Operation(
        summary = "Update user appearance preferences",
        description = "Updates typography, custom hex palette, wallpaper, and dynamic theming preferences."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Appearance preferences updated"),
        @ApiResponse(responseCode = "400", description = "Invalid appearance payload"),
        @ApiResponse(responseCode = "401", description = "Unauthorized"),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)")
    })
    @PutMapping("/{userId}/appearance")
    public ResponseEntity<UserAppearanceDto> updateUserAppearance(
            @Parameter(description = "Database ID of the user whose appearance to update.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody UserAppearanceDto dto) {
        log.info("Received request to update user appearance: userId={}", userId);
        userSecurity.validateUserAccess(userId);
        return noStoreOk(userAppearanceService.updateAppearance(userId, dto));
    }

    // ─── POST /api/users/{userId}/avatar ─────────────────────────────────────

    @Operation(
        summary = "Upload user avatar image",
        description = "Uploads a profile picture image (JPEG, PNG, WebP, GIF) directly from device files."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Avatar image uploaded"),
        @ApiResponse(responseCode = "400", description = "Unsupported file type or empty file"),
        @ApiResponse(responseCode = "401", description = "Unauthorized"),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)"),
        @ApiResponse(responseCode = "429", description = "Too many avatar upload attempts")
    })
    @RateLimited(key = "user-upload-avatar", windowSeconds = 300, message = "Too many avatar upload attempts. Please try again in %d seconds.")
    @PostMapping(value = "/{userId}/avatar", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<AvatarUploadResponse> uploadAvatar(
            @PathVariable Long userId,
            @RequestParam("file") MultipartFile file) {
        log.info("Received request to upload avatar for userId={}", userId);
        userSecurity.validateUserAccess(userId);

        String avatarUrl = userAvatarService.storeAvatar(userId, file);
        return noStoreOk(new AvatarUploadResponse(avatarUrl, "Profile picture updated successfully"));
    }

    // ─── GET /api/users/{userId}/avatar ──────────────────────────────────────

    @Operation(
        summary = "Get user avatar image",
        description = "Streams the authenticated user's avatar image binary directly."
    /** Handles HTTP GET {@code /{userId}/avatar} to get avatar. */
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Avatar image bytes returned"),
        @ApiResponse(responseCode = "302", description = "Redirect to hosted HTTPS avatar URL"),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)"),
        @ApiResponse(responseCode = "404", description = "No avatar stored for user")
    })
    @GetMapping("/{userId}/avatar")
    public ResponseEntity<byte[]> getAvatar(@PathVariable Long userId) {
        userSecurity.validateUserAccess(userId);
        return userAvatarService.getAvatar(userId)
                .map(avatar -> {
                    if (avatar.isRedirect()) {
                        URI safeRedirect = parseSafeHttpsUri(avatar.redirectUrl());
                        if (safeRedirect == null) {
                            log.warn("Rejected unsafe avatar redirect URL for userId={}", userId);
                            return ResponseEntity.notFound().<byte[]>build();
                        }
                        return ResponseEntity.status(HttpStatus.FOUND)
                                .location(safeRedirect)
                                .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_NO_STORE)
                                .<byte[]>build();
                    }
                    return ResponseEntity.ok()
                            .contentType(MediaType.parseMediaType(avatar.contentType()))
                            .header(HttpHeaders.CACHE_CONTROL, CACHE_CONTROL_PRIVATE_AVATAR)
                            .header("X-Content-Type-Options", "nosniff")
                            .body(avatar.data());
                })
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    // ─── DELETE /api/users/{userId}/avatar ───────────────────────────────────

    @Operation(
        summary = "Delete user avatar image",
        description = "Removes uploaded user avatar and resets to default."
    /** Handles HTTP DELETE {@code /{userId}/avatar} to delete avatar. */
    )
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Avatar removed"),
        @ApiResponse(responseCode = "401", description = "Unauthorized"),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)")
    })
    @DeleteMapping("/{userId}/avatar")
    public ResponseEntity<Void> deleteAvatar(@PathVariable Long userId) {
        log.info("Received request to delete avatar for userId={}", userId);
        userSecurity.validateUserAccess(userId);

        userAvatarService.deleteAvatar(userId);
        return ResponseEntity.noContent().build();
    }

    private boolean verifyDeletionCredentials(User user, DeleteAccountRequest request) {
        if (request == null) {
            return false;
        }
        for (AccountDeletionReauthVerifier verifier : deletionReauthVerifiers) {
            if (verifier.verify(user, request)) {
                return true;
            }
        }
        if (request.password() != null && !request.password().isBlank()) {
            return user.getPassword() != null && passwordEncoder.matches(request.password(), user.getPassword());
        }
        if (request.securityPin() != null && !request.securityPin().isBlank()) {
            return userSecurityPinService.verifySecurityPin(user.getId(), request.securityPin().trim());
        }
        if (request.googleIdToken() != null && !request.googleIdToken().isBlank()) {
            try {
                GoogleIdTokenVerifier.VerifiedIdentity identity =
                        googleIdTokenVerifier.verify(request.googleIdToken());
                return identity != null
                        && identity.email() != null
                        && user.getEmail() != null
                        && identity.email().equalsIgnoreCase(user.getEmail());
            } catch (Exception e) {
                log.warn("Google ID token verification failed during account deletion for userId={}: {}",
                        user.getId(), sanitizeForLog(e.getMessage()));
            }
        }
        return false;
    }

    /**
     * Proves the caller knows the existing PIN (or the account password) before it is replaced. Deliberately done
     * here, outside any transaction: a wrong PIN must keep its failed-attempt count, which a rollback would erase.
     */
    private void requireCurrentCredentialForPinChange(Long userId, SecurityPinRequest body) {
        String currentPin = body != null && body.currentPin() != null ? body.currentPin().trim() : "";
        String currentPassword = body != null ? body.currentPassword() : null;
        if (!currentPin.isEmpty()) {
            if (!SIX_DIGIT_PIN_PATTERN.matcher(currentPin).matches()) {
                throw new IllegalArgumentException("Current Security PIN must be exactly 6 numeric digits");
            }
            if (!userSecurityPinService.verifySecurityPin(userId, currentPin)) {
                throw new IllegalArgumentException("Current Security PIN is incorrect");
            }
            return;
        }
        if (currentPassword != null && !currentPassword.isEmpty()) {
            if (!userSecurityPinService.verifyAccountPassword(userId, currentPassword)) {
                throw new IllegalArgumentException("Current password is incorrect");
            }
            return;
        }
        throw new IllegalArgumentException(
                "Enter your current Security PIN (or your account password) to change your PIN");
    }

    private static String requireValidPin(SecurityPinRequest body) {
        String pin = body != null ? body.pin() : null;
        if (pin == null || !SIX_DIGIT_PIN_PATTERN.matcher(pin.trim()).matches()) {
            throw new IllegalArgumentException("Security PIN must be exactly 6 numeric digits");
        }
        return pin.trim();
    }

    private static <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }

    private static URI parseSafeHttpsUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return null;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            if ("https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && !uri.getHost().isBlank()) {
                return uri;
            }
        } catch (IllegalArgumentException _) {
            return null;
        }
        return null;
    }

    private static String sanitizeForLog(String value) {
        return LoggingUtils.sanitize(value, MAX_LOG_FIELD_LENGTH);
    }
}
