package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ConnectImapRequest;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailAlertStatusResponse;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailSyncResultResponse;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import com.example.expensetracker.domain.emailalert.model.EmailAlertConnection;
import com.example.expensetracker.domain.emailalert.model.ProcessedEmailAlert;
import com.example.expensetracker.domain.emailalert.repository.EmailAlertConnectionRepository;
import com.example.expensetracker.domain.emailalert.repository.ProcessedEmailAlertRepository;
import com.example.expensetracker.domain.emailalert.service.EmailAlertDeduplicator.CrossChannelMatch;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import jakarta.mail.Folder;
import jakarta.mail.Message;
import jakarta.mail.Session;
import jakarta.mail.Store;
import jakarta.mail.UIDFolder;
import java.time.Instant;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Properties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Manages Universal IMAP mailbox connections and executes read-only bank alert ingestion.
 *
 * <p>Opens {@code INBOX} strictly in {@link Folder#READ_ONLY} mode so emails are never deleted
 * or marked read, validates public IMAP hosts against SSRF, and deduplicates transactions
 * across IMAP re-syncs and cross-channel captures (SMS/notification + email) using message ID
 * hash, UTR/RRN, and a time-windowed amount/direction match.</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailAlertService {

    private static final int DEFAULT_IMAP_PORT = 993;
    private static final int MAX_MESSAGES_PER_SYNC = 100;
    private static final int TIMEOUT_MS = 15000;

    private final EmailAlertConnectionRepository connectionRepository;
    private final ProcessedEmailAlertRepository processedRepository;
    private final EmailAlertDeduplicator deduplicator;
    private final EmailAlertCategoryClassifier categoryClassifier;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final UserProfileService userService;
    private final ImapCredentialCipher cipher;
    private final BankAlertEmailParser parser;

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

    @Transactional
    public EmailSyncResultResponse syncForUser(Long userId) {
        EmailAlertConnection connection = connectionRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalStateException("No IMAP email alert connection configured"));
        ImapMessageReader.validatePublicImapHost(connection.getImapHost());

        String password = cipher.decrypt(connection.getEncryptedAppPassword());
        int scanned = 0;
        int recorded = 0;
        int skipped = 0;
        long maxUid = connection.getLastUid() == null ? 0L : connection.getLastUid();
        Instant now = Instant.now();
        Map<String, Category> categoryCache = new HashMap<>();

        Properties props = new Properties();
        props.put("mail.store.protocol", "imaps");
        props.put("mail.imaps.ssl.enable", "true");
        props.put("mail.imaps.connectiontimeout", String.valueOf(TIMEOUT_MS));
        props.put("mail.imaps.timeout", String.valueOf(TIMEOUT_MS));
        props.put("mail.imaps.writetimeout", String.valueOf(TIMEOUT_MS));

        try (Store store = Session.getInstance(props).getStore("imaps")) {
            store.connect(connection.getImapHost(), connection.getImapPort(), connection.getEmailAddress(), password);
            try (Folder inbox = store.getFolder("INBOX")) {
                inbox.open(Folder.READ_ONLY);
                UIDFolder uidFolder = inbox instanceof UIDFolder u ? u : null;
                int total = inbox.getMessageCount();
                Message[] messages = uidFolder != null && maxUid > 0
                        ? uidFolder.getMessagesByUID(maxUid + 1, UIDFolder.LASTUID)
                        : total == 0
                            ? new Message[0]
                            : inbox.getMessages(Math.max(1, total - MAX_MESSAGES_PER_SYNC + 1), total);

                int start = Math.max(0, messages.length - MAX_MESSAGES_PER_SYNC);
                for (int i = start; i < messages.length; i++) {
                    Message msg = messages[i];
                    scanned++;
                    if (uidFolder != null) {
                        maxUid = Math.max(maxUid, uidFolder.getUID(msg));
                    }
                    String[] msgIds = msg.getHeader("Message-ID");
                    String messageId = (msgIds != null && msgIds.length > 0) ? msgIds[0] : null;
                    Date received = msg.getReceivedDate() != null ? msg.getReceivedDate() : msg.getSentDate();
                    Instant receivedAt = received != null ? received.toInstant() : now;
                    Optional<ParsedEmailTransaction> parsed = parser.parse(
                        ImapMessageReader.extractFrom(msg),
                        messageId,
                        msg.getSubject(),
                        ImapMessageReader.extractText(msg),
                        receivedAt
                    );
                    if (parsed.isEmpty()) continue;
                    ParsedEmailTransaction tx = parsed.get();
                    if (deduplicator.isAlreadyProcessedEmail(userId, tx)) {
                        skipped++;
                        continue;
                    }
                    Optional<CrossChannelMatch> crossMatch = deduplicator.findCrossChannelMatch(userId, tx, receivedAt);
                    if (crossMatch.isPresent()) {
                        saveProcessedMarker(connection.getUser(), tx, crossMatch.get().expenseId(), crossMatch.get().incomeId(), now);
                        skipped++;
                        continue;
                    }
                    persistTransaction(connection.getUser(), tx, now, categoryCache);
                    recorded++;
                }
            }
            connection.setLastUid(maxUid);
            connection.setLastSyncedAt(now);
            connection.setLastSyncError(null);
            long prev = connection.getAlertsCapturedTotal() == null ? 0L : connection.getAlertsCapturedTotal();
            connection.setAlertsCapturedTotal(prev + recorded);
            connectionRepository.save(connection);
            return new EmailSyncResultResponse(scanned, recorded, skipped, now, null);
        } catch (Exception ex) {
            String friendly = ImapErrorMapper.toFriendlyMessage(ex);
            connection.setLastSyncedAt(now);
            connection.setLastSyncError(friendly.length() > 250 ? friendly.substring(0, 250) : friendly);
            connectionRepository.save(connection);
            log.warn("IMAP sync failed for userId={}: {}", userId, ex.getClass().getSimpleName());
            return new EmailSyncResultResponse(scanned, recorded, skipped, now, connection.getLastSyncError());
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
            c.getAlertsCapturedTotal() == null ? 0L : c.getAlertsCapturedTotal()
        );
    }

    private void persistTransaction(User user, ParsedEmailTransaction tx, Instant now, Map<String, Category> categoryCache) {
        String refSuffix = tx.referenceId() != null ? " (Ref: " + tx.referenceId() + ")" : "";
        Long expenseId = null;
        Long incomeId = null;
        if ("CREDIT".equals(tx.direction())) {
            incomeId = incomeRepository.save(Income.builder()
                .user(user)
                .amount(tx.amount())
                .source(tx.merchant())
                .description("Auto-captured via email alert" + refSuffix)
                .incomeDate(tx.transactionDate())
                .isRecurring(false)
                .build()).getId();
        } else {
            Category category = categoryClassifier.classifyExpenseCategory(user, tx, categoryCache).orElse(null);
            expenseId = expenseRepository.save(Expense.builder()
                .user(user)
                .category(category)
                .amount(tx.amount())
                .description(tx.merchant() + refSuffix)
                .expenseDate(tx.transactionDate())
                .isRecurring(false)
                .build()).getId();
        }
        saveProcessedMarker(user, tx, expenseId, incomeId, now);
    }

    private void saveProcessedMarker(
            User user,
            ParsedEmailTransaction tx,
            Long expenseId,
            Long incomeId,
            Instant now) {
        processedRepository.save(ProcessedEmailAlert.builder()
            .user(user)
            .messageIdHash(tx.messageIdHash())
            .referenceId(tx.referenceId())
            .fingerprint(tx.fingerprint())
            .direction(tx.direction())
            .amount(tx.amount())
            .expenseId(expenseId)
            .incomeId(incomeId)
            .processedAt(now)
            .build());
    }
}
