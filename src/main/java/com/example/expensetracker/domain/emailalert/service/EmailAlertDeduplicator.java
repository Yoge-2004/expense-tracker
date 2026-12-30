package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import com.example.expensetracker.domain.emailalert.repository.ProcessedEmailAlertRepository;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

/**
 * Deduplicates incoming bank alert emails against both prior IMAP sync records
 * and existing ledger entries captured via other channels (such as Android SMS/notification capture).
 */
@Component
@RequiredArgsConstructor
public class EmailAlertDeduplicator {

    static final Duration CROSS_CHANNEL_WINDOW = Duration.ofMinutes(15);
    private static final PageRequest TOP_ONE = PageRequest.of(0, 1);

    private final ProcessedEmailAlertRepository processedRepository;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;

    public record CrossChannelMatch(Long expenseId, Long incomeId) {}

    /** Returns true if this email was already processed in an earlier IMAP sync. */
    public boolean isAlreadyProcessedEmail(Long userId, ParsedEmailTransaction tx) {
        if (processedRepository.existsByUserIdAndMessageIdHash(userId, tx.messageIdHash())) {
            return true;
        }
        if (tx.referenceId() != null && processedRepository.existsByUserIdAndReferenceId(userId, tx.referenceId())) {
            return true;
        }
        return processedRepository.existsByUserIdAndFingerprint(userId, tx.fingerprint());
    }

    /**
     * Checks whether an equivalent transaction was already recorded in the ledger
     * (for example by Android SMS/notification capture) by matching either the bank
     * reference ID (UTR/RRN) or the exact amount within a ±15-minute window.
     */
    public Optional<CrossChannelMatch> findCrossChannelMatch(
            Long userId,
            ParsedEmailTransaction tx,
            Instant receivedAt) {
        Instant anchor = receivedAt != null ? receivedAt : Instant.now();
        LocalDateTime createdAfter = LocalDateTime.ofInstant(anchor.minus(CROSS_CHANNEL_WINDOW), ZoneOffset.UTC);
        LocalDateTime createdBefore = LocalDateTime.ofInstant(anchor.plus(CROSS_CHANNEL_WINDOW), ZoneOffset.UTC);
        LocalDate startDate = tx.transactionDate().minusDays(1);
        LocalDate endDate = tx.transactionDate().plusDays(1);

        if ("CREDIT".equals(tx.direction())) {
            if (tx.referenceId() != null && !tx.referenceId().isBlank()) {
                Optional<Income> byRef = incomeRepository
                        .findFirstByUserIdAndDescriptionContainingIgnoreCase(userId, tx.referenceId());
                if (byRef.isPresent()) {
                    return Optional.of(new CrossChannelMatch(null, byRef.get().getId()));
                }
            }
            List<Income> recent = incomeRepository.findRecentCrossChannelMatch(
                    userId, tx.amount(), startDate, endDate, createdAfter, createdBefore, TOP_ONE);
            if (!recent.isEmpty()) {
                return Optional.of(new CrossChannelMatch(null, recent.get(0).getId()));
            }
            return Optional.empty();
        }

        if (tx.referenceId() != null && !tx.referenceId().isBlank()) {
            Optional<Expense> byRef = expenseRepository
                    .findFirstByUserIdAndDescriptionContainingIgnoreCase(userId, tx.referenceId());
            if (byRef.isPresent()) {
                return Optional.of(new CrossChannelMatch(byRef.get().getId(), null));
            }
        }
        List<Expense> recent = expenseRepository.findRecentCrossChannelMatch(
                userId, tx.amount(), startDate, endDate, createdAfter, createdBefore, TOP_ONE);
        if (!recent.isEmpty()) {
            return Optional.of(new CrossChannelMatch(recent.get(0).getId(), null));
        }
        return Optional.empty();
    }
}package com.example.expensetracker.domain.emailalert.service;
