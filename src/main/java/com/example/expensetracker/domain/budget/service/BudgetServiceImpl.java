package com.example.expensetracker.domain.budget.service;

import com.example.expensetracker.common.config.NotificationProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.stream.Collectors;

import com.example.expensetracker.domain.budget.dto.BudgetDto;
import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.model.BudgetPeriod;
import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.dto.CategorySpendSummary;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.security.UserSecurity;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;



/**
 * Implementation of {@link BudgetService} containing budget calculation and lifecycle logic.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@Transactional(readOnly = true)
public class BudgetServiceImpl implements BudgetService {

    private final BudgetRepository budgetRepository;
    private final CategoryRepository categoryRepository;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final UserProfileService userService;
    private final UserSecurity userSecurity;
    private final Clock clock;

    @Autowired
    public BudgetServiceImpl(
            BudgetRepository budgetRepository,
            CategoryRepository categoryRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            UserProfileService userService,
            UserSecurity userSecurity,
            ObjectProvider<Clock> clockProvider,
            @Value("${app.notifications.zone:Asia/Kolkata}") String zone) {
        this(budgetRepository, categoryRepository, expenseRepository, incomeRepository,
                userService, userSecurity,
                NotificationProperties.inZone(
                        clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC(), zone));
    }

    public BudgetServiceImpl(
            BudgetRepository budgetRepository,
            CategoryRepository categoryRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            UserProfileService userService,
            UserSecurity userSecurity) {
        this(budgetRepository, categoryRepository, expenseRepository, incomeRepository,
                userService, userSecurity, Clock.systemUTC());
    }

    public BudgetServiceImpl(
            BudgetRepository budgetRepository,
            CategoryRepository categoryRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            UserProfileService userService,
            UserSecurity userSecurity,
            Clock clock) {
        this.budgetRepository = Objects.requireNonNull(budgetRepository, "budgetRepository");
        this.categoryRepository = Objects.requireNonNull(categoryRepository, "categoryRepository");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository");
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository");
        this.userService = Objects.requireNonNull(userService, "userService");
        this.userSecurity = Objects.requireNonNull(userSecurity, "userSecurity");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    @Transactional
    public void setBudget(Long userId, BudgetDto dto) {
        userSecurity.validateUserAccess(userId);
        if (dto == null) {
            throw new IllegalArgumentException("Budget details cannot be null");
        }
        log.info("Setting budget for userId={}, categoryId={}: limitAmount={}, period={}",
                userId, dto.categoryId(), dto.limitAmount(), LoggingUtils.sanitize(dto.period()));

        if (dto.limitAmount() == null || dto.limitAmount().compareTo(BigDecimal.ZERO) <= 0) {
            log.warn("Rejected budget for userId={}: limitAmount must be greater than zero", userId);
            throw new IllegalArgumentException("Budget limit must be a positive number");
        }
        if (dto.categoryId() == null) {
            throw new IllegalArgumentException("Category ID is required");
        }

        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        Category category = categoryRepository.findById(dto.categoryId())
                .orElseThrow(() -> new IllegalArgumentException("Category not found"));

        if (category.getUser() != null && !Objects.equals(category.getUser().getId(), user.getId())) {
            log.warn("IDOR attempt: user {} tried to set budget against foreign category {}", userId, dto.categoryId());
            throw new AccessDeniedException("Category does not belong to this user");
        }

        List<Budget> existingBudgets = budgetRepository.findAllByUserAndCategoryId(user, dto.categoryId());
        Budget budget = existingBudgets.isEmpty() ? new Budget() : existingBudgets.get(0);
        if (existingBudgets.size() > 1) {
            // Concurrent saves can leave several rows for the same category; keep the oldest and drop the rest.
            log.warn("Found {} duplicate budgets for userId={}, categoryId={}; keeping id={}",
                    existingBudgets.size(), userId, dto.categoryId(), budget.getId());
            budgetRepository.deleteAll(existingBudgets.subList(1, existingBudgets.size()));
        }
        budget.setUser(user);
        budget.setCategory(category);
        budget.setLimitAmount(dto.limitAmount());
        if (dto.startDate() != null && dto.endDate() != null && dto.endDate().isBefore(dto.startDate())) {
            throw new IllegalArgumentException("Budget end date cannot be before start date");
        }
        String normalizedPeriod = dto.period() != null && !dto.period().isBlank()
                ? dto.period().trim().toUpperCase(Locale.ROOT)
                : "MONTHLY";
        if ("CUSTOM".equals(normalizedPeriod)) {
            boolean hasDateRange = dto.startDate() != null && dto.endDate() != null;
            boolean hasPositiveInterval = dto.intervalDays() != null && dto.intervalDays() > 0;
            if (!hasDateRange && !hasPositiveInterval) {
                throw new IllegalArgumentException("Custom budget requires either a valid date range or a positive interval in days");
            }
        }
        budget.setPeriod(normalizedPeriod);
        budget.setIntervalDays("CUSTOM".equals(normalizedPeriod) ? dto.intervalDays() : null);
        budget.setStartDate(dto.startDate());
        budget.setEndDate(dto.endDate());

        budgetRepository.save(budget);
        log.info("Budget saved successfully for userId={}, categoryId={}", userId, dto.categoryId());
    }

    @Override
    @Transactional
    public void deleteBudgetById(Long budgetId) {
        if (budgetId == null) {
            throw new IllegalArgumentException("Budget ID cannot be null");
        }
        log.info("Deleting budget by budgetId={}", budgetId);
        Budget budget = budgetRepository.findById(budgetId)
                .orElseThrow(() -> new NoSuchElementException("Budget not found with id=" + budgetId));
        if (budget.getUser() == null) {
            throw new AccessDeniedException("Budget has no owning user");
        }
        userSecurity.validateUserAccess(budget.getUser().getId());
        budgetRepository.delete(budget);
        log.info("Budget id={} deleted successfully", budgetId);
    }

    @Override
    @Transactional
    public void deleteBudgetByIdForUser(Long budgetId, Long userId) {
        if (budgetId == null) {
            throw new IllegalArgumentException("Budget ID cannot be null");
        }
        if (userId == null) {
            throw new IllegalArgumentException("User must be specified");
        }
        log.info("Deleting budget by budgetId={} for userId={}", budgetId, userId);
        Budget budget = budgetRepository.findById(budgetId)
                .orElseThrow(() -> new NoSuchElementException("Budget not found with id=" + budgetId));
        if (budget.getUser() == null || !Objects.equals(budget.getUser().getId(), userId)) {
            log.warn("IDOR attempt: userId={} tried to delete budgetId={} owned by userId={}",
                    userId, budgetId, budget.getUser() != null ? budget.getUser().getId() : null);
            throw new AccessDeniedException("Budget does not belong to your account");
        }
        budgetRepository.delete(budget);
        log.info("Budget id={} deleted successfully for userId={}", budgetId, userId);
    }

    @Override
    @Transactional
    public void deleteBudgetByCategory(Long userId, Long categoryId) {
        userSecurity.validateUserAccess(userId);
        log.info("Deleting budget for userId={}, categoryId={}", userId, categoryId);
        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        budgetRepository.deleteByUserAndCategoryId(user, categoryId);
        log.info("Budget for userId={}, categoryId={} deleted successfully", userId, categoryId);
    }

    @Override
    public List<BudgetStatusDto> getBudgetStatus(Long userId) {
        userSecurity.validateUserAccess(userId);
        log.debug("Calculating budget status for userId={}", userId);
        User user = userService.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        List<Budget> rawBudgets = budgetRepository.findByUser(user);
        List<Budget> budgets = rawBudgets != null ? rawBudgets : List.of();
        LocalDate now = LocalDate.now(clock);

        record DateRange(LocalDate start, LocalDate end) {}
        Map<DateRange, Map<Long, BigDecimal>> spendByRange = new HashMap<>();
        Map<DateRange, List<Income>> reimbursementCache = new HashMap<>();

        List<BudgetStatusDto> statusList = budgets.stream().map(b -> {
            LocalDate[] window = BudgetPeriod.fromString(b.getPeriod()).calculateWindow(b, now);
            final LocalDate periodStart = window[0];
            final LocalDate periodEnd = window[1];

            Map<Long, BigDecimal> categoryTotals = spendByRange.computeIfAbsent(
                    new DateRange(periodStart, periodEnd),
                    r -> expenseRepository.sumAmountByCategoryForUserBetween(user, r.start(), r.end()).stream()
                            .collect(Collectors.toMap(
                                    CategorySpendSummary::categoryId,
                                    s -> s.totalAmount() != null ? s.totalAmount() : BigDecimal.ZERO,
                                    BigDecimal::add))
            );

            BigDecimal grossSpent = categoryTotals.getOrDefault(b.getCategory().getId(), BigDecimal.ZERO);

            DateRange reimbursementRange = new DateRange(
                    periodStart.minusMonths(IncomeRules.MAX_MONTH_SHIFT),
                    periodEnd.plusMonths(IncomeRules.MAX_MONTH_SHIFT)
            );
            List<Income> reimbursements = reimbursementCache.computeIfAbsent(
                    reimbursementRange,
                    r -> incomeRepository.findReimbursementsByUserAndIncomeDateBetween(user, r.start(), r.end())
            );

            BigDecimal reimbursed = reimbursements.stream()
                    .filter(i -> b.getCategory().getId().equals(i.getReimbursedCategoryId()))
                    .filter(i -> {
                        LocalDate counted = IncomeRules.effectiveDate(i);
                        return counted != null && !counted.isBefore(periodStart) && !counted.isAfter(periodEnd);
                    })
                    .map(Income::getAmount)
                    .filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);

            BigDecimal spent = grossSpent.subtract(reimbursed).max(BigDecimal.ZERO);
            BigDecimal limit = b.getLimitAmount() != null ? b.getLimitAmount() : BigDecimal.ZERO;
            double pct = limit.compareTo(BigDecimal.ZERO) > 0
                    ? spent.multiply(BigDecimal.valueOf(100))
                            .divide(limit, 4, RoundingMode.HALF_UP)
                            .doubleValue()
                    : 0.0;

            return new BudgetStatusDto(
                    b.getId(),
                    b.getCategory().getId(),
                    b.getCategory().getName(),
                    b.getLimitAmount(),
                    spent,
                    pct,
                    b.getPeriod() != null ? b.getPeriod() : "MONTHLY",
                    b.getIntervalDays(),
                    periodStart,
                    periodEnd
            );
        }).toList();

        log.info("Generated budget status for {} budgets for userId={}", statusList.size(), userId);
        return statusList;
    }
}
