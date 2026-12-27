package com.example.expensetracker.domain.user.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.user.dto.profile.AvatarUploadResponse;
import com.example.expensetracker.domain.user.dto.profile.UserAppearanceDto;
import com.example.expensetracker.domain.user.dto.recovery.PinVerificationResponse;
import com.example.expensetracker.domain.user.dto.recovery.SecurityPinRequest;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.auth.UserSecurityPinService;
import com.example.expensetracker.domain.user.service.profile.media.UserAppearanceService;
import com.example.expensetracker.domain.user.service.profile.media.UserAvatarService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * REST controller for user Security PIN management, appearance preferences, and avatar media endpoints.
 */
@Tag(
    name = "User Management",
    description = "User Security PIN, appearance synchronization, and avatar media management."
)
@Slf4j
@RestController
@RequestMapping("/api/users")
public class UserSecurityAndMediaController {

    private static final String CACHE_CONTROL_NO_STORE = "no-store";
    private static final String CACHE_CONTROL_PRIVATE_AVATAR = "private, max-age=3600";

    private final UserSecurityPinService userSecurityPinService;
    private final UserSecurity userSecurity;
    private final UserAppearanceService userAppearanceService;
    private final UserAvatarService userAvatarService;

    /** Constructs the controller with PIN, authorization, appearance, and avatar services. */
    public UserSecurityAndMediaController(
            UserSecurityPinService userSecurityPinService,
            UserSecurity userSecurity,
            UserAppearanceService userAppearanceService,
            UserAvatarService userAvatarService) {
        this.userSecurityPinService = userSecurityPinService;
        this.userSecurity = userSecurity;
        this.userAppearanceService = userAppearanceService;
        this.userAvatarService = userAvatarService;
    }

    @Operation(
        summary = "Set or update 6-digit Security PIN",
        description = "Sets or updates the user's 6-digit Security PIN; changing an existing PIN requires currentPin or currentPassword."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Security PIN updated successfully"),
        @ApiResponse(responseCode = "400", description = "Invalid PIN format or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many attempts (rate limit exceeded)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PutMapping("/{userId}/security-pin")
    @RateLimited(key = "update-pin", windowSeconds = 300, message = "Too many PIN update attempts. Please try again in %d seconds.")
    public ResponseEntity<Map<String, String>> updateSecurityPin(
            @Parameter(description = "Database ID of the user.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) SecurityPinRequest body) {
        log.info("Received request to update Security PIN for userId={}", userId);
        userSecurity.validateUserAccess(userId);
        String normalizedPin = UserControllerSupport.requireValidPin(body);
        if (userSecurityPinService.hasSecurityPin(userId)) {
            UserControllerSupport.requireCurrentCredentialForPinChange(userId, body, userSecurityPinService);
        }
        userSecurityPinService.updateSecurityPin(userId, normalizedPin);
        log.info("Security PIN successfully updated for userId={}", userId);
        return HttpResponseSupport.noStoreOk(Map.of("message", "Security PIN updated successfully"));
    }

    @Operation(
        summary = "Verify 6-digit Security PIN",
        description = "Verifies the provided 6-digit PIN and tracks failed attempts to prevent brute force."
    )
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "PIN verification evaluated"),
        @ApiResponse(responseCode = "400", description = "Invalid PIN format or user not found",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Access denied (IDOR protection)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Too many failed attempts (rate limit exceeded)",
            content = @Content(mediaType = MediaType.APPLICATION_JSON_VALUE, schema = @Schema(implementation = ErrorResponse.class)))
    })
    @PostMapping("/{userId}/verify-security-pin")
    @RateLimited(key = "verify-pin", windowSeconds = 300, message = "Too many verification attempts. Please try again later.")
    public ResponseEntity<PinVerificationResponse> verifySecurityPin(
            @Parameter(description = "Database ID of the user.", required = true, example = "1")
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) SecurityPinRequest body) {
        log.info("Received request to verify Security PIN for userId={}", userId);
        userSecurity.validateUserAccess(userId);
        String normalizedPin = UserControllerSupport.requireValidPin(body);
        boolean valid = userSecurityPinService.verifySecurityPin(userId, normalizedPin);
        return HttpResponseSupport.noStoreOk(new PinVerificationResponse(valid, valid ? null : "Incorrect Security PIN"));
    }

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
        return HttpResponseSupport.noStoreOk(userAppearanceService.getAppearance(userId));
    }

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
        return HttpResponseSupport.noStoreOk(userAppearanceService.updateAppearance(userId, dto));
    }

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
        return HttpResponseSupport.noStoreOk(new AvatarUploadResponse(avatarUrl, "Profile picture updated successfully"));
    }

    /** Handles HTTP GET {@code /{userId}/avatar} to get avatar. */
    @Operation(
        summary = "Get user avatar image",
        description = "Streams the authenticated user's avatar image binary directly."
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
                        URI safeRedirect = UserControllerSupport.parseSafeHttpsUri(avatar.redirectUrl());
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

    /** Handles HTTP DELETE {@code /{userId}/avatar} to delete avatar. */
    @Operation(
        summary = "Delete user avatar image",
        description = "Removes uploaded user avatar and resets to default."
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
}
