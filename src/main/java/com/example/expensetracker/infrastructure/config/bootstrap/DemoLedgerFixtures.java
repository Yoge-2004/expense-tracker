package com.example.expensetracker.infrastructure.config.bootstrap;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.budget.repository.BudgetRepository;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.expense.repository.RecurringExpenseRepository;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.goal.repository.SavingsGoalRepository;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * Fixture writer for {@link DataInitializer} that seeds representative incomes, expenses,
 * budgets, savings goals, and recurring subscriptions for the opt-in demo account (SRP).
 */
final class DemoLedgerFixtures {

    private DemoLedgerFixtures() {
    }

    static void seedIncomes(IncomeRepository repo, User user, LocalDate startOfMonth, LocalDate prevMonth) {
        saveIncome(repo, user, "Tech Lead Primary Salary", new BigDecimal("8500.00"),
                startOfMonth, true, "Monthly salary after tax");
        saveIncome(repo, user, "Full-Stack SaaS Consulting", new BigDecimal("2400.00"),
                startOfMonth.plusDays(10), false, "Contract client retainer");
        saveIncome(repo, user, "High-Yield Index Dividends", new BigDecimal("650.00"),
                startOfMonth.plusDays(15), true, "Vanguard S&P 500 quarterly payout");
        saveIncome(repo, user, "Q3 Performance Bonus", new BigDecimal("3500.00"),
                startOfMonth.plusDays(20), false, "Executive annual bonus");

        saveIncome(repo, user, "Tech Lead Primary Salary", new BigDecimal("8500.00"),
                prevMonth.withDayOfMonth(1), true, "Monthly salary");
        saveIncome(repo, user, "Freelance API Architecture", new BigDecimal("1800.00"),
                prevMonth.withDayOfMonth(14), false, "Consulting fee");
        saveIncome(repo, user, "Index Fund Yield", new BigDecimal("650.00"),
                prevMonth.withDayOfMonth(15), true, "Dividend yield");
    }

    static void seedExpenses(
            ExpenseRepository repo,
            User user,
            Category foodCat,
            Category transportCat,
            Category utilitiesCat,
            Category entertainmentCat,
            Category healthCat,
            LocalDate startOfMonth,
            LocalDate prevMonth) {
        saveExpense(repo, user, foodCat, new BigDecimal("480.50"),
                startOfMonth.plusDays(2), "Whole Foods Organic Groceries", false);
        saveExpense(repo, user, foodCat, new BigDecimal("165.00"),
                startOfMonth.plusDays(8), "Executive Dinner & Networking", false);
        saveExpense(repo, user, foodCat, new BigDecimal("85.20"),
                startOfMonth.plusDays(16), "Artisan Coffee & Bistro Lunches", false);

        saveExpense(repo, user, utilitiesCat, new BigDecimal("2100.00"),
                startOfMonth.plusDays(1), "Luxury Downtown Apartment Rent", true);
        saveExpense(repo, user, utilitiesCat, new BigDecimal("145.00"),
                startOfMonth.plusDays(5), "Clean Energy Grid Electricity", false);
        saveExpense(repo, user, utilitiesCat, new BigDecimal("89.99"),
                startOfMonth.plusDays(6), "Gigabit Fiber Internet", true);

        saveExpense(repo, user, transportCat, new BigDecimal("120.00"),
                startOfMonth.plusDays(4), "Tesla Supercharger & Toll Pass", false);
        saveExpense(repo, user, transportCat, new BigDecimal("45.00"),
                startOfMonth.plusDays(12), "Airport Ride & City Transit", false);

        saveExpense(repo, user, entertainmentCat, new BigDecimal("220.00"),
                startOfMonth.plusDays(7), "Symphony Hall Concert Tickets", false);
        saveExpense(repo, user, entertainmentCat, new BigDecimal("42.98"),
                startOfMonth.plusDays(14), "Streaming Services (Netflix & Spotify)", true);

        saveExpense(repo, user, healthCat, new BigDecimal("180.00"),
                startOfMonth.plusDays(3), "Equinox Athletic Club Membership", true);
        saveExpense(repo, user, healthCat, new BigDecimal("95.00"),
                startOfMonth.plusDays(18), "Sports Therapy & Wellness", false);

        saveExpense(repo, user, utilitiesCat, new BigDecimal("2100.00"),
                prevMonth.withDayOfMonth(1), "Apartment Rent", true);
        saveExpense(repo, user, foodCat, new BigDecimal("650.00"),
                prevMonth.withDayOfMonth(10), "Groceries & Dining", false);
        saveExpense(repo, user, transportCat, new BigDecimal("150.00"),
                prevMonth.withDayOfMonth(15), "Fuel & Transit", false);
    }

