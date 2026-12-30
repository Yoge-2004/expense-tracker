package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ConnectImapRequest;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailAlertStatusResponse;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailSyncResultResponse;
import com.example.expensetracker.domain.emailalert.model.EmailAlertConnection;
import com.example.expensetracker.domain.emailalert.repository.EmailAlertConnectionRepository;
import com.example.expensetracker.domain.emailalert.service.EmailAlertPersistenceService.ConnectionSnapshot;
import com.example.expensetracker.domain.emailalert.service.ImapMailboxFetcher.FetchedEmailAlert;
import com.example.expensetracker.domain.emailalert.service.ImapMailboxFetcher.ImapFetchResult;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Orchestrates Universal IMAP mailbox connections and read-only bank alert ingestion.
 *
 * <p>Executes IMAP fetching and AI category inference completely outside any database
 * transaction, delegating only short-lived reads and inserts to
 * {@link EmailAlertPersistenceService} so slow mail/ML calls never exhaust HikariCP.</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailAlertService {

    private static final int DEFAULT_IMAP_PORT = 993;

    private final EmailAlertConnectionRepository connectionRepository;
    private final EmailAlertPersistenceService persistenceService;
    private final ImapMailboxFetcher mailboxFetcher;
    private final EmailAlertCategoryClassifier categoryClassifier;
    private final UserProfileService userService;
    private final ImapCredentialCipher cipher;

    @Transactional(readOnly = true)
    public EmailAlertStatusResponse getStatus(Long userId) {
        return connectionRepository.findByUserId(userId)
                .map(this::toStatus)
                .orElseGet(() -> new EmailAlertStatusResponse(false, false, null, null, null, null, null, 0L));
    }

    @Transactional
    public EmailAlertStatusResponse connect(Long userId, ConnectImapRequest request) {
        ImapMessageReader.validatePublicImapHost(request.imapHost());
        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        int port = request.imapPort() == null ? DEFAULT_IMAP_PORT : request.imapPort();
        String encrypted = cipher.encrypt(request.appPassword().trim());

        EmailAlertConnection connection = connectionRepository.findByUserId(userId)
                .orElseGet(() -> EmailAlertConnection.builder().user(user).build());
        connection.setEmailAddress(request.emailAddress().trim());
        connection.setImapHost(request.imapHost().trim());
        connection.setImapPort(port);
        connection.setEncryptedAppPassword(encrypted);
        connection.setEnabled(request.enabled() == null || request.enabled());
        connection.setLastSyncError(null);
        return toStatus(connectionRepository.save(connection));
    }

    @Transactional
    public void disconnect(Long userId) {
        connectionRepository.deleteByUserId(userId);
    }

    /**
     * Syncs a user's mailbox with zero database connections held during IMAP or ML network I/O.
     */
    public EmailSyncResultResponse syncForUser(Long userId) {
        ConnectionSnapshot snapshot = persistenceService.loadConnectionSnapshot(userId);
        Instant now = Instant.now();

        try {
            String password = cipher.decrypt(snapshot.encryptedAppPassword());
            ImapFetchResult fetchResult = mailboxFetcher.fetchNewAlerts(
                    snapshot.imapHost(),
                    snapshot.imapPort(),
                    snapshot.emailAddress(),
                    password,
                    snapshot.lastUid(),
                    now);

            Map<String, String> predictedCategories = new HashMap<>();
            for (FetchedEmailAlert alert : fetchResult.alerts()) {
                categoryClassifier.predictCategoryName(alert.tx())
                        .ifPresent(name -> predictedCategories.put(alert.tx().messageIdHash(), name));
            }

            return persistenceService.recordSyncOutcome(userId, fetchResult, predictedCategories, now);
        } catch (Exception ex) {
            String userMessage = ImapErrorMapper.toFriendlyMessage(ex);
            log.warn("IMAP sync failed for userId={}: {}", userId, ex.getClass().getSimpleName());
            return persistenceService.recordSyncError(userId, userMessage, now);
        }
    }

    private EmailAlertStatusResponse toStatus(EmailAlertConnection c) {
        return new EmailAlertStatusResponse(
                true,
                Boolean.TRUE.equals(c.getEnabled()),
                c.getEmailAddress(),
                c.getImapHost(),
                c.getImapPort(),
                c.getLastSyncedAt(),
                c.getLastSyncError(),
                c.getAlertsCapturedTotal() == null ? 0L : c.getAlertsCapturedTotal());
    }
}
