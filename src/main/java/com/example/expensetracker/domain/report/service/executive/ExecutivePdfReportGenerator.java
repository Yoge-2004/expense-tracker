package com.example.expensetracker.domain.report.service.executive;

import static com.example.expensetracker.domain.report.service.executive.ExecutivePdfLayoutSupport.*;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.openpdf.text.Document;
import org.openpdf.text.DocumentException;
import org.openpdf.text.Element;
import org.openpdf.text.PageSize;
import org.openpdf.text.Paragraph;
import org.openpdf.text.Rectangle;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Dedicated generator for OpenPDF executive financial statements with typography and audit ledgers.
 */
@Slf4j
@Component
public class ExecutivePdfReportGenerator implements ReportExportStrategy {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final Clock clock;

    public ExecutivePdfReportGenerator() {
        this(Clock.systemUTC());
    }

    @Autowired
    public ExecutivePdfReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    ExecutivePdfReportGenerator(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public String format() {
        return "pdf";
    }

    @Override
    public MediaType mediaType() {
        return MediaType.APPLICATION_PDF;
    }

    @Override
    public String filename(ExecutiveReportDateRange range) {
        return "ExpenseTracker_Executive_Statement.pdf";
    }

    @Override
    public byte[] generate(ExecutiveReportData d, ExecutiveReportDateRange range, String currency, String name) {
        Objects.requireNonNull(d, "ExecutiveReportData must not be null");
        Objects.requireNonNull(range, "ExecutiveReportDateRange must not be null");

        String cleanCurr = cleanCurrency(currency);
        String sym = symbol(cleanCurr);
        List<Income> incomes = safeList(d.incomes);
        List<Expense> expenses = safeList(d.expenses);
        List<SavingsGoal> savingsGoals = safeList(d.savingsGoals);
        List<RecurringExpense> subscriptions = safeList(d.subscriptions);
        List<Budget> budgets = safeList(d.budgets);
        BigDecimal spend = nz(d.spend());
        BigDecimal income = nz(d.income());
        BigDecimal net = income.subtract(spend);

        Document doc = null;
        PdfWriter writer = null;
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            doc = new Document(PageSize.A4, 28, 28, 36, 36);
            writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new ExecutiveReportPageEvent(LocalDate.now(clock)));
            doc.addTitle("ExpenseTracker Executive Financial Statement");
            doc.addCreator("ExpenseTracker");
            doc.addSubject("Executive Financial Statement - " + safe(range.label()));
            doc.open();

            addBanner(doc, name, range, cleanCurr, sym);
            addKpiRibbon(doc, spend, income, net, expenses.size() + incomes.size(), sym);
            addCoverageTable(doc, expenses.size(), incomes.size(), savingsGoals.size(), subscriptions.size(), budgets.size());
            addInsightBox(doc, safeList(d.insights(spend, income, sym)));

            addIncomePdf(doc, incomes, sym);
            doc.add(new Paragraph(" "));
            addExpensePdf(doc, expenses, sym);
            doc.add(new Paragraph(" "));
            addSavingsPdf(doc, savingsGoals, sym);
            doc.add(new Paragraph(" "));
            addSubscriptionPdf(doc, subscriptions, sym);
            doc.add(new Paragraph(" "));
            addBudgetPdf(doc, budgets, sym);

            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("Failed to generate executive PDF report: {}", LoggingUtils.sanitize(ex.getMessage()), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create executive PDF report", ex);
        } finally {
            if (doc != null && doc.isOpen()) {
                try {
                    doc.close();
                } catch (Exception _) {
                    // Best-effort cleanup
                }
            }
            if (writer != null) {
                try {
                    writer.close();
                } catch (Exception _) {
                    // Best-effort cleanup
                }
            }
        }
    }

    private static void addBanner(Document doc, String name, ExecutiveReportDateRange range,
                                  String cleanCurr, String sym) throws DocumentException {
        PdfPTable banner = new PdfPTable(1);
        banner.setWidthPercentage(100);
        PdfPCell bannerCell = new PdfPCell();
        bannerCell.setBackgroundColor(SLATE_900);
        bannerCell.setPaddingTop(12);
        bannerCell.setPaddingBottom(12);
        bannerCell.setPaddingLeft(16);
        bannerCell.setPaddingRight(16);
        bannerCell.setBorder(Rectangle.NO_BORDER);

        bannerCell.addElement(new Paragraph("EXPENSETRACKER PRO", FONT_BANNER_TITLE));
        bannerCell.addElement(new Paragraph("Executive Financial Intelligence Statement", FONT_BANNER_SUB));
        bannerCell.addElement(new Paragraph(
                "Prepared for: " + safe(name) + "  |  Audit Period: " + safe(range.label())
                        + "  |  Currency: " + cleanCurr + " (" + sym + ")",
                FONT_BANNER_META));
        banner.addCell(bannerCell);
        doc.add(banner);

        PdfPTable goldRule = new PdfPTable(1);
        goldRule.setWidthPercentage(100);
        PdfPCell ruleCell = new PdfPCell();
        ruleCell.setBackgroundColor(GOLD_500);
        ruleCell.setFixedHeight(2.5f);
        ruleCell.setBorder(Rectangle.NO_BORDER);
        goldRule.addCell(ruleCell);
        doc.add(goldRule);
        doc.add(new Paragraph(" "));
    }

