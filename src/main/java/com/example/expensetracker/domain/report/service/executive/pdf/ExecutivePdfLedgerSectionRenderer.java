package com.example.expensetracker.domain.report.service.executive.pdf;

import static com.example.expensetracker.domain.report.service.executive.pdf.ExecutivePdfLayoutSupport.*;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import org.openpdf.text.Document;
import org.openpdf.text.DocumentException;
import org.openpdf.text.Element;
import org.openpdf.text.pdf.PdfPTable;

/**
 * Package-private OpenPDF ledger table renderers (incomes, expenses, savings goals,
 * subscriptions, and budgets) extracted from {@link ExecutivePdfReportGenerator}.
 */
final class ExecutivePdfLedgerSectionRenderer {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private ExecutivePdfLedgerSectionRenderer() {}

    static void addIncomePdf(Document doc, List<Income> incomes, String s) throws DocumentException {
        addSectionTitle(doc, "INCOME LEDGER \u00B7 " + incomes.size() + " REVENUE STREAMS");
        PdfPTable t = createLedgerTable(new float[]{16, 26, 38, 20});
        head(t, "Date", Element.ALIGN_CENTER);
        head(t, "Source", Element.ALIGN_LEFT);
        head(t, "Description", Element.ALIGN_LEFT);
        head(t, "Amount (" + s + ")", Element.ALIGN_RIGHT);

        BigDecimal totalIncome = BigDecimal.ZERO;
        for (int i = 0; i < incomes.size(); i++) {
            Income x = incomes.get(i);
            boolean z = (i % 2 == 1);
            BigDecimal amt = nz(x.getAmount());
            totalIncome = totalIncome.add(amt);

            cell(t, safeDate(x.getIncomeDate()), FONT_DATE, z, Element.ALIGN_CENTER);
            cell(t, safe(x.getSource()), FONT_CELL_BOLD, z, Element.ALIGN_LEFT);
            cell(t, safe(x.getDescription()), FONT_MUTED, z, Element.ALIGN_LEFT);
            cell(t, s + " " + fmt(amt), FONT_AMOUNT_INCOME, z, Element.ALIGN_RIGHT);
        }

        if (incomes.isEmpty()) {
            addEmptyLedgerRow(t, 4, "No income streams recorded in this audit period.");
        } else {
            addLedgerTotalRow(t, 3, "TOTAL VERIFIED INFLOW (" + s + "):", s + " " + fmt(totalIncome), FONT_TOTAL_INCOME);
        }
        doc.add(t);
    }

    static void addExpensePdf(Document doc, List<Expense> expenses, String s) throws DocumentException {
        addSectionTitle(doc, "EXPENSE LEDGER \u00B7 " + expenses.size() + " DISBURSEMENTS");
        PdfPTable t = createLedgerTable(new float[]{16, 22, 42, 20});
        head(t, "Date", Element.ALIGN_CENTER);
        head(t, "Category", Element.ALIGN_LEFT);
        head(t, "Description", Element.ALIGN_LEFT);
        head(t, "Amount (" + s + ")", Element.ALIGN_RIGHT);

        BigDecimal totalSpend = BigDecimal.ZERO;
        for (int i = 0; i < expenses.size(); i++) {
            Expense x = expenses.get(i);
            boolean z = (i % 2 == 1);
            BigDecimal amt = nz(x.getAmount());
            totalSpend = totalSpend.add(amt);

            cell(t, safeDate(x.getExpenseDate()), FONT_DATE, z, Element.ALIGN_CENTER);
            cell(t, categoryName(x.getCategory()), FONT_CELL_BOLD, z, Element.ALIGN_LEFT);
            cell(t, safe(x.getDescription()), FONT_MUTED, z, Element.ALIGN_LEFT);
            cell(t, s + " " + fmt(amt), FONT_AMOUNT_EXPENSE, z, Element.ALIGN_RIGHT);
        }

        if (expenses.isEmpty()) {
            addEmptyLedgerRow(t, 4, "No expense disbursements recorded in this audit period.");
        } else {
            addLedgerTotalRow(t, 3, "TOTAL VERIFIED OUTFLOW (" + s + "):", s + " " + fmt(totalSpend), FONT_TOTAL_EXPENSE);
        }
        doc.add(t);
    }

