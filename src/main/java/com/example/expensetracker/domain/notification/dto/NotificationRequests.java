package com.example.expensetracker.domain.notification.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.List;

/** Request payloads for notification inbox, preference, and push device endpoints. */
public final class NotificationRequests {

    private NotificationRequests() {}

    @Schema(description = "Notification IDs to mark as read; omit or send empty list to mark all read")
    public record MarkRead(
            @Size(max = 1000, message = "Too many notifications at once")
            List<@Positive(message = "Notification ID must be positive") Long> ids
    ) {}

    @Schema(description = "Notification categories to disable; omitted categories remain enabled")
    public record Preferences(
            @Size(max = 50, message = "Too many notification types")
            List<@Size(max = 40, message = "Notification type is too long") String> disabledTypes
    ) {}

    @Schema(description = "Push notification device registration payload")
    public record Device(
            @NotBlank(message = "Push token is required")
            @Size(max = 255, message = "Push token is too long")
            @Schema(example = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]")
            String token,

            @Size(max = 20, message = "Platform is too long")
            @Pattern(regexp = "(?i)^(ANDROID|IOS|WEB)$", message = "Platform must be ANDROID, IOS, or WEB")
            @Schema(description = "Client platform (ANDROID, IOS, or WEB)", example = "ANDROID")
            String platform,

            @Size(max = 32, message = "App version is too long")
            @Schema(description = "Installed app version string", example = "1.0.4")
            String appVersion
    ) {
        @Override
        public String toString() {
            return "Device[token=[REDACTED], platform=" + platform + ", appVersion=" + appVersion + "]";
        }
    }
}
