package com.example.expensetracker.domain.notification.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.function.Predicate;

import com.example.expensetracker.domain.notification.dto.NotificationDto;
import com.example.expensetracker.domain.notification.dto.NotificationInboxDto;
import com.example.expensetracker.domain.notification.dto.NotificationPreferenceDto;
import com.example.expensetracker.domain.notification.model.AppNotification;
import com.example.expensetracker.domain.notification.model.DeviceToken;
import com.example.expensetracker.domain.notification.model.NotificationPreference;
import com.example.expensetracker.domain.notification.model.NotificationType;
import com.example.expensetracker.domain.notification.repository.AppNotificationRepository;
import com.example.expensetracker.domain.notification.repository.DeviceTokenRepository;
import com.example.expensetracker.domain.notification.repository.NotificationPreferenceRepository;
import com.example.expensetracker.domain.user.model.User;

/**
 * Default {@link NotificationService} implementation handling idempotent inbox persistence, preference filtering, and device token lifecycle.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationServiceImpl implements NotificationService {

    private static final int MAX_INBOX = 100;

    private final AppNotificationRepository notificationRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final NotificationPreferenceRepository preferenceRepository;

    // Deliberately not @Transactional: saving is its own short transaction and the network push
    // below must not run inside one.
    @Override
    public boolean notify(User user, PendingNotification notification) {
        return notifyDevices(user, notification, device -> true);
    }

    @Override
    public boolean notifyDevices(User user, PendingNotification notification, Predicate<DeviceToken> devices) {
        if (!isEnabled(user, notification.type())) {
            return false;
        }
        if (notificationRepository.existsByUserAndDedupeKey(user, notification.dedupeKey())) {
            return false;
        }

        AppNotification entity = new AppNotification();
        entity.setUser(user);
        entity.setType(notification.type().name());
        entity.setTitle(clip(notification.title(), 120));
        entity.setBody(clip(notification.body(), 500));
        entity.setRoute(notification.route());
        entity.setDedupeKey(clip(notification.dedupeKey(), 160));
        try {
            notificationRepository.save(entity);
        } catch (DataIntegrityViolationException _) {
            return false;   // another run created the same event first
        }
        push(user, notification, devices);
        return true;
    }

    @Override
    @Transactional(readOnly = true)
    public NotificationInboxDto getInbox(User user, int limit) {
        int size = Math.clamp(limit, 1, MAX_INBOX);
        List<NotificationDto> items = notificationRepository
                .findByUserOrderByCreatedAtDesc(user, PageRequest.of(0, size)).stream()
                .map(n -> new NotificationDto(n.getId(), n.getType(), n.getTitle(), n.getBody(), n.getRoute(),
                        n.getReadAt() != null,
                        n.getCreatedAt() != null ? n.getCreatedAt().toInstant(ZoneOffset.UTC) : null))
                .toList();
        return new NotificationInboxDto(notificationRepository.countByUserAndReadAtIsNull(user), items);
    }

    @Override
    @Transactional
    public int markRead(User user, List<Long> ids) {
        List<AppNotification> targets = ids == null || ids.isEmpty()
                ? notificationRepository.findByUserAndReadAtIsNull(user)
                : notificationRepository.findByUserAndIdIn(user, ids);
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        int changed = 0;
        for (AppNotification n : targets) {
            if (n.getReadAt() == null) {
                n.setReadAt(now);
                changed++;
            }
        }
        notificationRepository.saveAll(targets);
        return changed;
    }

    @Override
    @Transactional
    public void deleteNotification(User user, Long id) {
        if (user != null && id != null) {
            notificationRepository.deleteByUserAndId(user, id);
        }
    }

    @Override
    @Transactional
    public int clearAll(User user) {
        if (user == null) {
            return 0;
        }
        return (int) notificationRepository.deleteByUser(user);
    }

    @Override
    @Transactional(readOnly = true)
    public List<NotificationPreferenceDto> getPreferences(User user) {
        Set<NotificationType> disabled = preferenceRepository.findByUser(user)
                .map(NotificationPreference::disabledSet).orElseGet(() -> EnumSet.noneOf(NotificationType.class));
        return describe(disabled);
    }

    @Override
    @Transactional
    public List<NotificationPreferenceDto> updatePreferences(User user, List<String> disabledTypes) {
        Set<NotificationType> disabled = EnumSet.noneOf(NotificationType.class);
        for (String name : disabledTypes == null ? List.<String>of() : disabledTypes) {
            if (name == null || name.isBlank()) {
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
        NotificationPreference preference = preferenceRepository.findByUser(user).orElseGet(() -> {
            NotificationPreference created = new NotificationPreference();
            created.setUser(user);
            return created;
        });
        preference.setDisabled(disabled);
        preferenceRepository.save(preference);
        return describe(disabled);
    }

    @Override
    @Transactional
    public void registerDevice(User user, String token, String platform, String appVersion) {
        if (!ExpoPushClient.isValidToken(token)) {
            throw new IllegalArgumentException("That is not a valid Expo push token.");
        }
        DeviceToken device = deviceTokenRepository.findByToken(token).orElseGet(DeviceToken::new);
        // The same phone may sign in with another account: the token follows the latest one.
        device.setUser(user);
        device.setToken(token);
        device.setPlatform(normalisePlatform(platform));
        device.setAppVersion(cleanVersion(appVersion));
        device.setLastSeenAt(LocalDateTime.now(ZoneOffset.UTC));
        deviceTokenRepository.save(device);
    }

    @Override
    @Transactional
    public void unregisterDevice(User user, String token) {
        if (token != null && !token.isBlank()) {
            deviceTokenRepository.deleteByTokenAndUser(token, user);
        }
    }

    @Override
    public boolean sendTest(User user) {
        return notify(user, new PendingNotification(NotificationType.SYSTEM, "Notifications are working",
                "This is a test notification from Expense Tracker.", null, "test:" + java.time.Instant.now().toEpochMilli()));
    }

    // ------------------------------------------------------------------ internals

    private boolean isEnabled(User user, NotificationType type) {
        if (!type.isUserControllable()) {
            return true;
        }
        return preferenceRepository.findByUser(user)
                .map(p -> !p.disabledSet().contains(type))
                .orElse(true);
    }

    private static String cleanVersion(String version) {
        if (version == null || version.isBlank()) {
            return null;
        }
        return clip(version.trim(), 32);
    }

    private void push(User user, PendingNotification notification, Predicate<DeviceToken> devices) {
        try {
            List<String> tokens = deviceTokenRepository.findByUser(user).stream()
                    .filter(devices)
                    .map(DeviceToken::getToken)
                    .filter(ExpoPushClient::isValidToken)
                    .toList();
            if (tokens.isEmpty()) {
                return;
            }
            for (String dead : ExpoPushClient.send(tokens, notification.title(), notification.body(), notification.route())) {
                deviceTokenRepository.deleteByToken(dead);
            }
        } catch (InterruptedException _) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            // The notification is already in the inbox; a failed push is only logged.
            log.warn("Push delivery failed for userId={}: {}", user.getId(), e.getMessage());
        }
    }

    private static List<NotificationPreferenceDto> describe(Set<NotificationType> disabled) {
        return Arrays.stream(NotificationType.values())
                .map(t -> new NotificationPreferenceDto(t.name(), t.getLabel(), t.getDescription(),
                        !t.isUserControllable() || !disabled.contains(t), !t.isUserControllable()))
                .toList();
    }

    private static String normalisePlatform(String platform) {
        String value = platform == null ? "" : platform.trim().toUpperCase(Locale.ROOT);
        return value.equals("ANDROID") || value.equals("IOS") ? value : "UNKNOWN";
    }

    private static String clip(String text, int max) {
        if (text == null) return "";
        return text.length() <= max ? text : text.substring(0, max - 1) + "…";
    }
}
