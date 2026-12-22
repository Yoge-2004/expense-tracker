package com.example.expensetracker.domain.admin.service.ops;


import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.task.TaskExecutor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicInteger;

import com.example.expensetracker.domain.admin.dto.AdminBroadcastRequest;
import com.example.expensetracker.domain.admin.dto.AdminBroadcastResultDto;
import com.example.expensetracker.domain.notification.model.NotificationType;
import com.example.expensetracker.domain.notification.service.NotificationService;
import com.example.expensetracker.domain.notification.service.PendingNotification;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.concurrent.BoundedFanOut;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;



/**
 * Implementation of {@link AdminNotificationBroadcastService}.
 *
 * <p>Users are read in fixed-size pages so a large user base is never loaded into memory at once.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminNotificationBroadcastServiceImpl implements AdminNotificationBroadcastService {

    private static final int BATCH_SIZE = 200;
    private static final Set<String> AUDIENCES = Set.of("ALL", "ACTIVE", "ADMINS");

    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final AdminAuditService auditService;
    private final StepUpPinVerifier stepUpPinVerifier;
    private final TaskExecutor taskExecutor;

    @Value("${app.async.batch-concurrency:4}")
    private int batchConcurrency = 4;

    @Autowired
    public AdminNotificationBroadcastServiceImpl(
            UserRepository userRepository,
            NotificationService notificationService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            @Autowired(required = false) TaskExecutor taskExecutor) {
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository");
        this.notificationService = Objects.requireNonNull(notificationService, "notificationService");
        this.auditService = Objects.requireNonNull(auditService, "auditService");
        this.stepUpPinVerifier = Objects.requireNonNull(stepUpPinVerifier, "stepUpPinVerifier");
        this.taskExecutor = taskExecutor;
    }

    @Override
    public AdminBroadcastResultDto broadcastAnnouncement(AdminBroadcastRequest request,
                                                         User actor,
                                                         String ipAddress,
                                                         String userAgent) {
        if (request == null) {
            throw new BadRequestException("Broadcast request cannot be null");
        }
        if (actor == null) {
            throw new BadRequestException("Authenticated actor is required");
        }
        stepUpPinVerifier.verify(actor, request.stepUpPin());

        String audience = request.targetAudience() == null || request.targetAudience().isBlank()
                ? "ALL"
                : request.targetAudience().trim().toUpperCase(Locale.ROOT);
        if (!AUDIENCES.contains(audience)) {
            throw new BadRequestException("Unknown audience '" + LoggingUtils.sanitize(request.targetAudience())
                    + "'. Use ALL, ACTIVE or ADMINS.");
        }

        AtomicInteger targeted = new AtomicInteger(0);
        AtomicInteger successCount = new AtomicInteger(0);
        AtomicInteger failedCount = new AtomicInteger(0);
        String broadcastId = "admin-broadcast-" + UUID.randomUUID();
        String route = request.route() != null && !request.route().isBlank() ? request.route().trim() : "/dashboard";
        Executor executor = taskExecutor != null ? taskExecutor : Runnable::run;
        int concurrency = Math.max(1, batchConcurrency);

        Pageable pageable = PageRequest.of(0, BATCH_SIZE, Sort.by("id"));
        Page<User> page;
        do {
            page = userRepository.findAll(pageable);
            if (page == null) {
                break;
            }
            List<User> matched = page.getContent().stream()
                    .filter(u -> u != null && matchesAudience(u, audience))
                    .toList();
            targeted.addAndGet(matched.size());
            BoundedFanOut.forEach(matched, concurrency, executor, u -> {
                try {
                    PendingNotification pending = new PendingNotification(
                            NotificationType.SYSTEM,
                            request.title(),
                            request.message(),
                            route,
                            broadcastId + "-user-" + u.getId()
                    );
                    if (notificationService.notify(u, pending)) {
                        successCount.incrementAndGet();
                    } else {
                        failedCount.incrementAndGet();
                    }
                } catch (Exception ex) {
                    log.warn("Failed to dispatch broadcast to user {}: {}", u.getId(), LoggingUtils.sanitize(ex.getMessage()));
                    failedCount.incrementAndGet();
                }
            });
            pageable = page.nextPageable();
        } while (page.hasNext());

        auditService.recordAction(
                actor.getId(),
                actor.getUsername() != null ? actor.getUsername() : actor.getEmail(),
                "BROADCAST_ANNOUNCEMENT",
                "NOTIFICATION",
                audience,
                String.format(Locale.ROOT, "Title: '%s', Targeted: %d, Success: %d, Failed: %d",
                        request.title(), targeted.get(), successCount.get(), failedCount.get()),
                ipAddress,
                userAgent
        );

        log.info("Broadcast '{}' completed: targeted={}, sent={}",
                LoggingUtils.sanitize(request.title()), targeted.get(), successCount.get());

        return new AdminBroadcastResultDto(targeted.get(), successCount.get(), failedCount.get(), "COMPLETED");
    }

    private static boolean matchesAudience(User user, String audience) {
        return switch (audience) {
            case "ACTIVE" -> user.isEnabled() && !user.isAccountLocked();
            case "ADMINS" -> user.isAdmin();
            default -> true;
        };
    }
}
