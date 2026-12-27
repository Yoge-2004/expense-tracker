package com.example.expensetracker.domain.report.service.executive.pdf;


import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import static com.example.expensetracker.domain.report.service.executive.pdf.ExecutivePdfLayoutSupport.*;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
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

            ExecutivePdfLedgerSectionRenderer.addIncomePdf(doc, incomes, sym);
            doc.add(new Paragraph(" "));
            ExecutivePdfLedgerSectionRenderer.addExpensePdf(doc, expenses, sym);
            doc.add(new Paragraph(" "));
            ExecutivePdfLedgerSectionRenderer.addSavingsPdf(doc, savingsGoals, sym);
            doc.add(new Paragraph(" "));
            ExecutivePdfLedgerSectionRenderer.addSubscriptionPdf(doc, subscriptions, sym);
            doc.add(new Paragraph(" "));
            ExecutivePdfLedgerSectionRenderer.addBudgetPdf(doc, budgets, sym);

            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("Failed to generate executive PDF report: {}", LoggingUtils.sanitize(ex.getMessage()), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create executive PDF report", ex);
        } finally {
            if (doc != null && doc.isOpen()) {
                try { doc.close(); } catch (Exception _) { /* Best-effort cleanup */ }
            }
            if (writer != null) {
                try { writer.close(); } catch (Exception _) { /* Best-effort cleanup */ }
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

    static String cleanCurrency(String c) { return ExecutivePdfLayoutSupport.cleanCurrency(c); }
    static String safe(String value) { return ExecutivePdfLayoutSupport.safe(value); }
    static String symbol(String c) { return ExecutivePdfLayoutSupport.symbol(c); }
}
