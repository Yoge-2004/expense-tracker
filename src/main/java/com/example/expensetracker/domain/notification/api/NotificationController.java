package com.example.expensetracker.domain.notification.api;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.notification.dto.NotificationInboxDto;
import com.example.expensetracker.domain.notification.dto.NotificationPreferenceDto;
import com.example.expensetracker.domain.notification.dto.NotificationRequests;
import com.example.expensetracker.domain.notification.service.NotificationService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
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
@SecurityRequirement(name = "BearerAuth")
@RequiredArgsConstructor
@RestController
@RequestMapping("/api/notifications/user/{userId}")
public class NotificationController implements NotificationApi {

    static final int MAX_INBOX_LIMIT = 200;
    static final int MAX_TOKEN_LENGTH = 255;

    private final NotificationService notificationService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;

    @Override
    @Operation(summary = "Get notification inbox")
    @ApiResponse(responseCode = "200", description = "Notification inbox retrieved")
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<NotificationInboxDto> inbox(
            @PathVariable Long userId,
            @RequestParam(defaultValue = "50") int limit) {
        if (limit < 1 || limit > MAX_INBOX_LIMIT) {
            throw new IllegalArgumentException("limit must be between 1 and " + MAX_INBOX_LIMIT);
        }
        return HttpResponseSupport.noStoreOk(notificationService.getInbox(owner(userId), limit));
    }

    @Override
    @Operation(summary = "Mark notifications read")
    @ApiResponse(responseCode = "200", description = "Notifications marked read")
    @RateLimited(key = "notif-mark-read", maxRequests = 60)
    @PostMapping(value = "/read", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Integer>> markRead(
            @PathVariable Long userId,
            @Valid @RequestBody(required = false) NotificationRequests.MarkRead request) {
        int changed = notificationService.markRead(owner(userId), request == null ? null : request.ids());
        return HttpResponseSupport.noStoreOk(Map.of("updated", changed));
    }

    @Override
    @Operation(summary = "Delete a single notification")
    @ApiResponse(responseCode = "204", description = "Notification deleted")
    @RateLimited(key = "notif-delete", maxRequests = 60)
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteNotification(@PathVariable Long userId, @PathVariable Long id) {
        notificationService.deleteNotification(owner(userId), id);
        return HttpResponseSupport.noStoreStatus(HttpStatus.NO_CONTENT).build();
    }

    @Override
    @Operation(summary = "Clear all notifications")
    @ApiResponse(responseCode = "200", description = "Notifications cleared")
    @RateLimited(key = "notif-clear-all", maxRequests = 15)
    @DeleteMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Integer>> clearAll(@PathVariable Long userId) {
        int deleted = notificationService.clearAll(owner(userId));
        log.info("Cleared {} notification(s) for userId={}", deleted, userId);
        return HttpResponseSupport.noStoreOk(Map.of("deleted", deleted));
    }

    @Override
    @Operation(summary = "Get notification preferences")
    @ApiResponse(responseCode = "200", description = "Notification preferences retrieved")
    @GetMapping(value = "/preferences", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<List<NotificationPreferenceDto>> preferences(@PathVariable Long userId) {
        List<NotificationPreferenceDto> prefs = notificationService.getPreferences(owner(userId));
        return HttpResponseSupport.noStoreOk(prefs != null ? prefs : List.of());
    }

    @Override
    @Operation(summary = "Update notification preferences")
    @ApiResponse(responseCode = "200", description = "Notification preferences updated")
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
        return HttpResponseSupport.noStoreOk(updated != null ? updated : List.of());
    }

    @Override
    @Operation(summary = "Register push device token")
    @ApiResponse(responseCode = "200", description = "Push device registered")
    @RateLimited(key = "notif-device-register", maxRequests = 20)
    @PostMapping(value = "/devices", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> registerDevice(
            @PathVariable Long userId,
            @Valid @RequestBody NotificationRequests.Device request) {
        notificationService.registerDevice(owner(userId), request.token(), request.platform(), request.appVersion());
        log.info("Registered push device for userId={} platform={}", userId, request.platform());
        return HttpResponseSupport.noStoreOk().build();
    }

    @Override
    @Operation(summary = "Unregister push device token")
    @ApiResponse(responseCode = "204", description = "Push device unregistered")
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
        return HttpResponseSupport.noStoreStatus(HttpStatus.NO_CONTENT).build();
    }

    @Override
    @Operation(summary = "Send test notification")
    @ApiResponse(responseCode = "200", description = "Test notification dispatched")
    @RateLimited(key = "notif-test-push", maxRequests = 5)
    @PostMapping(value = "/test", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Boolean>> test(@PathVariable Long userId) {
        boolean sent = notificationService.sendTest(owner(userId));
        log.info("Dispatched test notification for userId={} sent={}", userId, sent);
        return HttpResponseSupport.noStoreOk(Map.of("sent", sent));
    }

    private User owner(Long userId) {
        userSecurity.validateUserAccess(userId);
        return userService.findById(userId).orElseThrow(() -> new IllegalArgumentException("User not found"));
    }
}