    static void addSavingsPdf(Document doc, List<SavingsGoal> goals, String s) throws DocumentException {
        if (goals.isEmpty()) {
            return;
        }
        addSectionTitle(doc, "SAVINGS GOALS & MILESTONES \u00B7 " + goals.size() + " TARGETS");
        PdfPTable t = createLedgerTable(new float[]{28, 18, 18, 18, 18});
        head(t, "Goal", Element.ALIGN_LEFT);
        head(t, "Target (" + s + ")", Element.ALIGN_RIGHT);
        head(t, "Saved (" + s + ")", Element.ALIGN_RIGHT);
        head(t, "Progress", Element.ALIGN_CENTER);
        head(t, "Status", Element.ALIGN_CENTER);

        for (int i = 0; i < goals.size(); i++) {
            SavingsGoal x = goals.get(i);
            BigDecimal target = nz(x.getTargetAmount());
            BigDecimal saved = nz(x.getCurrentAmount());
            BigDecimal pct = target.signum() > 0
                    ? saved.multiply(HUNDRED).divide(target, 1, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO.setScale(1, RoundingMode.HALF_UP);
            boolean z = (i % 2 == 1);

            cell(t, safe(x.getName()), FONT_CELL_BOLD, z, Element.ALIGN_LEFT);
            cell(t, s + " " + fmt(target), FONT_MUTED, z, Element.ALIGN_RIGHT);
            cell(t, s + " " + fmt(saved), FONT_AMOUNT_SAVINGS, z, Element.ALIGN_RIGHT);
            cell(t, pct.toPlainString() + "%", FONT_AMOUNT_SAVINGS, z, Element.ALIGN_CENTER);
            cell(t, safe(x.getStatus()), FONT_MUTED, z, Element.ALIGN_CENTER);
        }
        doc.add(t);
    }

    static void addSubscriptionPdf(Document doc, List<RecurringExpense> subscriptions, String s) throws DocumentException {
        if (subscriptions.isEmpty()) {
            return;
        }
        addSectionTitle(doc, "RECURRING SUBSCRIPTIONS \u00B7 " + subscriptions.size() + " COMMITMENTS");
        PdfPTable t = createLedgerTable(new float[]{32, 20, 16, 16, 16});
        head(t, "Subscription", Element.ALIGN_LEFT);
        head(t, "Amount (" + s + ")", Element.ALIGN_RIGHT);
        head(t, "Frequency", Element.ALIGN_CENTER);
        head(t, "Next Due", Element.ALIGN_CENTER);
        head(t, "Category", Element.ALIGN_LEFT);

        for (int i = 0; i < subscriptions.size(); i++) {
            RecurringExpense x = subscriptions.get(i);
            boolean z = (i % 2 == 1);
            cell(t, safe(x.getDescription()), FONT_CELL_BOLD, z, Element.ALIGN_LEFT);
            cell(t, s + " " + fmt(nz(x.getAmount())), FONT_AMOUNT_SUB, z, Element.ALIGN_RIGHT);
            cell(t, safe(x.getFrequency()), FONT_MUTED, z, Element.ALIGN_CENTER);
            cell(t, safeDate(x.getNextDueDate()), FONT_MUTED, z, Element.ALIGN_CENTER);
            cell(t, categoryName(x.getCategory()), FONT_MUTED, z, Element.ALIGN_LEFT);
        }
        doc.add(t);
    }

    static void addBudgetPdf(Document doc, List<Budget> budgets, String s) throws DocumentException {
        if (budgets.isEmpty()) {
            return;
        }
        addSectionTitle(doc, "CATEGORY BUDGET ALLOCATIONS \u00B7 " + budgets.size() + " ENVELOPES");
        PdfPTable t = createLedgerTable(new float[]{28, 22, 20, 30});
        head(t, "Category", Element.ALIGN_LEFT);
        head(t, "Limit (" + s + ")", Element.ALIGN_RIGHT);
        head(t, "Period", Element.ALIGN_CENTER);
        head(t, "Date Window", Element.ALIGN_CENTER);

        for (int i = 0; i < budgets.size(); i++) {
            Budget x = budgets.get(i);
            boolean z = (i % 2 == 1);
            cell(t, categoryName(x.getCategory()), FONT_CELL_BOLD, z, Element.ALIGN_LEFT);
            cell(t, s + " " + fmt(nz(x.getLimitAmount())), FONT_AMOUNT_BUDGET, z, Element.ALIGN_RIGHT);
            cell(t, safe(x.getPeriod()), FONT_MUTED, z, Element.ALIGN_CENTER);
            cell(t, safeDate(x.getStartDate()) + " to " + safeDate(x.getEndDate()), FONT_MUTED, z, Element.ALIGN_CENTER);
        }
        doc.add(t);
    }
}
