package com.example.expensetracker.domain.loan.service;

import com.example.expensetracker.common.config.NotificationProperties;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentDto;
import com.example.expensetracker.domain.loan.dto.LoanAdjustmentRequest;
import com.example.expensetracker.domain.loan.dto.LoanMetricsDto;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.repository.LoanAdjustmentRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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
                .map(LoanAdjustmentSupport::toDto)
                .toList();
    }

    @Override
    public LoanAdjustmentDto getLoanById(Long id, Long userId) {
        LoanAdjustmentSupport.validateLoanId(id);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));
        return LoanAdjustmentSupport.toDto(loan);
    }

    @Override
    @Transactional
    public LoanAdjustmentDto createLoan(LoanAdjustmentRequest request, Long userId) {
        LoanAdjustmentSupport.validateLoanRequest(request);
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
        return LoanAdjustmentSupport.toDto(saved);
    }

    @Override
    @Transactional
    public LoanAdjustmentDto updateLoan(Long id, LoanAdjustmentRequest request, Long userId) {
        LoanAdjustmentSupport.validateLoanId(id);
        LoanAdjustmentSupport.validateLoanRequest(request);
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

        if (request.reminderEnabled() != null) loan.setReminderEnabled(request.reminderEnabled());
        if (request.reminderDate() != null) loan.setReminderDate(request.reminderDate());
        if (request.reminderTime() != null) loan.setReminderTime(request.reminderTime());
        if (request.reminderFrequency() != null) loan.setReminderFrequency(request.reminderFrequency());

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
        return LoanAdjustmentSupport.toDto(updated);
    }

    @Override
    @Transactional
    public LoanAdjustmentDto toggleSettleLoan(Long id, Long userId) {
        LoanAdjustmentSupport.validateLoanId(id);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));

        boolean nextSettled = !loan.isSettled();
        loan.setIsSettled(nextSettled);
        loan.setSettledDate(nextSettled ? LocalDate.now(clock) : null);

        LoanAdjustment saved = loanAdjustmentRepository.save(loan);
        log.info("Toggled settlement for loan adjustment id={} to isSettled={} for userId={}", id, nextSettled, userId);
        return LoanAdjustmentSupport.toDto(saved);
    }

    @Override
    @Transactional
    public void deleteLoan(Long id, Long userId) {
        LoanAdjustmentSupport.validateLoanId(id);
        User user = findUserOrThrow(userId);
        LoanAdjustment loan = loanAdjustmentRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResourceNotFoundException("Loan adjustment record not found with id: " + id));

        loanAdjustmentRepository.delete(loan);
        log.info("Deleted loan adjustment id={} for userId={}", id, userId);
    }

    @Override
    public LoanMetricsDto getLoanMetrics(Long userId) {
        User user = findUserOrThrow(userId);
        return LoanAdjustmentSupport.computeMetrics(
                loanAdjustmentRepository.findByUserOrderByAdjustmentDateDescIdDesc(user));
    }

    private User findUserOrThrow(Long userId) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID cannot be null");
        }
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + userId));
    }
}
