package com.example.expensetracker.domain.notification.service;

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
import com.example.expensetracker.domain.notification.service.release.ExpoPushClient;
import com.example.expensetracker.domain.notification.service.rule.PendingNotification;
import com.example.expensetracker.domain.user.model.User;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Predicate;

/**
 * Default {@link NotificationService} implementation handling idempotent inbox persistence,
 * preference filtering, and device token lifecycle.
 */
@Service
public class NotificationServiceImpl implements NotificationService {

    private static final int MAX_INBOX = 100;
    private static final int MAX_TITLE_LENGTH = 120;
    private static final int MAX_BODY_LENGTH = 500;
    private static final int MAX_DEDUPE_KEY_LENGTH = 160;

    private final AppNotificationRepository notificationRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final NotificationPreferenceRepository preferenceRepository;
    private final Clock clock;

    @Autowired
    public NotificationServiceImpl(
            AppNotificationRepository notificationRepository,
            DeviceTokenRepository deviceTokenRepository,
            NotificationPreferenceRepository preferenceRepository,
            ObjectProvider<Clock> clockProvider) {
        this(notificationRepository, deviceTokenRepository, preferenceRepository,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public NotificationServiceImpl(
            AppNotificationRepository notificationRepository,
            DeviceTokenRepository deviceTokenRepository,
            NotificationPreferenceRepository preferenceRepository) {
        this(notificationRepository, deviceTokenRepository, preferenceRepository, Clock.systemUTC());
    }

    NotificationServiceImpl(
            AppNotificationRepository notificationRepository,
            DeviceTokenRepository deviceTokenRepository,
            NotificationPreferenceRepository preferenceRepository,
            Clock clock) {
        this.notificationRepository = Objects.requireNonNull(notificationRepository, "notificationRepository must not be null");
        this.deviceTokenRepository = Objects.requireNonNull(deviceTokenRepository, "deviceTokenRepository must not be null");
        this.preferenceRepository = Objects.requireNonNull(preferenceRepository, "preferenceRepository must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    // Deliberately not @Transactional: saving is its own short transaction and the network push
    // below must not run inside one.
    @Override
    public boolean notify(User user, PendingNotification notification) {
        return notifyDevices(user, notification, _ -> true);
    }

    @Override
    public boolean notifyDevices(User user, PendingNotification notification, Predicate<DeviceToken> devices) {
        if (user == null || notification == null || notification.type() == null) {
            return false;
        }
        if (!isEnabled(user, notification.type())) {
            return false;
        }
        String dedupeKey = NotificationPushSupport.clip(notification.dedupeKey(), MAX_DEDUPE_KEY_LENGTH);
        if (notificationRepository.existsByUserAndDedupeKey(user, dedupeKey)) {
            return false;
        }

        AppNotification entity = new AppNotification();
        entity.setUser(user);
        entity.setType(notification.type().name());
        entity.setTitle(NotificationPushSupport.clip(notification.title(), MAX_TITLE_LENGTH));
        entity.setBody(NotificationPushSupport.clip(notification.body(), MAX_BODY_LENGTH));
        entity.setRoute(notification.route());
        entity.setDedupeKey(dedupeKey);
        try {
            notificationRepository.save(entity);
        } catch (DataIntegrityViolationException _) {
            return false; // another run created the same event first
        }
        NotificationPushSupport.push(deviceTokenRepository, user, notification, devices != null ? devices : _ -> true);
        return true;
    }

    @Override
    @Transactional(readOnly = true)
    public NotificationInboxDto getInbox(User user, int limit) {
        if (user == null) {
            return new NotificationInboxDto(0, List.of());
        }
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
        if (user == null) {
            return 0;
        }
        List<AppNotification> targets = ids == null || ids.isEmpty()
                ? notificationRepository.findByUserAndReadAtIsNull(user)
                : notificationRepository.findByUserAndIdIn(user, ids);
        if (targets == null || targets.isEmpty()) {
            return 0;
        }
        LocalDateTime now = LocalDateTime.now(clock.withZone(ZoneOffset.UTC));
        List<AppNotification> modified = new ArrayList<>();
        for (AppNotification n : targets) {
            if (n != null && n.getReadAt() == null) {
                n.setReadAt(now);
                modified.add(n);
            }
        }
        if (!modified.isEmpty()) {
            notificationRepository.saveAll(modified);
        }
        return modified.size();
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
        if (user == null) {
            return NotificationPushSupport.describePreferences(EnumSet.noneOf(NotificationType.class));
        }
        Set<NotificationType> disabled = preferenceRepository.findByUser(user)
                .map(NotificationPreference::disabledSet)
                .orElseGet(() -> EnumSet.noneOf(NotificationType.class));
        return NotificationPushSupport.describePreferences(disabled);
    }

    @Override
    @Transactional
    public List<NotificationPreferenceDto> updatePreferences(User user, List<String> disabledTypes) {
        Objects.requireNonNull(user, "user must not be null");
        Set<NotificationType> disabled = NotificationPushSupport.parseDisabledTypes(disabledTypes);
        NotificationPreference preference = preferenceRepository.findByUser(user).orElseGet(() -> {
            NotificationPreference created = new NotificationPreference();
            created.setUser(user);
            return created;
        });
        preference.setDisabled(disabled);
        preferenceRepository.save(preference);
        return NotificationPushSupport.describePreferences(disabled);
    }

    @Override
    @Transactional
    public void registerDevice(User user, String token, String platform, String appVersion) {
        Objects.requireNonNull(user, "user must not be null");
        if (!ExpoPushClient.isValidToken(token)) {
            throw new IllegalArgumentException("That is not a valid Expo push token.");
        }
        DeviceToken device = deviceTokenRepository.findByToken(token).orElseGet(DeviceToken::new);
        // The same phone may sign in with another account: the token follows the latest one.
        device.setUser(user);
        device.setToken(token);
        device.setPlatform(NotificationPushSupport.normalisePlatform(platform));
        device.setAppVersion(NotificationPushSupport.cleanVersion(appVersion));
        device.setLastSeenAt(LocalDateTime.now(clock.withZone(ZoneOffset.UTC)));
        deviceTokenRepository.save(device);
    }

    @Override
    @Transactional
    public void unregisterDevice(User user, String token) {
        if (user != null && token != null && !token.isBlank()) {
            deviceTokenRepository.deleteByTokenAndUser(token, user);
        }
    }

    // Deliberately not @Transactional: notify() persists in its own short repository transaction
    // and then performs a network push, which must not hold a pooled JDBC connection.
    @Override
    public boolean sendTest(User user) {
        return notify(user, new PendingNotification(NotificationType.SYSTEM, "You’re all set",
                "Alerts are coming through fine — you’ll see updates here and in your notification tray.", null,
                "test:" + Instant.now(clock).toEpochMilli()));
    }

    private boolean isEnabled(User user, NotificationType type) {
        if (!type.isUserControllable()) {
            return true;
        }
        return preferenceRepository.findByUser(user)
                .map(p -> !p.disabledSet().contains(type))
                .orElse(true);
    }
}
