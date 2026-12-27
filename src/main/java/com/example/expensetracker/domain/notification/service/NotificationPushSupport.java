package com.example.expensetracker.domain.notification.service;

import com.example.expensetracker.domain.notification.dto.NotificationPreferenceDto;
import com.example.expensetracker.domain.notification.model.DeviceToken;
import com.example.expensetracker.domain.notification.model.NotificationType;
import com.example.expensetracker.domain.notification.repository.DeviceTokenRepository;
import com.example.expensetracker.domain.notification.service.release.ExpoPushClient;
import com.example.expensetracker.domain.notification.service.rule.PendingNotification;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Package-private push delivery, preference parsing, and field normalization helpers for
 * {@link NotificationServiceImpl}.
 */
@Slf4j
final class NotificationPushSupport {

    private static final int MAX_VERSION_LENGTH = 32;

    private NotificationPushSupport() {
    }

    static void push(
            DeviceTokenRepository deviceTokenRepository,
            User user,
            PendingNotification notification,
            Predicate<DeviceToken> devices) {
        try {
            List<String> tokens = deviceTokenRepository.findByUser(user).stream()
                    .filter(Objects::nonNull)
                    .filter(devices)
                    .map(DeviceToken::getToken)
                    .filter(ExpoPushClient::isValidToken)
                    .toList();
            if (tokens.isEmpty()) {
                return;
            }
            List<String> deadTokens = ExpoPushClient.send(
                    tokens, notification.title(), notification.body(), notification.route());
            if (!deadTokens.isEmpty()) {
                if (deadTokens.size() == 1) {
                    deviceTokenRepository.deleteByToken(deadTokens.getFirst());
                } else {
                    deviceTokenRepository.deleteByTokenIn(deadTokens);
                }
            }
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            // The notification is already in the inbox; a failed push is only logged.
            log.warn("Push delivery failed for userId={}: {}", user.getId(), LoggingUtils.sanitize(e.getMessage()));
        }
    }

    static Set<NotificationType> parseDisabledTypes(List<String> disabledTypes) {
        Set<NotificationType> disabled = EnumSet.noneOf(NotificationType.class);
        for (String name : disabledTypes == null ? List.<String>of() : disabledTypes) {
            if (name.isBlank()) {
                continue;
            }
            NotificationType type;
            try {
                type = NotificationType.valueOf(name.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException _) {
                throw new IllegalArgumentException("Unknown notification type '" + name + "'");
            }
            if (type.isUserControllable()) {
                disabled.add(type);
            }
        }
        return disabled;
    }

    static List<NotificationPreferenceDto> describePreferences(Set<NotificationType> disabled) {
        return Arrays.stream(NotificationType.values())
                .map(t -> new NotificationPreferenceDto(t.name(), t.getLabel(), t.getDescription(),
                        !t.isUserControllable() || !disabled.contains(t), !t.isUserControllable()))
                .toList();
    }

    static String normalisePlatform(String platform) {
        String value = platform == null ? "" : platform.trim().toUpperCase(Locale.ROOT);
        return value.equals("ANDROID") || value.equals("IOS") ? value : "UNKNOWN";
    }

    static String cleanVersion(String version) {
        if (version == null || version.isBlank()) {
            return null;
        }
        return clip(version.trim(), MAX_VERSION_LENGTH);
    }

    static String clip(String text, int max) {
        if (text == null) {
            return "";
        }
        return text.length() <= max ? text : text.substring(0, max - 1) + "…";
    }
}
