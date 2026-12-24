package com.example.expensetracker.domain.notification.service;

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
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicInteger;

import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.domain.notification.repository.AppNotificationRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.concurrent.BoundedFanOut;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Runs the notification detectors on a schedule. Times are in {@code app.notifications.zone}
 * (default Asia/Kolkata) so "9 in the morning" means the user's morning, not the server's.
 * Set {@code app.notifications.scheduler.enabled=false} to switch every job off.
 */
@Slf4j
@Component
public class NotificationScheduler {

    private static final int KEEP_DAYS = 90;
    private static final int USER_PAGE_SIZE = 200;

    private final UserRepository userRepository;
    private final NotificationDetector detector;
    private final NotificationService notificationService;
    private final AppNotificationRepository notificationRepository;
    private final TaskExecutor taskExecutor;
    private final Clock clock;
    private final NotificationProperties notificationProperties;

    @Value("${app.async.batch-concurrency:4}")
    private int batchConcurrency = 4;

    public NotificationScheduler(
            UserRepository userRepository,
            NotificationDetector detector,
            NotificationService notificationService,
            AppNotificationRepository notificationRepository) {
        this(userRepository, detector, notificationService, notificationRepository, null, null, null);
    }

    public NotificationScheduler(
            UserRepository userRepository,
            NotificationDetector detector,
            NotificationService notificationService,
            AppNotificationRepository notificationRepository,
            TaskExecutor taskExecutor,
            Clock clock) {
        this(userRepository, detector, notificationService, notificationRepository, taskExecutor, clock, null);
    }

    @Autowired
    public NotificationScheduler(
            UserRepository userRepository,
            NotificationDetector detector,
            NotificationService notificationService,
            AppNotificationRepository notificationRepository,
            @Autowired(required = false) TaskExecutor taskExecutor,
            @Autowired(required = false) Clock clock,
            @Autowired(required = false) NotificationProperties notificationProperties) {
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository must not be null");
        this.detector = Objects.requireNonNull(detector, "detector must not be null");
        this.notificationService = Objects.requireNonNull(notificationService, "notificationService must not be null");
        this.notificationRepository = Objects.requireNonNull(notificationRepository, "notificationRepository must not be null");
        this.taskExecutor = taskExecutor;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.notificationProperties = notificationProperties != null
                ? notificationProperties
                : NotificationProperties.defaults();
    }

    /** Budgets, bills, goals and large expenses, every morning. */
    @Scheduled(cron = "0 0 9 * * *", zone = "${app.notifications.zone:Asia/Kolkata}")
    public void runDaily() {
        if (notificationProperties.schedulerEnabled()) {
            log.info("Daily notifications: {} created", process(today(), false));
        }
    }

    /** The weekly summary, Sunday evening. */
    @Scheduled(cron = "0 0 18 * * SUN", zone = "${app.notifications.zone:Asia/Kolkata}")
    public void runWeekly() {
        if (notificationProperties.schedulerEnabled()) {
            log.info("Weekly digests: {} created", process(today(), true));
        }
    }

    /** Notifications older than {@value #KEEP_DAYS} days are removed. */
    @Scheduled(cron = "0 30 3 * * *", zone = "${app.notifications.zone:Asia/Kolkata}")
    @Transactional
    public void purgeOld() {
        if (notificationProperties.schedulerEnabled()) {
            long removed = notificationRepository.deleteByCreatedAtBefore(LocalDateTime.now(clock).minusDays(KEEP_DAYS));
            log.info("Removed {} notifications older than {} days", removed, KEEP_DAYS);
        }
    }

    /** @return how many notifications were created */
    int process(LocalDate today, boolean weekly) {
        AtomicInteger created = new AtomicInteger(0);
        Executor executor = taskExecutor != null ? taskExecutor : Runnable::run;
        int concurrency = Math.max(1, batchConcurrency);
        Pageable pageable = PageRequest.of(0, USER_PAGE_SIZE, Sort.by("id"));
        Page<User> page;
        do {
            page = userRepository.findAll(pageable);
            if (page == null) {
                break;
            }
            BoundedFanOut.forEach(page.getContent(), concurrency, executor, user -> {
                if (user == null) {
                    return;
                }
                try {
                    List<PendingNotification> due = weekly
                            ? detector.detectWeeklyDigest(user, today)
                            : detector.detectDaily(user, today);
                    if (due == null) {
                        return;
                    }
                    for (PendingNotification notification : due) {
                        if (notification != null && notificationService.notify(user, notification)) {
                            created.incrementAndGet();
                        }
                    }
                } catch (Exception e) {
                    log.warn("Notification run failed for userId={}: {}",
                            user.getId(), LoggingUtils.sanitize(e.getMessage()));
                }
            });
            pageable = page.nextPageable();
        } while (page.hasNext());
        return created.get();
    }

    private LocalDate today() {
        return notificationProperties.todayOrDefault(clock, NotificationProperties.DEFAULT_ZONE);
    }
}
