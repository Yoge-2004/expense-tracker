package com.example.expensetracker.domain.loan.service;

import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.model.LoanType;
import java.math.BigDecimal;
import java.util.List;

/**
 * Stateless validation, DTO mapping, and debt metrics aggregation for loan adjustments.
 */
final class LoanAdjustmentSupport {

    private LoanAdjustmentSupport() {
    }

    static void validateLoanId(Long id) {
        if (id == null) {
            throw new IllegalArgumentException("Loan adjustment ID cannot be null");
        }
    }

    static void validateLoanRequest(LoanAdjustmentRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Loan adjustment request cannot be null");
        }
        if (request.counterparty() == null || request.counterparty().isBlank()) {
            throw new IllegalArgumentException("Counterparty name cannot be blank");
        }
        if (request.type() == null) {
            throw new IllegalArgumentException("Loan type must be specified");
        }
        if (request.amount() == null || request.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Loan amount must be greater than zero");
        }
        if (request.adjustmentDate() == null) {
            throw new IllegalArgumentException("Adjustment date cannot be null");
        }
    }

    static LoanMetricsDto computeMetrics(List<LoanAdjustment> raw) {
        List<LoanAdjustment> list = raw == null ? List.of() : raw;
        BigDecimal totalLent = BigDecimal.ZERO;
        BigDecimal totalBorrowed = BigDecimal.ZERO;
        BigDecimal lentPending = BigDecimal.ZERO;
        BigDecimal borrowedPending = BigDecimal.ZERO;
        long totalCount = 0;
        long pendingCount = 0;
        long settledCount = 0;

        for (LoanAdjustment l : list) {
            if (l == null) {
                continue;
            }
            totalCount++;
            BigDecimal amt = l.getAmount() != null ? l.getAmount() : BigDecimal.ZERO;
            boolean isLent = l.getType() == LoanType.LENT;
            boolean settled = l.isSettled();

            if (isLent) {
                totalLent = totalLent.add(amt);
                if (!settled) {
                    lentPending = lentPending.add(amt);
                }
            } else if (l.getType() == LoanType.BORROWED) {
                totalBorrowed = totalBorrowed.add(amt);
                if (!settled) {
                    borrowedPending = borrowedPending.add(amt);
                }
            }

            if (settled) {
                settledCount++;
            } else {
                pendingCount++;
            }
        }

        BigDecimal netBalance = lentPending.subtract(borrowedPending);
        return new LoanMetricsDto(
                totalLent, totalBorrowed, lentPending, borrowedPending,
                netBalance, totalCount, pendingCount, settledCount
        );
    }

    static LoanAdjustmentDto toDto(LoanAdjustment entity) {
        Long expenseId = entity.getExpense() != null ? entity.getExpense().getId() : null;
        String expenseDesc = entity.getExpense() != null ? entity.getExpense().getDescription() : null;
        BigDecimal expenseAmt = entity.getExpense() != null ? entity.getExpense().getAmount() : null;

        return new LoanAdjustmentDto(
                entity.getId(),
                entity.getCounterparty(),
                entity.getType(),
                entity.getAmount(),
                entity.getAdjustmentDate(),
                entity.getDueDate(),
                entity.getNotes(),
                entity.isSettled(),
                entity.getSettledDate(),
                expenseId,
                expenseDesc,
                expenseAmt,
                entity.getReminderEnabled(),
                entity.getReminderDate(),
                entity.getReminderTime(),
                entity.getReminderFrequency(),
                entity.getCreatedAt()
        );
    }
}
