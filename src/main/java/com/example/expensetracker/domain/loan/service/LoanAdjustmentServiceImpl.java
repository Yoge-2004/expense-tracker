package com.example.expensetracker.domain.loan.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.model.LoanType;
import com.example.expensetracker.domain.loan.repository.LoanAdjustmentRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Service implementation for managing peer loans, friend adjustments, connected expenses,
 * reminder schedules, and debt metrics.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class LoanAdjustmentServiceImpl implements LoanAdjustmentService {

    private final LoanAdjustmentRepository loanAdjustmentRepository;
    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    private final Clock clock;

    @Autowired
    public LoanAdjustmentServiceImpl(
            LoanAdjustmentRepository loanAdjustmentRepository,
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            ObjectProvider<Clock> clockProvider,
            @Value("${app.notifications.zone:Asia/Kolkata}") String zone) {
        this(loanAdjustmentRepository, userRepository, expenseRepository,
                NotificationProperties.inZone(
                        clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC(), zone));
    }

    public LoanAdjustmentServiceImpl(
            LoanAdjustmentRepository loanAdjustmentRepository,
            UserRepository userRepository,
            ExpenseRepository expenseRepository) {
        this(loanAdjustmentRepository, userRepository, expenseRepository, Clock.systemUTC());
    }

    public LoanAdjustmentServiceImpl(
            LoanAdjustmentRepository loanAdjustmentRepository,
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            Clock clock) {
        this.loanAdjustmentRepository = Objects.requireNonNull(loanAdjustmentRepository, "loanAdjustmentRepository must not be null");
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public List<LoanAdjustmentDto> getLoansForUser(Long userId) {
        User user = findUserOrThrow(userId);
        List<LoanAdjustment> loans = loanAdjustmentRepository.findByUserOrderByAdjustmentDateDescIdDesc(user);
        if (loans == null) {
            return List.of();
        }
        return loans.stream()
                .filter(Objects::nonNull)
                .map(this::toDto)
                .toList();
    }

    @Override
    public LoanAdjustmentDto getLoanById(Long id, Long userId) {
        validateLoanId(id);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));
        return toDto(loan);
    }

    @Override
    @Transactional
    public LoanAdjustmentDto createLoan(LoanAdjustmentRequest request, Long userId) {
        validateLoanRequest(request);
        User user = findUserOrThrow(userId);

        Expense linkedExpense = null;
        if (request.expenseId() != null) {
            linkedExpense = expenseRepository.findByIdAndUser(request.expenseId(), user)
                    .orElseThrow(() -> new ResourceNotFoundException("Linked expense not found with id: " + request.expenseId()));
        }

        boolean settled = Boolean.TRUE.equals(request.isSettled());
        boolean reminderEnabled = Boolean.TRUE.equals(request.reminderEnabled());

        LoanAdjustment entity = LoanAdjustment.builder()
                .counterparty(request.counterparty().trim())
                .type(request.type())
                .amount(request.amount())
                .adjustmentDate(request.adjustmentDate())
                .dueDate(request.dueDate())
                .notes(request.notes() != null ? request.notes().trim() : null)
                .isSettled(settled)
                .settledDate(settled ? LocalDate.now(clock) : null)
                .expense(linkedExpense)
                .reminderEnabled(reminderEnabled)
                .reminderDate(request.reminderDate() != null ? request.reminderDate() : request.dueDate())
                .reminderTime(request.reminderTime())
                .reminderFrequency(request.reminderFrequency() != null ? request.reminderFrequency() : "ONCE")
                .user(user)
                .build();

        LoanAdjustment saved = loanAdjustmentRepository.save(entity);
        log.info("Created loan adjustment id={} for userId={}, type={}, counterparty='{}', amount={}, linkedExpenseId={}",
                saved.getId(), userId, saved.getType(), LoggingUtils.sanitize(saved.getCounterparty()), saved.getAmount(),
                linkedExpense != null ? linkedExpense.getId() : null);
        return toDto(saved);
    }

    @Override
    @Transactional
    public LoanAdjustmentDto updateLoan(Long id, LoanAdjustmentRequest request, Long userId) {
        validateLoanId(id);
        validateLoanRequest(request);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));

        loan.setCounterparty(request.counterparty().trim());
        loan.setType(request.type());
        loan.setAmount(request.amount());
        loan.setAdjustmentDate(request.adjustmentDate());
        loan.setDueDate(request.dueDate());
        loan.setNotes(request.notes() != null ? request.notes().trim() : null);

        if (request.expenseId() != null) {
            Expense linked = expenseRepository.findByIdAndUser(request.expenseId(), user)
                    .orElseThrow(() -> new ResourceNotFoundException("Linked expense not found with id: " + request.expenseId()));
            loan.setExpense(linked);
        } else {
            loan.setExpense(null);
        }

        if (request.reminderEnabled() != null) {
            loan.setReminderEnabled(request.reminderEnabled());
        }
        if (request.reminderDate() != null) {
            loan.setReminderDate(request.reminderDate());
        }
        if (request.reminderTime() != null) {
            loan.setReminderTime(request.reminderTime());
        }
        if (request.reminderFrequency() != null) {
            loan.setReminderFrequency(request.reminderFrequency());
        }

        if (request.isSettled() != null) {
            boolean wasSettled = loan.isSettled();
            boolean nowSettled = request.isSettled();
            loan.setIsSettled(nowSettled);
            if (!wasSettled && nowSettled) {
                loan.setSettledDate(LocalDate.now(clock));
            } else if (wasSettled && !nowSettled) {
                loan.setSettledDate(null);
            }
        }

        LoanAdjustment updated = loanAdjustmentRepository.save(loan);
        log.info("Updated loan adjustment id={} for userId={}", id, userId);
        return toDto(updated);
    }

    @Override
    @Transactional
    public LoanAdjustmentDto toggleSettleLoan(Long id, Long userId) {
        validateLoanId(id);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));

        boolean nextSettled = !loan.isSettled();
        loan.setIsSettled(nextSettled);
        loan.setSettledDate(nextSettled ? LocalDate.now(clock) : null);

        LoanAdjustment saved = loanAdjustmentRepository.save(loan);
        log.info("Toggled settlement for loan adjustment id={} to isSettled={} for userId={}",
                id, nextSettled, userId);
        return toDto(saved);
    }

    @Override
    @Transactional
    public void deleteLoan(Long id, Long userId) {
        validateLoanId(id);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));

        loanAdjustmentRepository.delete(loan);
        log.info("Deleted loan adjustment id={} for userId={}", id, userId);
    }

    @Override
    public LoanMetricsDto getLoanMetrics(Long userId) {
        User user = findUserOrThrow(userId);
        List<LoanAdjustment> raw = loanAdjustmentRepository.findByUserOrderByAdjustmentDateDescIdDesc(user);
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
                totalLent,
                totalBorrowed,
                lentPending,
                borrowedPending,
                netBalance,
                totalCount,
                pendingCount,
                settledCount
        );
    }

    private void validateLoanId(Long id) {
        if (id == null) {
            throw new IllegalArgumentException("Loan adjustment ID cannot be null");
        }
    }

    private void validateLoanRequest(LoanAdjustmentRequest request) {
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

    private User findUserOrThrow(Long userId) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID cannot be null");
        }
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + userId));
    }

    private LoanAdjustmentDto toDto(LoanAdjustment entity) {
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