    private static void addKpiRibbon(Document doc, BigDecimal spend, BigDecimal income,
                                     BigDecimal net, int txCount, String sym) throws DocumentException {
        PdfPTable k = new PdfPTable(4);
        k.setWidthPercentage(100);
        k.setWidths(new float[]{25, 25, 25, 25});
        kpi(k, "TOTAL SPEND", sym + " " + fmt(spend), "Discretionary & operating outflow", CRIMSON_600);
        kpi(k, "TOTAL REVENUE", sym + " " + fmt(income), "Reconciled incoming streams", EMERALD_600);
        kpi(k, "NET CASH FLOW", sym + " " + fmt(net),
                net.signum() >= 0 ? "Net liquidity surplus retained" : "Net operating deficit",
                net.signum() >= 0 ? EMERALD_600 : CRIMSON_600);
        kpi(k, "TRANSACTIONS", txCount + " Entries", "Dual-ledger verified records", INDIGO_600);
        doc.add(k);
        doc.add(new Paragraph(" "));
    }

    private static void addCoverageTable(Document doc, int expCount, int incCount, int goalCount,
                                         int subCount, int budgetCount) throws DocumentException {
        Paragraph covTitle = new Paragraph("PORTFOLIO CONFIGURATION & COVERAGE", FONT_SECTION_TITLE);
        covTitle.setSpacingAfter(4f);
        doc.add(covTitle);

        PdfPTable coverage = new PdfPTable(5);
        coverage.setWidthPercentage(100);
        coverage.setWidths(new float[]{20, 20, 20, 20, 20});
        head(coverage, "Expenses", Element.ALIGN_CENTER);
        head(coverage, "Income", Element.ALIGN_CENTER);
        head(coverage, "Savings Goals", Element.ALIGN_CENTER);
        head(coverage, "Subscriptions", Element.ALIGN_CENTER);
        head(coverage, "Budgets", Element.ALIGN_CENTER);
        cell(coverage, String.valueOf(expCount), FONT_SECTION_TITLE, false, Element.ALIGN_CENTER);
        cell(coverage, String.valueOf(incCount), FONT_SECTION_TITLE, false, Element.ALIGN_CENTER);
        cell(coverage, String.valueOf(goalCount), FONT_SECTION_TITLE, false, Element.ALIGN_CENTER);
        cell(coverage, String.valueOf(subCount), FONT_SECTION_TITLE, false, Element.ALIGN_CENTER);
        cell(coverage, String.valueOf(budgetCount), FONT_SECTION_TITLE, false, Element.ALIGN_CENTER);
        doc.add(coverage);
        doc.add(new Paragraph(" "));
    }

    private static void addInsightBox(Document doc, List<String> insights) throws DocumentException {
        PdfPTable insightBox = new PdfPTable(1);
        insightBox.setWidthPercentage(100);
        PdfPCell ibCell = new PdfPCell();
        ibCell.setBackgroundColor(SLATE_50);
        ibCell.setBorderColor(SLATE_200);
        ibCell.setBorderWidth(1f);
        ibCell.setBorderWidthLeft(3.5f);
        ibCell.setBorderColorLeft(GOLD_500);
        ibCell.setPaddingTop(9);
        ibCell.setPaddingBottom(9);
        ibCell.setPaddingLeft(12);
        ibCell.setPaddingRight(12);

        Paragraph ibTitle = new Paragraph("EXECUTIVE TELEMETRY & STRATEGIC AUDIT", FONT_SECTION_TITLE);
        ibTitle.setSpacingAfter(5f);
        ibCell.addElement(ibTitle);

        for (String insight : insights) {
            Paragraph p = new Paragraph("\u2022  " + safe(insight), FONT_INSIGHT);
            p.setSpacingAfter(3f);
            ibCell.addElement(p);
        }
        insightBox.addCell(ibCell);
        doc.add(insightBox);
        doc.add(new Paragraph(" "));
    }

    private static void addIncomePdf(Document doc, List<Income> incomes, String s) throws DocumentException {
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

    private static void addExpensePdf(Document doc, List<Expense> expenses, String s) throws DocumentException {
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

    private static void addSavingsPdf(Document doc, List<SavingsGoal> goals, String s) throws DocumentException {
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

    private static void addSubscriptionPdf(Document doc, List<RecurringExpense> subscriptions, String s) throws DocumentException {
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

    private static void addBudgetPdf(Document doc, List<Budget> budgets, String s) throws DocumentException {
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

    static String cleanCurrency(String c) {
        return ExecutivePdfLayoutSupport.cleanCurrency(c);
    }

    static String safe(String value) {
        return ExecutivePdfLayoutSupport.safe(value);
    }

    static String symbol(String c) {
        return ExecutivePdfLayoutSupport.symbol(c);
    }
}