    static void seedBudgetsGoalsAndSubscriptions(
            BudgetRepository budgetRepo,
            SavingsGoalRepository goalRepo,
            RecurringExpenseRepository recurringRepo,
            User user,
            Category foodCat,
            Category transportCat,
            Category utilitiesCat,
            Category entertainmentCat,
            Category healthCat,
            LocalDate now) {
        if (foodCat != null) saveBudget(budgetRepo, user, foodCat, new BigDecimal("900.00"));
        if (utilitiesCat != null) saveBudget(budgetRepo, user, utilitiesCat, new BigDecimal("2500.00"));
        if (transportCat != null) saveBudget(budgetRepo, user, transportCat, new BigDecimal("350.00"));
        if (entertainmentCat != null) saveBudget(budgetRepo, user, entertainmentCat, new BigDecimal("450.00"));
        if (healthCat != null) saveBudget(budgetRepo, user, healthCat, new BigDecimal("400.00"));

        saveGoal(goalRepo, user, "Emergency Reserve Fund",
                new BigDecimal("25000.00"), new BigDecimal("18500.00"), now.plusMonths(6));
        saveGoal(goalRepo, user, "Tesla Model Y Downpayment",
                new BigDecimal("15000.00"), new BigDecimal("12200.00"), now.plusMonths(4));
        saveGoal(goalRepo, user, "Kyoto & Tokyo Vacation",
                new BigDecimal("7500.00"), new BigDecimal("5400.00"), now.plusMonths(8));
        saveGoal(goalRepo, user, "Passive Index Growth Fund",
                new BigDecimal("50000.00"), new BigDecimal("34500.00"), now.plusYears(2));

        saveRecurring(recurringRepo, user, "Gigabit Fiber Internet", new BigDecimal("89.99"), utilitiesCat);
        saveRecurring(recurringRepo, user, "Equinox Gym Membership", new BigDecimal("180.00"), healthCat);
        saveRecurring(recurringRepo, user, "Netflix 4K Premium", new BigDecimal("22.99"), entertainmentCat);
        saveRecurring(recurringRepo, user, "Spotify Family Plan", new BigDecimal("16.99"), entertainmentCat);
    }

    private static void saveIncome(IncomeRepository repo, User user, String source, BigDecimal amount,
                                   LocalDate date, boolean recurring, String desc) {
        Income inc = new Income();
        inc.setUser(user);
        inc.setSource(source);
        inc.setAmount(amount);
        inc.setIncomeDate(date);
        inc.setIsRecurring(recurring);
        inc.setDescription(desc);
        repo.save(inc);
    }

    private static void saveExpense(ExpenseRepository repo, User user, Category cat, BigDecimal amount,
                                    LocalDate date, String desc, boolean recurring) {
        Expense exp = new Expense();
        exp.setUser(user);
        exp.setCategory(cat);
        exp.setAmount(amount);
        exp.setExpenseDate(date);
        exp.setDescription(desc);
        exp.setRecurring(recurring);
        repo.save(exp);
    }

    private static void saveBudget(BudgetRepository repo, User user, Category cat, BigDecimal limit) {
        Budget b = new Budget();
        b.setUser(user);
        b.setCategory(cat);
        b.setLimitAmount(limit);
        repo.save(b);
    }

    private static void saveGoal(SavingsGoalRepository repo, User user, String name, BigDecimal target,
                                 BigDecimal current, LocalDate targetDate) {
        SavingsGoal goal = new SavingsGoal();
        goal.setUser(user);
        goal.setName(name);
        goal.setTargetAmount(target);
        goal.setCurrentAmount(current);
        goal.setTargetDate(targetDate);
        repo.save(goal);
    }

    private static void saveRecurring(RecurringExpenseRepository repo, User user,
                                      String desc, BigDecimal amount, Category cat) {
        RecurringExpense rec = new RecurringExpense();
        rec.setUser(user);
        rec.setDescription(desc);
        rec.setAmount(amount);
        rec.setFrequency("MONTHLY");
        rec.setNextDueDate(LocalDate.now(ZoneOffset.UTC).plusDays(15));
        rec.setCategory(cat);
        repo.save(rec);
    }
}
