package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.model.EmailAlertConnection;
import com.example.expensetracker.domain.emailalert.repository.EmailAlertConnectionRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Periodically polls all enabled Universal IMAP connections for new bank transaction alerts.
 * Disabled unless {@code email.alerts.enabled=true} is configured.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "email.alerts.enabled", havingValue = "true")
@RequiredArgsConstructor
public class EmailAlertScheduler {

    private final EmailAlertConnectionRepository connectionRepository;
    private final EmailAlertService emailAlertService;

    @Scheduled(fixedDelayString = "${email.alerts.poll-interval-ms:900000}", initialDelay = 60000L)
    public void pollEnabledMailboxes() {
        List<EmailAlertConnection> enabled = connectionRepository.findByEnabledTrue();
        for (EmailAlertConnection connection : enabled) {
            try {
                emailAlertService.syncForUser(connection.getUser().getId());
            } catch (Exception ex) {
                log.warn("Scheduled IMAP sync failed for userId={}: {}",
                        connection.getUser().getId(), ex.getMessage());
            }
        }
    }
}
