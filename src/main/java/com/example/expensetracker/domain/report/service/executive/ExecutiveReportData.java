package com.example.expensetracker.domain.report.service.executive;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.stream.Collectors;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;



/**
 * Domain projection aggregating complete ledger history for reporting and export.
 * Exposes both immutable public fields and accessor methods for generator compatibility.
 */
public class ExecutiveReportData {

    public final List<Expense> expenses;
    public final List<Income> incomes;
    public final List<SavingsGoal> savingsGoals;
    public final List<RecurringExpense> subscriptions;
    public final List<Budget> budgets;
    public final List<LoanAdjustment> loans;

    public ExecutiveReportData(
            List<Expense> expenses,
            List<Income> incomes,
            List<SavingsGoal> savingsGoals,
            List<RecurringExpense> subscriptions,
            List<Budget> budgets) {
        this(expenses, incomes, savingsGoals, subscriptions, budgets, Collections.emptyList());
    }

    public ExecutiveReportData(
            List<Expense> expenses,
            List<Income> incomes,
            List<SavingsGoal> savingsGoals,
            List<RecurringExpense> subscriptions,
            List<Budget> budgets,
            List<LoanAdjustment> loans) {
        this.expenses = expenses != null ? expenses : Collections.emptyList();
        this.incomes = incomes != null ? incomes : Collections.emptyList();
        this.savingsGoals = savingsGoals != null ? savingsGoals : Collections.emptyList();
        this.subscriptions = subscriptions != null ? subscriptions : Collections.emptyList();
        this.budgets = budgets != null ? budgets : Collections.emptyList();
        this.loans = loans != null ? loans : Collections.emptyList();
    }

    /** Executes {@code expenses} (expenses). */
    public List<Expense> expenses() { return expenses; }
    /** Executes {@code incomes} (incomes). */
    public List<Income> incomes() { return incomes; }
    /** Executes {@code savingsGoals} (savings goals). */
    public List<SavingsGoal> savingsGoals() { return savingsGoals; }
    /** Executes {@code subscriptions} (subscriptions). */
    public List<RecurringExpense> subscriptions() { return subscriptions; }
    /** Executes {@code budgets} (budgets). */
    public List<Budget> budgets() { return budgets; }
    /** Executes {@code loans} (loans). */
    public List<LoanAdjustment> loans() { return loans; }

    /** Executes {@code nz} (nz). */
    public static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    /** Executes {@code total} (total). */
    public static BigDecimal total(List<Expense> values) {
        return values.stream().map(x -> nz(x.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Executes {@code fmt} (fmt). */
    public static String fmt(BigDecimal value) {
        if (value == null) return "0.00";
        return String.format(Locale.US, "%,.2f", value);
    }

    /** Executes {@code categoryName} (category name). */
    public static String categoryName(Category cat) {
        if (cat == null) {
            return "Uncategorized";
        }
        try {
            String name = cat.getName();
            return (name != null && !name.isBlank()) ? name : "Uncategorized";
        } catch (Exception _) {
            return "Uncategorized";
        }
    }

    /**
     * Money handed back (reimbursements and refunds): not income, it reduces what was spent.
     */
    public BigDecimal reimbursed() {
        return incomes.stream()
                .filter(IncomeRules::offsetsExpenses)
                .map(x -> nz(x.getAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /**
     * Spending net of money that came back; never below zero.
     */
    public BigDecimal spend() {
        return total(expenses).subtract(reimbursed()).max(BigDecimal.ZERO);
    }

    /**
     * Real income only: reimbursements and non-accountable custody deposits are excluded.
     */
    public BigDecimal income() {
        return incomes.stream()
                .filter(IncomeRules::countsTowardIncome)
                .map(x -> nz(x.getAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** Executes {@code insights} (insights). */
    public List<String> insights(BigDecimal spend, BigDecimal income, String symbol) {
        String top = expenses.stream()
                .collect(Collectors.groupingBy(
                        x -> categoryName(x.getCategory()),
                        Collectors.mapping(x -> nz(x.getAmount()),
                                Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))))
                .entrySet().stream()
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElse("No expense data");
        BigDecimal avg = expenses.isEmpty()
                ? BigDecimal.ZERO
                : spend.divide(BigDecimal.valueOf(expenses.size()), 2, RoundingMode.HALF_UP);

        BigDecimal salaryInflow = incomes.stream()
                .filter(i -> IncomeRules.effectiveKind(i) == IncomeKind.SALARY)
                .map(i -> nz(i.getAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        String salaryInsight = salaryInflow.compareTo(BigDecimal.ZERO) > 0
                ? "Salary coverage: " + (spend.compareTo(BigDecimal.ZERO) > 0
                    ? Math.round(salaryInflow.divide(spend, 4, RoundingMode.HALF_UP).doubleValue() * 100) + "% of total spend."
                    : "100% (Surplus)")
                : "No primary salary income recorded.";

        BigDecimal totalSavings = savingsGoals.stream()
                .map(g -> nz(g.getCurrentAmount()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        String runwayInsight = (spend.compareTo(BigDecimal.ZERO) > 0 && totalSavings.compareTo(BigDecimal.ZERO) > 0)
                ? "Emergency runway: " + String.format(Locale.US, "%.1f", totalSavings.divide(spend, 2, RoundingMode.HALF_UP).doubleValue()) + " months at current outflow rate."
                : "Emergency reserve: " + symbol + " " + fmt(totalSavings) + " saved.";

        List<String> list = new ArrayList<>();
        list.add("Largest expense category: " + top + ".");
        list.add("Average expense per transaction: " + symbol + " " + fmt(avg) + ".");
        list.add(income.compareTo(spend) >= 0
                ? "Cash flow is positive for the selected period (+ " + symbol + " " + fmt(income.subtract(spend)) + ")."
                : "Spending exceeded recorded income by " + symbol + " " + fmt(spend.subtract(income)) + ".");
        list.add(salaryInsight);
        list.add(runwayInsight);
        if (!savingsGoals.isEmpty()) {
            list.add(savingsGoals.size() + " savings milestone target(s) actively configured.");
        }
        if (!subscriptions.isEmpty()) {
            list.add(subscriptions.size() + " active recurring subscription commitment(s) monitored.");
        }
        return list;
    }
}
