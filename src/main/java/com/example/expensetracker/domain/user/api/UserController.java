package com.example.expensetracker.domain.user.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.user.dto.profile.DeleteAccountRequest;
import com.example.expensetracker.domain.user.dto.profile.UpdateCurrencyRequest;
import com.example.expensetracker.domain.user.dto.profile.UpdateProfileRequest;
import com.example.expensetracker.domain.user.dto.profile.UserProfileDto;
import com.example.expensetracker.domain.user.dto.profile.UsernameAvailabilityDto;
import com.example.expensetracker.domain.user.dto.profile.UsernameSuggestionsDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.auth.AccountDeletionReauthVerifier;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.auth.UserSecurityPinService;
import com.example.expensetracker.domain.user.service.profile.account.UserAccountManagementService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.oauth.GoogleIdTokenVerifier;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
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
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * REST controller for user account lookup, profile updates, currency preference, and cascading deletion.
 */
@Tag(name = "User Management", description = "User account lookup, profile management, and cascading account deletion.")
@Slf4j
@RestController
@RequestMapping("/api/users")
public class UserController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String PRAGMA_NO_CACHE = "no-cache";

    private final UserProfileService userProfileService;
    private final UserRegistrationService userRegistrationService;
    private final UserSecurityPinService userSecurityPinService;
    private final UserAccountManagementService userAccountManagementService;
    private final UserSecurity userSecurity;
    private final PasswordEncoder passwordEncoder;
    private final GoogleIdTokenVerifier googleIdTokenVerifier;
    private final BrowserSessionCookieService browserSessionCookieService;
    private final List<AccountDeletionReauthVerifier> deletionReauthVerifiers;

    /** Spring constructor wiring core user account services, optional cookie service, and custom re-auth verifiers. */
    @Autowired
    public UserController(
            UserProfileService userProfileService,
            UserRegistrationService userRegistrationService,
            UserSecurityPinService userSecurityPinService,
            UserAccountManagementService userAccountManagementService,
            UserSecurity userSecurity,
            PasswordEncoder passwordEncoder,
            GoogleIdTokenVerifier googleIdTokenVerifier,
            ObjectProvider<BrowserSessionCookieService> browserSessionCookieServiceProvider,
            ObjectProvider<AccountDeletionReauthVerifier> deletionReauthVerifierProvider) {
        this.userProfileService = userProfileService;
        this.userRegistrationService = userRegistrationService;
        this.userSecurityPinService = userSecurityPinService;
        this.userAccountManagementService = userAccountManagementService;
        this.userSecurity = userSecurity;
        this.passwordEncoder = passwordEncoder;
        this.googleIdTokenVerifier = googleIdTokenVerifier;
        this.browserSessionCookieService = browserSessionCookieServiceProvider != null
                ? browserSessionCookieServiceProvider.getIfAvailable() : null;
        this.deletionReauthVerifiers = deletionReauthVerifierProvider != null
                ? deletionReauthVerifierProvider.orderedStream().toList() : List.of();
    }

    @Operation(summary = "Check username availability", description = "Returns whether a username is available, valid, or already taken.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Availability status returned"),
        @ApiResponse(responseCode = "400", description = "Username query parameter is empty")
    })
    @RateLimited(key = "user-check-username", maxRequests = 30, message = "Too many username checks. Please try again in %d seconds.")
    @GetMapping("/check-username")
    public ResponseEntity<UsernameAvailabilityDto> checkUsername(@RequestParam(required = false) String username) {
        if (username == null || username.isBlank()) {
            return ResponseEntity.badRequest().body(new UsernameAvailabilityDto(false, null, "Username cannot be empty"));
        }
        String trimmed = username.trim();
        if (!UserControllerSupport.USERNAME_PATTERN.matcher(trimmed).matches()) {
            return ResponseEntity.ok(new UsernameAvailabilityDto(
                    false, null, "Username must be 3-30 alphanumeric characters, dots, or underscores"));
        }
        boolean exists = userRegistrationService.userExistsByUsername(trimmed);
        return ResponseEntity.ok(new UsernameAvailabilityDto(
                !exists, trimmed, exists ? "Username is already taken" : "Username is available!"));
    }

    @Operation(summary = "Generate username suggestions", description = "Generates up to 3 unique username suggestions based on a name or keyword.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Username suggestions generated"),
        @ApiResponse(responseCode = "429", description = "Too many suggestion requests")
    })
    @RateLimited(key = "user-suggest-usernames", maxRequests = 20, message = "Too many username suggestion requests. Please try again later.")
    @GetMapping("/suggest-usernames")
    public ResponseEntity<UsernameSuggestionsDto> suggestUsernames(
            @RequestParam(required = false, defaultValue = "user") String base) {
        List<String> suggestions = userProfileService.suggestUsernames(base);
        log.info("Generated {} username suggestions for base='{}'",
                suggestions.size(), UserControllerSupport.sanitizeForLog(base));
        return ResponseEntity.ok(new UsernameSuggestionsDto(suggestions));
    }

    @Operation(summary = "Get user profile", description = "Returns basic profile fields: id, name, username, email, currency, and hasSecurityPin.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile returned successfully"),
        @ApiResponse(responseCode = "400", description = "No user found with the given ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping("/{userId}")
    public ResponseEntity<UserProfileDto> getUserProfile(
            @Parameter(description = "Database ID of the user whose profile to fetch.", required = true, example = "1")
            @PathVariable Long userId) {
        log.info("Received request for user profile: userId={}", userId);
        userSecurity.validateUserAccess(userId);
        User user = userProfileService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        return HttpResponseSupport.noStoreOk(UserProfileDto.from(user));
    }

    @Operation(summary = "Update user profile", description = "Updates editable profile fields such as display name and avatar picture URL.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Profile updated successfully"),
        @ApiResponse(responseCode = "400", description = "Invalid request or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PutMapping("/{userId}")
    public ResponseEntity<UserProfileDto> updateProfile(
            @Parameter(description = "Database ID of the user.", required = true, example = "1") @PathVariable Long userId,
            @Valid @RequestBody UpdateProfileRequest request) {
        log.info("Received request to update profile for userId={}", userId);
        userSecurity.validateUserAccess(userId);
        User updated = userProfileService.updateProfile(userId, request.name(), request.profilePictureUrl());
        return HttpResponseSupport.noStoreOk(UserProfileDto.from(updated));
    }

    @Operation(summary = "Permanently delete user account", description = "Permanently deletes a user account and all associated data. Requires re-authentication.")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Account permanently deleted"),
        @ApiResponse(responseCode = "400", description = "No user found with the given ID",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Missing or invalid password confirmation",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many account deletion attempts",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @DeleteMapping("/{userId}")
    @RateLimited(key = "delete-account", maxRequests = 5, windowSeconds = 300, message = "Too many account deletion attempts. Please try again in %d seconds.")
    public ResponseEntity<Void> deleteAccount(
            @Parameter(description = "Database ID of the user account to delete.", required = true, example = "1") @PathVariable Long userId,
            @Valid @RequestBody(required = false) DeleteAccountRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        log.info("Received request to permanently delete account for userId={}", userId);
        userSecurity.validateUserAccess(userId);
        User user = userProfileService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        boolean verified = UserControllerSupport.verifyDeletionCredentials(
                user, request, deletionReauthVerifiers, passwordEncoder, userSecurityPinService, googleIdTokenVerifier);
        if (!verified) {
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

    @Operation(summary = "Update currency preference", description = "Updates the preferred display currency for the given user account. Accepts any ISO 4217 code.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Currency preference updated"),
        @ApiResponse(responseCode = "400", description = "User not found or invalid currency code",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PutMapping("/{userId}/currency")
    public ResponseEntity<Map<String, String>> updateCurrency(
            @Parameter(description = "Database ID of the user whose currency to update.", required = true, example = "1") @PathVariable Long userId,
            @Valid @RequestBody(required = false) UpdateCurrencyRequest body) {
        log.info("Received request to update currency for userId={}", userId);
        userSecurity.validateUserAccess(userId);
        String normalizedCurrency = UserControllerSupport.requireValidCurrency(body);
        userProfileService.updateCurrency(userId, normalizedCurrency);
        log.info("Currency successfully updated to '{}' for userId={}", normalizedCurrency, userId);
        return HttpResponseSupport.noStoreOk(Map.of(
                "message", "Currency preference updated successfully",
                "currency", normalizedCurrency));
    }
}
