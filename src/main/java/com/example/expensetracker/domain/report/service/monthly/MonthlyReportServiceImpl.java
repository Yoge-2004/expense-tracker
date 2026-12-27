package com.example.expensetracker.domain.report.service.monthly;


import com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportGenerator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.task.TaskExecutor;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;

import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import com.example.expensetracker.domain.report.repository.MonthlyReportLogRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;

/**
 * Production implementation of {@link MonthlyReportService}.
 *
 * <p>Coordinates ledger loading, report calculation via {@link MonthlyReportInsightBuilder},
 * HTML rendering via {@link MonthlyHtmlReportGenerator}, email dispatch via
 * {@link MonthlyReportDeliveryService}, and scheduled catch-up execution.</p>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
@Transactional(readOnly = true)
@SuppressWarnings("java:S6809")
public class MonthlyReportServiceImpl implements MonthlyReportService {

    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final SavingsGoalRepository savingsGoalRepository;
    private final BudgetRepository budgetRepository;
    private final MonthlyReportLogRepository reportLogRepository;
    private final MonthlyHtmlReportGenerator monthlyHtmlReportGenerator;
    private final PlatformTransactionManager transactionManager;
    private final MonthlyReportInsightBuilder insightBuilder;
    private final MonthlyReportDeliveryService deliveryService;
    private final TaskExecutor taskExecutor;
    private final Clock clock;
    private final AtomicBoolean automatedJobRunning = new AtomicBoolean(false);

    @Value("${spring.mail.host:}")
    private String configuredMailHost;

    @Value("${app.mail.enabled:false}")
    private boolean mailEnabled;

    /** Most users processed at once; keep it below the database pool size so live requests still get connections. */
    @Value("${app.async.batch-concurrency:4}")
    private int batchConcurrency = 4;

    /** Primary Spring constructor using full constructor injection. */
    @Autowired
    public MonthlyReportServiceImpl(
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            SavingsGoalRepository savingsGoalRepository,
            BudgetRepository budgetRepository,
            MonthlyReportLogRepository reportLogRepository,
            MonthlyHtmlReportGenerator monthlyHtmlReportGenerator,
            PlatformTransactionManager transactionManager,
            MonthlyReportInsightBuilder insightBuilder,
            MonthlyReportDeliveryService deliveryService,
            @Autowired(required = false) TaskExecutor taskExecutor,
            @Autowired(required = false) Clock clock) {
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository");
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository");
        this.savingsGoalRepository = Objects.requireNonNull(savingsGoalRepository, "savingsGoalRepository");
        this.budgetRepository = Objects.requireNonNull(budgetRepository, "budgetRepository");
        this.reportLogRepository = Objects.requireNonNull(reportLogRepository, "reportLogRepository");
        this.monthlyHtmlReportGenerator = Objects.requireNonNull(monthlyHtmlReportGenerator, "monthlyHtmlReportGenerator");
        this.transactionManager = transactionManager;
        this.insightBuilder = Objects.requireNonNull(insightBuilder, "insightBuilder");
        this.deliveryService = Objects.requireNonNull(deliveryService, "deliveryService");
        this.taskExecutor = taskExecutor;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /** Compatibility constructor for direct unit-test instantiation. */
    public MonthlyReportServiceImpl(
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            SavingsGoalRepository savingsGoalRepository,
            BudgetRepository budgetRepository,
            MonthlyReportLogRepository reportLogRepository,
            ObjectProvider<JavaMailSender> mailSenderProvider,
            MonthlyHtmlReportGenerator monthlyHtmlReportGenerator,
            PlatformTransactionManager transactionManager) {
        this(
                userRepository,
                expenseRepository,
                incomeRepository,
                savingsGoalRepository,
                budgetRepository,
                reportLogRepository,
                monthlyHtmlReportGenerator,
                transactionManager,
                new MonthlyReportInsightBuilder(),
                new MonthlyReportDeliveryService(reportLogRepository, mailSenderProvider, Clock.systemUTC()),
                null,
                Clock.systemUTC());
    }

    @Override
    @Transactional(readOnly = true)
    public MonthlyReportDto generateMonthlyReport(Long userId, int year, int month) {
        MonthlyReportBatchDispatcher.validatePeriod(userId, year, month);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));
        return buildReportForUser(user, year, month);
    }

    private MonthlyReportDto buildReportForUser(User user, int year, int month) {
        LocalDate startDate = LocalDate.of(year, month, 1);
        LocalDate endDate = startDate.withDayOfMonth(startDate.lengthOfMonth());

        List<Expense> expenses = expenseRepository.findByUserAndExpenseDateBetween(user, startDate, endDate);
        YearMonth reportMonth = YearMonth.of(year, month);
        List<Income> rawIncomes = incomeRepository.findByUserAndIncomeDateBetween(user,
                startDate.minusMonths(IncomeRules.MAX_MONTH_SHIFT), endDate.plusMonths(IncomeRules.MAX_MONTH_SHIFT));
        List<Income> incomes = (rawIncomes != null ? rawIncomes : List.<Income>of()).stream()
                .filter(i -> i != null && reportMonth.equals(IncomeRules.effectiveMonth(i)))
                .toList();
        List<SavingsGoal> savingsGoals = savingsGoalRepository.findByUser(user);

        return insightBuilder.buildReport(
                user, year, month,
                expenses != null ? expenses : List.of(),
                incomes,
                savingsGoals != null ? savingsGoals : List.of(),
                budgetRepository.findByUser(user));
    }

    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public void sendMonthlyReportEmail(Long userId, int year, int month) {
        MonthlyReportBatchDispatcher.validatePeriod(userId, year, month);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));

        if (!deliveryService.isDeliveryAvailable(mailEnabled, configuredMailHost)) {
            log.warn("Email delivery disabled or unconfigured for userId={}", userId);
            deliveryService.recordOutcome(user, year, month, false, "Email delivery disabled or unconfigured");
            throw new EmailDeliveryException("Email delivery is disabled or unconfigured on this server.");
        }

        MonthlyReportDto report = buildReportForUser(user, year, month);
        String htmlContent = monthlyHtmlReportGenerator.buildMonthlyReportHtml(user.getName(), report, user.getId());
        deliveryService.sendAndLog(user, year, month, report.period(), htmlContent);
    }

    @Override
    @Transactional(readOnly = true)
    public String generateMonthlyReportHtml(Long userId, int year, int month) {
        MonthlyReportBatchDispatcher.validatePeriod(userId, year, month);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));
        MonthlyReportDto report = buildReportForUser(user, year, month);
        return monthlyHtmlReportGenerator.buildMonthlyReportHtml(user.getName(), report, user.getId());
    }

    /**
     * {@inheritDoc}
     *
     * <p>Deliberately runs outside one transaction; each user's email and log row execute in
     * their own transaction via {@link MonthlyReportBatchDispatcher}.</p>
     */
    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "0 0 6 1-3 * ?")
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    @Override
    public void sendAutomatedMonthlyReports() {
        if (!deliveryService.isDeliveryAvailable(mailEnabled, configuredMailHost)) {
            log.debug("Email service is disabled or unconfigured. Automated monthly reports skipped.");
            return;
        }
        if (!automatedJobRunning.compareAndSet(false, true)) {
            log.debug("Automated monthly report job is already running; skipping overlapping trigger.");
            return;
        }
        try {
            log.info("Checking database for unsent monthly financial reports...");
            LocalDate lastMonth = LocalDate.now(clock).minusMonths(1);
            int year = lastMonth.getYear();
            int month = lastMonth.getMonthValue();
            int concurrency = Math.max(1, batchConcurrency);
            Executor executor = taskExecutor != null ? taskExecutor : Runnable::run;

            int sentCount = MonthlyReportBatchDispatcher.dispatchPendingReports(
                    userRepository, reportLogRepository, transactionManager, executor,
                    concurrency, year, month, this::sendMonthlyReportEmail);
            log.info("Automated monthly report check complete. Dispatched {} pending reports for {}/{}.",
                    sentCount, month, year);
        } finally {
            automatedJobRunning.set(false);
        }
    }
}
