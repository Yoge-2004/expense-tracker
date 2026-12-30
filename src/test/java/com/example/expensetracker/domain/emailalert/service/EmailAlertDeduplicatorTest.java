package com.example.expensetracker.domain.emailalert.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import com.example.expensetracker.domain.emailalert.repository.ProcessedEmailAlertRepository;
import com.example.expensetracker.domain.emailalert.service.EmailAlertDeduplicator.CrossChannelMatch;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class EmailAlertDeduplicatorTest {

    private final ProcessedEmailAlertRepository processedRepository = mock(ProcessedEmailAlertRepository.class);
    private final ExpenseRepository expenseRepository = mock(ExpenseRepository.class);
    private final IncomeRepository incomeRepository = mock(IncomeRepository.class);
    private final EmailAlertDeduplicator deduplicator =
            new EmailAlertDeduplicator(processedRepository, expenseRepository, incomeRepository);

    private ParsedEmailTransaction sampleTx(String direction, String refId) {
        return new ParsedEmailTransaction(
                direction,
                new BigDecimal("499.00"),
                "INR",
                "Swiggy",
                refId,
                LocalDate.of(2026, 12, 30),
                "hash-123",
                direction + "|499.00|12345");
    }

    @Test
    void detectsAlreadyProcessedEmailByHashRefOrFingerprint() {
        ParsedEmailTransaction tx = sampleTx("DEBIT", "UTR12345678");
        when(processedRepository.existsByUserIdAndMessageIdHash(1L, "hash-123")).thenReturn(true);
        assertTrue(deduplicator.isAlreadyProcessedEmail(1L, tx));
    }

    @Test
    void matchesCrossChannelDebitByReferenceIdFirst() {
        ParsedEmailTransaction tx = sampleTx("DEBIT", "UTR987654321");
        Expense existing = Expense.builder().id(42L).amount(new BigDecimal("499.00")).build();
        when(expenseRepository.findFirstByUserIdAndDescriptionContainingIgnoreCase(1L, "UTR987654321"))
                .thenReturn(Optional.of(existing));

        Optional<CrossChannelMatch> match = deduplicator.findCrossChannelMatch(1L, tx, Instant.now());

        assertTrue(match.isPresent());
        assertEquals(42L, match.get().expenseId());
        assertNull(match.get().incomeId());
        verify(expenseRepository, never()).findRecentCrossChannelMatch(any(), any(), any(), any(), any(), any(), any());
    }

    @Test
    void matchesCrossChannelDebitByAmountWithinTimeWindow() {
        ParsedEmailTransaction tx = sampleTx("DEBIT", null);
        Expense existing = Expense.builder().id(77L).amount(new BigDecimal("499.00")).build();
        when(expenseRepository.findRecentCrossChannelMatch(
                eq(1L), eq(new BigDecimal("499.00")), any(), any(), any(), any(), any()))
                .thenReturn(List.of(existing));

        Optional<CrossChannelMatch> match = deduplicator.findCrossChannelMatch(1L, tx, Instant.now());

        assertTrue(match.isPresent());
        assertEquals(77L, match.get().expenseId());
    }

    @Test
    void matchesCrossChannelCreditByReferenceOrWindow() {
        ParsedEmailTransaction tx = sampleTx("CREDIT", "RRN55667788");
        Income existing = Income.builder().id(99L).amount(new BigDecimal("499.00")).build();
        when(incomeRepository.findFirstByUserIdAndDescriptionContainingIgnoreCase(1L, "RRN55667788"))
                .thenReturn(Optional.of(existing));

        Optional<CrossChannelMatch> match = deduplicator.findCrossChannelMatch(1L, tx, Instant.now());

        assertTrue(match.isPresent());
        assertNull(match.get().expenseId());
        assertEquals(99L, match.get().incomeId());
    }

    @Test
    void returnsEmptyWhenNoExistingLedgerEntryMatches() {
        ParsedEmailTransaction tx = sampleTx("DEBIT", "UTR00000000");
        when(expenseRepository.findFirstByUserIdAndDescriptionContainingIgnoreCase(1L, "UTR00000000"))
                .thenReturn(Optional.empty());
        when(expenseRepository.findRecentCrossChannelMatch(
                eq(1L), eq(new BigDecimal("499.00")), any(), any(), any(), any(), any()))
                .thenReturn(List.of());

        assertFalse(deduplicator.findCrossChannelMatch(1L, tx, Instant.now()).isPresent());
    }
}
