package com.example.expensetracker.infrastructure.config.bootstrap;

import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seeds comprehensive realistic financial data for the opt-in demo user upon startup.
 *
 * <p>Active only in non-test profiles when both {@code APP_DEMO_SEED_ENABLED=true} and
 * {@code APP_DEMO_PASSWORD} are explicitly configured. Delegates fixture creation to
 * {@link DemoLedgerFixtures}.</p>
 *
 * @author Yogeshwaran
 * @version 1.0
 */
@Slf4j
@Component
@Profile("!test")
@RequiredArgsConstructor
public class DataInitializer {

    private final UserRepository userRepository;
    private final CategoryRepository categoryRepository;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final SavingsGoalRepository savingsGoalRepository;
    private final BudgetRepository budgetRepository;
    private final RecurringExpenseRepository recurringExpenseRepository;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.demo.seed-enabled:false}")
    private boolean seedEnabled;

    @Value("${app.demo.password:}")
    private String demoPassword;

    /** Executes {@code seedDemoData} (seed demo data). */
    @EventListener(ApplicationReadyEvent.class)
    @Order(10)
    @Transactional
    public void seedDemoData() {
        if (!seedEnabled) {
            log.info("Demo data seeding is disabled. Set APP_DEMO_SEED_ENABLED=true and "
                    + "APP_DEMO_PASSWORD to seed a demo account.");
            return;
        }
        if (demoPassword == null || demoPassword.isBlank()) {
            log.warn("Demo data seeding skipped: APP_DEMO_PASSWORD is not configured. "
                    + "Refusing to seed a demo account without an explicit password.");
            return;
        }
        String demoEmail = "demo@expensetracker.com";
        Optional<User> existing = userRepository.findByEmail(demoEmail);

        if (existing.isPresent()) {
            log.info("Demo user {} already exists. Skipping demo data seeding.", demoEmail);
            return;
        }

        log.info("Seeding comprehensive financial demo data for {}...", demoEmail);

        User demoUser = new User();
        demoUser.setName("Alex Executive");
        demoUser.setUsername("demo_executive");
        demoUser.setEmail(demoEmail);
        demoUser.setPassword(passwordEncoder.encode(demoPassword));
        demoUser.setCurrency("USD");
        demoUser.setEnabled(true);
        demoUser.setAccountLocked(false);
        userRepository.save(demoUser);

        Category foodCat = categoryRepository.findByNameIgnoreCase("Food").orElse(null);
        Category transportCat = categoryRepository.findByNameIgnoreCase("Transport").orElse(null);
        Category utilitiesCat = categoryRepository.findByNameIgnoreCase("Utilities").orElse(null);
        Category entertainmentCat = categoryRepository.findByNameIgnoreCase("Entertainment").orElse(null);
        Category healthCat = categoryRepository.findByNameIgnoreCase("Health").orElse(null);

        LocalDate now = LocalDate.now(ZoneOffset.UTC);
        LocalDate startOfMonth = now.withDayOfMonth(1);
        LocalDate prevMonth = now.minusMonths(1);

        DemoLedgerFixtures.seedIncomes(incomeRepository, demoUser, startOfMonth, prevMonth);
        DemoLedgerFixtures.seedExpenses(expenseRepository, demoUser, foodCat, transportCat,
                utilitiesCat, entertainmentCat, healthCat, startOfMonth, prevMonth);
        DemoLedgerFixtures.seedBudgetsGoalsAndSubscriptions(budgetRepository, savingsGoalRepository,
                recurringExpenseRepository, demoUser, foodCat, transportCat, utilitiesCat,
                entertainmentCat, healthCat, now);

        log.info("Comprehensive financial demo data seeded successfully for {}", demoEmail);
    }
}
