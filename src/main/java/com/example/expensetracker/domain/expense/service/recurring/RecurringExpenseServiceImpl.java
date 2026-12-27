package com.example.expensetracker.domain.expense.service.recurring;

import com.example.expensetracker.common.RecurrenceFrequency;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Concrete implementation of {@link RecurringExpenseService}.
 *
 * <p>Delegates patch validation and subscription view mapping to {@link RecurringSubscriptionUpdater}.</p>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class RecurringExpenseServiceImpl implements RecurringExpenseService {

    private final RecurringExpenseRepository recurringRepository;
    private final CategoryRepository categoryRepository;
    private final ExpenseService expenseService;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;

    public RecurringExpenseServiceImpl(
            RecurringExpenseRepository recurringRepository,
            CategoryRepository categoryRepository,
            ExpenseService expenseService,
            UserProfileService userService,
            UserSecurity userSecurity) {
        this.recurringRepository = Objects.requireNonNull(recurringRepository, "recurringRepository must not be null");
        this.categoryRepository = Objects.requireNonNull(categoryRepository, "categoryRepository must not be null");
        this.expenseService = Objects.requireNonNull(expenseService, "expenseService must not be null");
        this.userService = Objects.requireNonNull(userService, "userService must not be null");
        this.userSecurity = Objects.requireNonNull(userSecurity, "userSecurity must not be null");
    }

    @Override
    @Transactional
    public void createRecurringExpense(Long userId, ExpenseDto dto) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID cannot be null");
        }
        userSecurity.validateUserAccess(userId);
        if (dto == null) {
            throw new IllegalArgumentException("Recurring expense payload cannot be null");
        }
        log.info("Received request to setup recurring expense for userId={}: amount={}, frequency={}, intervalDays={}, categoryId={}",
                userId, dto.amount(), LoggingUtils.sanitize(dto.frequency()), dto.intervalDays(), dto.categoryId());

        if (dto.amount() == null || dto.amount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Recurring expense amount must be greater than zero");
        }
        if (dto.description() == null || dto.description().isBlank()) {
            throw new IllegalArgumentException("Recurring expense description cannot be blank");
        }
        if (dto.expenseDate() == null) {
            throw new IllegalArgumentException("Recurring expense start date is required");
        }
        if (dto.categoryId() == null) {
            throw new IllegalArgumentException("Category ID is required");
        }

        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        Category category = categoryRepository.findById(dto.categoryId())
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));
        if (category.getUser() != null && !Objects.equals(category.getUser().getId(), user.getId())) {
            log.warn("IDOR attempt: user {} tried to create recurring expense against foreign category {}",
                    userId, dto.categoryId());
            throw new AccessDeniedException("Category does not belong to this user");
        }

        String trimmedDescription = dto.description().trim();
        RecurringExpense rec = new RecurringExpense();
        rec.setAmount(dto.amount());
        rec.setDescription(trimmedDescription);
        String frequency = RecurringSubscriptionUpdater.normalizeFrequency(dto.frequency());
        Integer intervalDays = "CUSTOM".equals(frequency) ? dto.intervalDays() : null;
        if ("CUSTOM".equals(frequency) && (intervalDays == null || intervalDays < 1)) {
            log.warn("Invalid intervalDays={} for custom recurring expense userId={}", intervalDays, userId);
            throw new IllegalArgumentException("Custom frequency requires a positive interval in days");
        }

        rec.setFrequency(frequency);
        rec.setIntervalDays(intervalDays);
        rec.setRecurrenceAnchor(dto.expenseDate());
        rec.setNextDueDate(nextOccurrence(dto.expenseDate(), frequency, intervalDays));
        rec.setCategory(category);
        rec.setUser(user);
        recurringRepository.save(rec);

        Expense firstExp = new Expense();
        firstExp.setAmount(dto.amount());
        firstExp.setDescription(trimmedDescription);
        firstExp.setExpenseDate(dto.expenseDate());
        firstExp.setCategory(category);
        firstExp.setRecurring(true);
        expenseService.createExpense(firstExp, user);

        log.info("Recurring expense setup successfully with id={} for userId={}", rec.getId(), userId);
    }

    @Override
    public List<Map<String, Object>> getUserSubscriptions(Long userId) {
        if (userId == null) {
            throw new IllegalArgumentException("User ID cannot be null");
        }
        userSecurity.validateUserAccess(userId);
        log.debug("Fetching recurring subscriptions for userId={}", userId);
        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        List<RecurringExpense> rawSubs = recurringRepository.findByUser(user);
        List<RecurringExpense> subs = rawSubs == null ? List.of() : rawSubs;
        List<Map<String, Object>> response = subs.stream()
                .filter(Objects::nonNull)
                .map(RecurringSubscriptionUpdater::toSubscriptionView)
                .toList();

        log.info("Retrieved {} recurring subscriptions for userId={}", response.size(), userId);
        return response;
    }

    @Override
    @Transactional
    public void updateSubscription(Long recId, Map<String, Object> updates) {
        if (recId == null) {
            throw new IllegalArgumentException("Subscription ID cannot be null");
        }
        if (updates == null) {
            throw new IllegalArgumentException("Subscription updates cannot be null");
        }
        log.info("Received request to update subscription id={}: fields={}", recId, updates.keySet());
        RecurringExpense rec = recurringRepository.findById(recId)
                .orElseThrow(() -> new IllegalArgumentException("Subscription not found"));
        Long ownerId = rec.getUser() != null ? rec.getUser().getId() : null;
        userSecurity.validateUserAccess(ownerId);

        RecurringSubscriptionUpdater.applyUpdates(rec, ownerId, updates, categoryRepository);
        recurringRepository.save(rec);
        log.info("Subscription id={} updated successfully", recId);
    }

    @Override
    @Transactional
    public void deleteSubscription(Long recId) {
        if (recId == null) {
            throw new IllegalArgumentException("Subscription ID cannot be null");
        }
        log.info("Received request to cancel recurring subscription id={}", recId);
        RecurringExpense rec = recurringRepository.findById(recId)
                .orElseThrow(() -> new IllegalArgumentException("Subscription not found"));
        Long ownerId = rec.getUser() != null ? rec.getUser().getId() : null;
        userSecurity.validateUserAccess(ownerId);
        recurringRepository.delete(rec);
        log.info("Subscription id={} cancelled successfully", recId);
    }

    private LocalDate nextOccurrence(LocalDate date, String frequency, Integer intervalDays) {
        return RecurrenceFrequency.fromString(frequency).nextOccurrence(date, intervalDays);
    }
}
