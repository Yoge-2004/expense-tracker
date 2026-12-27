package com.example.expensetracker.domain.notification.api;

import com.example.expensetracker.common.ErrorResponse;
import com.example.expensetracker.domain.notification.dto.NotificationInboxDto;
import com.example.expensetracker.domain.notification.dto.NotificationPreferenceDto;
import com.example.expensetracker.domain.notification.dto.NotificationRequests;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Map;
import org.springframework.http.ResponseEntity;

/** OpenAPI contract for {@link NotificationController}. */
@Tag(name = "Notifications",
        description = "Notification inbox, per-category preferences, and push device registration.")
@SecurityRequirement(name = "BearerAuth")
public interface NotificationApi {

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
    ResponseEntity<NotificationInboxDto> inbox(Long userId, int limit);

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
    ResponseEntity<Map<String, Integer>> markRead(Long userId, NotificationRequests.MarkRead request);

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
    ResponseEntity<Void> deleteNotification(Long userId, Long id);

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
    ResponseEntity<Map<String, Integer>> clearAll(Long userId);

    @Operation(summary = "List notification preferences")
    @ApiResponses({
        @ApiResponse(responseCode = "200", description = "Preference list returned"),
        @ApiResponse(responseCode = "401", description = "Unauthorized",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
        @ApiResponse(responseCode = "403", description = "Forbidden",
                content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
    })
    ResponseEntity<List<NotificationPreferenceDto>> preferences(Long userId);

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
    ResponseEntity<List<NotificationPreferenceDto>> updatePreferences(
            Long userId, NotificationRequests.Preferences request);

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
    ResponseEntity<Void> registerDevice(Long userId, NotificationRequests.Device request);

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
    ResponseEntity<Void> unregisterDevice(Long userId, String token);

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
    ResponseEntity<Map<String, Boolean>> test(Long userId);
}
