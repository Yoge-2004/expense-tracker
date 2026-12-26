package com.example.expensetracker.domain.notification.api;

import com.example.expensetracker.common.web.HttpResponseSupport;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.notification.dto.NotificationInboxDto;
import com.example.expensetracker.domain.notification.dto.NotificationPreferenceDto;
import com.example.expensetracker.domain.notification.dto.NotificationRequests;
import com.example.expensetracker.domain.notification.service.NotificationService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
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

import java.util.List;
import java.util.Map;

/**
 * REST controller for notification inbox, per-category preferences, and push device management.
 *
 * <p>Enforces owner access checks, rate-limits all mutations and outbound test push dispatch,
 * validates inbox pagination and device token bounds, logs non-PII boundary events, and emits
 * {@code Cache-Control: no-store} and {@code X-Content-Type-Options: nosniff} headers.</p>
 */
@Slf4j
@Tag(name = "Notifications",
        description = "Notification inbox, per-category preferences, and push device registration.")
@RequiredArgsConstructor
@SecurityRequirement(name = "BearerAuth")
@RestController
@RequestMapping("/api/notifications/user/{userId}")
public class NotificationController {

    static final int MAX_INBOX_LIMIT = 200;
    static final int MAX_TOKEN_LENGTH = 255;

    private final NotificationService notificationService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;

    @Operation(summary = "Fetch recent notifications and unread count")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Inbox returned"),
        @ApiResponse(responseCode = "400", description = "Invalid limit parameter",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<NotificationInboxDto> inbox(
            @PathVariable Long userId,
            @RequestParam(defaultValue = "50") int limit) {
        if (limit < 1 || limit > MAX_INBOX_LIMIT) {
            throw new IllegalArgumentException("limit must be between 1 and " + MAX_INBOX_LIMIT);
        }
        return noStoreOk(notificationService.getInbox(owner(userId), limit));
    }

    @Operation(summary = "Mark notifications as read",
            description = "Pass specific IDs or omit the body to mark all notifications as read.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Updated count returned"),
        @ApiResponse(responseCode = "400", description = "Invalid mark-read payload",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-mark-read", maxRequests = 60)
    @PostMapping(value = "/read", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Integer>> markRead(
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) NotificationRequests.MarkRead request) {
        int changed = notificationService.markRead(owner(userId), request == null ? null : request.ids());
        return noStoreOk(Map.of("updated", changed));
    }

    /** Handles HTTP DELETE {@code /{id}} to delete notification. */
    @Operation(summary = "Delete a single notification")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Notification deleted"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-delete", maxRequests = 60)
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteNotification(@PathVariable Long userId, @PathVariable Long id) {
        notificationService.deleteNotification(owner(userId), id);
        return noStoreNoContent();
    }

    /** Handles HTTP DELETE requests to clear all. */
    @Operation(summary = "Clear all notifications for the user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Deleted count returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-clear-all", maxRequests = 15)
    @DeleteMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Integer>> clearAll(@PathVariable Long userId) {
        int deleted = notificationService.clearAll(owner(userId));
        log.info("Cleared {} notification(s) for userId={}", deleted, userId);
        return noStoreOk(Map.of("deleted", deleted));
    }

    /** Handles HTTP GET {@code /preferences} to preferences. */
    @Operation(summary = "List notification preferences")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Preference list returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @GetMapping(value = "/preferences", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<NotificationPreferenceDto>> preferences(@PathVariable Long userId) {
        List<NotificationPreferenceDto> prefs = notificationService.getPreferences(owner(userId));
        return noStoreOk(prefs != null ? prefs : List.of());
    }

    @Operation(summary = "Update notification preferences",
            description = "Lists notification categories to disable; all other categories remain enabled.")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Updated preferences returned"),
        @ApiResponse(responseCode = "400", description = "Invalid preference payload",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-preferences-update", maxRequests = 30)
    @PutMapping(
            value = "/preferences",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<NotificationPreferenceDto>> updatePreferences(
            @PathVariable Long userId,
            @Valid @RequestBody NotificationRequests.Preferences request) {
        List<NotificationPreferenceDto> updated =
                notificationService.updatePreferences(owner(userId), request.disabledTypes());
        return noStoreOk(updated != null ? updated : List.of());
    }

    @Operation(summary = "Register a device for push notifications")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Device registered"),
        @ApiResponse(responseCode = "400", description = "Invalid device payload",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-device-register", maxRequests = 20)
    @PostMapping(value = "/devices", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> registerDevice(
            @PathVariable Long userId,
            @Valid @RequestBody NotificationRequests.Device request) {
        notificationService.registerDevice(owner(userId), request.token(), request.platform(), request.appVersion());
        log.info("Registered push device for userId={} platform={}", userId, request.platform());
        return noStoreEmptyOk();
    }

    @Operation(summary = "Unregister a push notification device")
    @ApiResponses({
        @ApiResponse(responseCode = "204", description = "Device unregistered"),
        @ApiResponse(responseCode = "400", description = "Blank or oversized device token",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-device-unregister", maxRequests = 20)
    @DeleteMapping("/devices")
    public ResponseEntity<Void> unregisterDevice(
            @PathVariable Long userId,
            @RequestParam String token) {
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException("Push token must not be blank");
        }
        if (token.length() > MAX_TOKEN_LENGTH) {
            throw new IllegalArgumentException("Push token exceeds maximum length of " + MAX_TOKEN_LENGTH);
        }
        notificationService.unregisterDevice(owner(userId), token);
        log.info("Unregistered push device for userId={}", userId);
        return noStoreNoContent();
    }

    /** Handles HTTP POST {@code /test} to test. */
    @Operation(summary = "Send a test notification to the authenticated user")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Test notification dispatch status returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "429", description = "Rate limit exceeded",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    @RateLimited(key = "notif-test-push", maxRequests = 5)
    @PostMapping(value = "/test", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Boolean>> test(@PathVariable Long userId) {
        boolean sent = notificationService.sendTest(owner(userId));
        log.info("Dispatched test notification for userId={} sent={}", userId, sent);
        return noStoreOk(Map.of("sent", sent));
    }

    private User owner(Long userId) {
        userSecurity.validateUserAccess(userId);
        return userService.findById(userId).orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    private static <T> ResponseEntity<T> noStoreOk(T body) {
        return HttpResponseSupport.noStoreOk(body);
    }

    private static ResponseEntity<Void> noStoreEmptyOk() {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .build();
    }

    private static ResponseEntity<Void> noStoreNoContent() {
        return ResponseEntity.noContent()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header("X-Content-Type-Options", "nosniff")
                .build();
    }
}
