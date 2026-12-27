package com.example.expensetracker.domain.income.service;

import com.example.expensetracker.common.RecurrenceFrequency;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Set;

/**
 * Package-private recurrence normalization and field-update helpers for {@link IncomeServiceImpl}.
 */
final class IncomeRecurrenceSupport {

    private static final String FREQUENCY_MONTHLY = "MONTHLY";
    private static final Set<String> VALID_FREQUENCIES = Set.of("DAILY", "WEEKLY", "MONTHLY", "YEARLY", "CUSTOM");

    private IncomeRecurrenceSupport() {}

    static void applyCreateRecurrence(Income income) {
        if (Boolean.TRUE.equals(income.getIsRecurring())) {
            income.setFrequency(normalizeFrequency(income.getFrequency()));
            if (income.getIntervalDays() == null || income.getIntervalDays() < 1) {
                income.setIntervalDays(1);
            }
            if (income.getNextDueDate() == null && income.getIncomeDate() != null) {
                income.setNextDueDate(calculateNextOccurrence(
                        income.getIncomeDate(), income.getFrequency(), income.getIntervalDays()));
            }
        } else {
            income.setFrequency(null);
            income.setIntervalDays(null);
            income.setNextDueDate(null);
        }
    }

    static void applyUpdateFields(Income existing, IncomeRequest request) {
        if (request.amount() != null) {
            existing.setAmount(request.amount());
        }
        if (request.source() != null) {
            if (request.source().isBlank()) {
                throw new IllegalArgumentException("Income source must not be blank");
            }
            existing.setSource(request.source().trim());
        }
        if (request.description() != null) {
            existing.setDescription(request.description().trim());
        }
        if (request.incomeDate() != null) {
            existing.setIncomeDate(request.incomeDate());
        }
        if (request.isRecurring() != null) {
            existing.setIsRecurring(request.isRecurring());
            if (request.isRecurring()) {
                String freq = request.frequency() != null
                        ? normalizeFrequency(request.frequency())
                        : (existing.getFrequency() != null ? existing.getFrequency() : FREQUENCY_MONTHLY);
                existing.setFrequency(freq);
                if (request.intervalDays() != null) {
                    if (request.intervalDays() < 1) {
                        throw new IllegalArgumentException("Recurring interval days must be at least 1");
                    }
                    existing.setIntervalDays(request.intervalDays());
                } else if (existing.getIntervalDays() == null || existing.getIntervalDays() < 1) {
                    existing.setIntervalDays(1);
                }
                if (existing.getNextDueDate() == null && existing.getIncomeDate() != null) {
                    existing.setNextDueDate(calculateNextOccurrence(
                            existing.getIncomeDate(), existing.getFrequency(), existing.getIntervalDays()));
                }
            } else {
                existing.setFrequency(null);
                existing.setIntervalDays(null);
                existing.setNextDueDate(null);
            }
        }
        boolean scheduleChanged = false;
        if (request.frequency() != null && Boolean.TRUE.equals(existing.getIsRecurring())) {
            existing.setFrequency(normalizeFrequency(request.frequency()));
            scheduleChanged = true;
        }
        if (request.intervalDays() != null && Boolean.TRUE.equals(existing.getIsRecurring())) {
            if (request.intervalDays() < 1) {
                throw new IllegalArgumentException("Recurring interval days must be at least 1");
            }
            existing.setIntervalDays(request.intervalDays());
            scheduleChanged = true;
        }
        if ((scheduleChanged || request.incomeDate() != null)
                && Boolean.TRUE.equals(existing.getIsRecurring())
                && existing.getIncomeDate() != null) {
            existing.setNextDueDate(calculateNextOccurrence(
                    existing.getIncomeDate(), existing.getFrequency(), existing.getIntervalDays()));
        }
        IncomeRules.apply(existing, request);
    }

    static String normalizeFrequency(String frequency) {
        if (frequency == null || frequency.isBlank()) {
            return FREQUENCY_MONTHLY;
        }
        String normalized = frequency.trim().toUpperCase(Locale.ROOT);
        if (!VALID_FREQUENCIES.contains(normalized)) {
            throw new IllegalArgumentException("Frequency must be DAILY, WEEKLY, MONTHLY, YEARLY, or CUSTOM");
        }
        return normalized;
    }

    static LocalDate calculateNextOccurrence(LocalDate date, String freq, Integer intervalDays) {
        return RecurrenceFrequency
                .fromString(freq)
                .nextOccurrence(date, intervalDays != null && intervalDays > 0 ? intervalDays : 1);
    }
}
