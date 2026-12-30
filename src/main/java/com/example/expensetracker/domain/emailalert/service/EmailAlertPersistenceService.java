package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.EmailSyncResultResponse;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import com.example.expensetracker.domain.emailalert.model.EmailAlertConnection;
import com.example.expensetracker.domain.emailalert.model.ProcessedEmailAlert;
import com.example.expensetracker.domain.emailalert.repository.EmailAlertConnectionRepository;
import com.example.expensetracker.domain.emailalert.repository.ProcessedEmailAlertRepository;
import com.example.expensetracker.domain.emailalert.service.EmailAlertDeduplicator.CrossChannelMatch;
import com.example.expensetracker.domain.emailalert.service.ImapMailboxFetcher.FetchedEmailAlert;
import com.example.expensetracker.domain.emailalert.service.ImapMailboxFetcher.ImapFetchResult;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.service.category.CategoryResolutionSupport;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.config.CacheConfig;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Short-lived transactional persistence boundary for email alert syncs.
 * Keeps database connections checked out only for deduplication and inserts—never during IMAP or ML I/O.
 */
@Service
@RequiredArgsConstructor
public class EmailAlertPersistenceService {

    private final EmailAlertConnectionRepository connectionRepository;
    private final ProcessedEmailAlertRepository processedRepository;
    private final EmailAlertDeduplicator deduplicator;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final CategoryRepository categoryRepository;

    public record ConnectionSnapshot(
            Long userId,
            String emailAddress,
            String imapHost,
            int imapPort,
            String encryptedAppPassword,
            long lastUid) {}

    @Transactional(readOnly = true)
    public ConnectionSnapshot loadConnectionSnapshot(Long userId) {
        EmailAlertConnection c = connectionRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalStateException("No IMAP email alert connection configured"));
        return new ConnectionSnapshot(
                userId,
                c.getEmailAddress(),
                c.getImapHost(),
                c.getImapPort(),
                c.getEncryptedAppPassword(),
                c.getLastUid() == null ? 0L : c.getLastUid());
    }

    @Transactional
    @Caching(evict = {
        @CacheEvict(value = CacheConfig.USER_INCOMES, key = "#userId", condition = "#userId != null"),
        @CacheEvict(value = CacheConfig.USER_CATEGORIES, key = "#userId", condition = "#userId != null")
    })
    public EmailSyncResultResponse recordSyncOutcome(
            Long userId,
            ImapFetchResult fetchResult,
            Map<String, String> predictedCategoriesByHash,
            Instant now) {
        EmailAlertConnection connection = connectionRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalStateException("No IMAP email alert connection configured"));
        User user = connection.getUser();
        Map<String, Category> categoryCache = new HashMap<>();

        int recorded = 0;
        int skipped = 0;
        for (FetchedEmailAlert alert : fetchResult.alerts()) {
            ParsedEmailTransaction tx = alert.tx();
            if (deduplicator.isAlreadyProcessedEmail(userId, tx)) {
                skipped++;
                continue;
            }
            Optional<CrossChannelMatch> crossMatch =
                    deduplicator.findCrossChannelMatch(userId, tx, alert.receivedAt());
            if (crossMatch.isPresent()) {
                saveProcessedMarker(user, tx, crossMatch.get().expenseId(), crossMatch.get().incomeId(), now);
                skipped++;
                continue;
            }
            String predictedName = predictedCategoriesByHash.get(tx.messageIdHash());
            Category category = (predictedName != null && !predictedName.isBlank())
                    ? CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                            predictedName, user, categoryRepository, categoryCache)
                    : null;
            persistTransaction(user, tx, category, now);
            recorded++;
        }

        connection.setLastUid(fetchResult.maxUid());
        connection.setLastSyncedAt(now);
        connection.setLastSyncError(null);
        long prev = connection.getAlertsCapturedTotal() == null ? 0L : connection.getAlertsCapturedTotal();
        connection.setAlertsCapturedTotal(prev + recorded);
        connectionRepository.save(connection);
        return new EmailSyncResultResponse(fetchResult.scanned(), recorded, skipped, now, null);
    }

    @Transactional
    public EmailSyncResultResponse recordSyncError(Long userId, String userMessage, Instant now) {
        connectionRepository.findByUserId(userId).ifPresent(connection -> {
            connection.setLastSyncError(userMessage);
            connectionRepository.save(connection);
        });
        return new EmailSyncResultResponse(0, 0, 0, now, userMessage);
    }

    private void persistTransaction(User user, ParsedEmailTransaction tx, Category category, Instant now) {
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
            User user, ParsedEmailTransaction tx, Long expenseId, Long incomeId, Instant now) {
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
