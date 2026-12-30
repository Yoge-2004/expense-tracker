package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.repository.EmailAlertConnectionRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.task.TaskExecutor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Periodically fans out read-only Universal IMAP syncs concurrently across enabled users
 * using the bounded virtual-thread {@link TaskExecutor}.
 * Disabled unless {@code email.alerts.enabled=true} is configured.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "email.alerts.enabled", havingValue = "true")
@RequiredArgsConstructor
public class EmailAlertScheduler {

    private final EmailAlertConnectionRepository connectionRepository;
    private final EmailAlertService emailAlertService;
    private final TaskExecutor taskExecutor;
    private final Set<Long> inFlightUserIds = ConcurrentHashMap.newKeySet();

    @Scheduled(fixedDelayString = "${email.alerts.poll-interval-ms:900000}", initialDelay = 60000L)
    public void pollEnabledMailboxes() {
        List<Long> userIds = connectionRepository.findEnabledUserIds();
        if (userIds.isEmpty()) {
            return;
        }
        List<CompletableFuture<Void>> tasks = new ArrayList<>(userIds.size());
        for (Long userId : userIds) {
            if (userId == null || !inFlightUserIds.add(userId)) {
                continue;
            }
            tasks.add(CompletableFuture.runAsync(() -> syncSafely(userId), taskExecutor));
        }
        if (!tasks.isEmpty()) {
            CompletableFuture.allOf(tasks.toArray(new CompletableFuture[0])).join();
        }
    }

    private void syncSafely(Long userId) {
        try {
            emailAlertService.syncForUser(userId);
        } catch (Exception ex) {
            log.warn("Scheduled IMAP sync failed for userId={}: {}", userId, ex.getMessage());
        } finally {
            inFlightUserIds.remove(userId);
        }
    }
}
