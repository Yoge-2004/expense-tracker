package com.example.expensetracker.domain.notification.service.release;

import com.example.expensetracker.domain.notification.service.NotificationService;
import com.example.expensetracker.domain.notification.service.rule.PendingNotification;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.task.TaskExecutor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.example.expensetracker.domain.notification.model.DeviceToken;
import com.example.expensetracker.domain.notification.model.NotificationType;
import com.example.expensetracker.domain.notification.repository.DeviceTokenRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.concurrent.BoundedFanOut;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Tells people with the mobile app installed when a newer version has been published, even while the app is closed.
 *
 * <p>Every few hours it looks up the latest release. A phone is told once per release, and only if it is behind: a
 * phone that reports an older app version, or no version (apps from before versions were reported, which are
 * necessarily older than any release carrying this feature). The notice is stored in the notification inbox and
 * pushed to just those phones. Users can switch the "App updates" kind off in their notification settings.</p>
 */
@Slf4j
@Component
public class AppUpdateNotifier {

    private final AppReleaseService releases;
    private final UserRepository userRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final NotificationService notificationService;
    private final TaskExecutor taskExecutor;

    /** Users read per query when announcing a release. */
    private static final int USER_PAGE_SIZE = 200;

    @Value("${app.release.notify.enabled:true}")
    private boolean enabled;

    @Value("${app.notifications.scheduler.enabled:true}")
    private boolean schedulerEnabled;

    /** Most users processed at once; keep it below the database pool size so live requests still get connections. */
    @Value("${app.async.batch-concurrency:4}")
    private int batchConcurrency = 4;

    @Autowired
    public AppUpdateNotifier(
            AppReleaseService releases,
            UserRepository userRepository,
            DeviceTokenRepository deviceTokenRepository,
            NotificationService notificationService,
            @Autowired(required = false) TaskExecutor taskExecutor) {
        this.releases = Objects.requireNonNull(releases, "releases must not be null");
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository must not be null");
        this.deviceTokenRepository = Objects.requireNonNull(deviceTokenRepository, "deviceTokenRepository must not be null");
        this.notificationService = Objects.requireNonNull(notificationService, "notificationService must not be null");
        this.taskExecutor = taskExecutor;
    }

    /** Validates check. */
    @Scheduled(cron = "0 15 */6 * * *", zone = "${app.notifications.zone:Asia/Kolkata}")
    public void check() {
        if (!enabled || !schedulerEnabled) {
            return;
        }
        int sent = announce();
        if (sent > 0) {
            log.info("App update notice sent to {} user(s).", sent);
        }
    }

    /** Looks up the latest release and announces it; returns how many users were notified. */
    int announce() {
        Optional<AppReleaseService.Release> latest = releases.latest();
        return latest.map(this::announce).orElse(0);
    }

    int announce(AppReleaseService.Release release) {
        if (release == null || release.version() == null || release.version().isBlank()) {
            return 0;
        }
        AtomicInteger notified = new AtomicInteger(0);
        Executor executor = taskExecutor != null ? taskExecutor : Runnable::run;
        int concurrency = Math.max(1, batchConcurrency);
        // Users are read a page at a time and device tokens are batch-loaded per page to eliminate N+1 queries.
        Pageable pageable = PageRequest.of(0, USER_PAGE_SIZE, Sort.by("id"));
        Page<User> page;
        do {
            page = userRepository.findAll(pageable);
            List<User> pageUsers = page.getContent();
            if (!pageUsers.isEmpty()) {
                Map<Long, List<DeviceToken>> tokensByUserId = loadTokensByUserId(pageUsers);
                BoundedFanOut.forEach(pageUsers, concurrency, executor, user -> {
                    try {
                        List<DeviceToken> userDevices = tokensByUserId.getOrDefault(user.getId(), List.of());
                        List<DeviceToken> due = userDevices.stream()
                                .filter(device -> needsNotice(device, release))
                                .toList();
                        if (due.isEmpty()) {
                            return;
                        }
                        Set<Long> dueIds = due.stream()
                                .map(DeviceToken::getId)
                                .filter(Objects::nonNull)
                                .collect(Collectors.toUnmodifiableSet());

                        PendingNotification notice = new PendingNotification(
                                NotificationType.APP_UPDATE,
                                "New version ready (" + release.tag() + ")",
                                "Tap to see what changed and install when you have a minute.",
                                "app-update",
                                "app-update:" + release.version());
                        if (notificationService.notifyDevices(user, notice,
                                device -> device != null && dueIds.contains(device.getId()))) {
                            due.forEach(device -> device.setUpdateAnnouncedVersion(release.version()));
                            deviceTokenRepository.saveAll(due);
                            notified.incrementAndGet();
                        }
                    } catch (RuntimeException e) {
                        log.warn("Could not send the app update notice for userId={}: {}",
                                user.getId(), LoggingUtils.sanitize(e.getMessage()));
                    }
                });
            }
            pageable = page.nextPageable();
        } while (page.hasNext());
        return notified.get();
    }

    private Map<Long, List<DeviceToken>> loadTokensByUserId(List<User> pageUsers) {
        List<DeviceToken> batch = deviceTokenRepository.findByUserIn(pageUsers);
        if (batch != null && !batch.isEmpty()) {
            return batch.stream()
                    .filter(d -> d != null && d.getUser() != null && d.getUser().getId() != null)
                    .collect(Collectors.groupingBy(d -> d.getUser().getId()));
        }
        return Map.of();
    }

    /** True when this phone is behind the release and has not been told about it yet. */
    static boolean needsNotice(DeviceToken device, AppReleaseService.Release release) {
        if (device == null || release == null || release.version() == null || release.version().isBlank()) {
            return false;
        }
        String installed = device.getAppVersion();
        boolean behind = installed == null || installed.isBlank() || AppVersion.isNewer(installed, release.version());
        return behind && !release.version().equals(device.getUpdateAnnouncedVersion());
    }
}
