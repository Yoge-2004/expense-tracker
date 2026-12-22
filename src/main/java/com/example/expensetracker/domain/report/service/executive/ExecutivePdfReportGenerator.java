package com.example.expensetracker.domain.report.service.executive;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.openpdf.text.Document;
import org.openpdf.text.DocumentException;
import org.openpdf.text.Element;
import org.openpdf.text.Font;
import org.openpdf.text.FontFactory;
import org.openpdf.text.PageSize;
import org.openpdf.text.Paragraph;
import org.openpdf.text.Phrase;
import org.openpdf.text.Rectangle;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfPageEventHelper;
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Dedicated generator for OpenPDF executive financial statements with typography and audit ledgers.
 */
@Slf4j
@Component
public class ExecutivePdfReportGenerator implements ReportExportStrategy {

    private static final int MAX_CELL_TEXT_LENGTH = 500;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    // Palette constants
    private static final Color SLATE_900 = new Color(15, 23, 42);
    private static final Color SLATE_700 = new Color(51, 65, 85);
    private static final Color SLATE_600 = new Color(71, 85, 105);
    private static final Color SLATE_500 = new Color(100, 116, 139);
    private static final Color SLATE_400 = new Color(148, 163, 184);
    private static final Color SLATE_300 = new Color(203, 213, 225);
    private static final Color SLATE_200 = new Color(226, 232, 240);
    private static final Color SLATE_100 = new Color(241, 245, 249);
    private static final Color SLATE_50 = new Color(248, 250, 252);
    private static final Color GOLD_500 = new Color(199, 154, 62);
    private static final Color CRIMSON_600 = new Color(220, 38, 38);
    private static final Color EMERALD_600 = new Color(5, 150, 105);
    private static final Color INDIGO_600 = new Color(79, 70, 229);
    private static final Color PURPLE_600 = new Color(124, 58, 237);
    private static final Color AMBER_600 = new Color(217, 119, 6);
    private static final Color BLUE_600 = new Color(37, 99, 235);

    // Typography constants (WinAnsi / CP1252 Helvetica)
    private static final Font FONT_BANNER_TITLE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16f, Color.WHITE);
    private static final Font FONT_BANNER_SUB = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10f, GOLD_500);
    private static final Font FONT_BANNER_META = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_400);
    private static final Font FONT_SECTION_TITLE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, SLATE_900);
    private static final Font FONT_MUTED = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, SLATE_500);
    private static final Font FONT_INSIGHT = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, SLATE_700);
    private static final Font FONT_TABLE_HEADER = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, Color.WHITE);
    private static final Font FONT_DATE = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_600);
    private static final Font FONT_CELL_BOLD = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, SLATE_900);
    private static final Font FONT_AMOUNT_INCOME = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, EMERALD_600);
    private static final Font FONT_AMOUNT_EXPENSE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, CRIMSON_600);
    private static final Font FONT_AMOUNT_SAVINGS = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, PURPLE_600);
    private static final Font FONT_AMOUNT_SUB = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, AMBER_600);
    private static final Font FONT_AMOUNT_BUDGET = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, BLUE_600);
    private static final Font FONT_TOTAL_INCOME = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, EMERALD_600);
    private static final Font FONT_TOTAL_EXPENSE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, CRIMSON_600);
    private static final Font FONT_KPI_VALUE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12f, SLATE_900);
    private static final Font FONT_KPI_SUB = FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_500);
    private static final Font FONT_PAGE_HEADER = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.5f, SLATE_500);
    private static final Font FONT_PAGE_FOOTER = FontFactory.getFont(FontFactory.HELVETICA, 7.5f, SLATE_400);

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

    private static final class ExecutiveReportPageEvent extends PdfPageEventHelper {
        private final LocalDate generatedDate;

        private ExecutiveReportPageEvent(LocalDate generatedDate) {
            this.generatedDate = generatedDate;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            float width = document.right() - document.left();
            if (writer.getPageNumber() > 1) {
                PdfPTable headTbl = new PdfPTable(2);
                headTbl.setTotalWidth(width);
                headTbl.setWidthPercentage(100);
                headTbl.addCell(runningCell("EXPENSETRACKER PRO  |  EXECUTIVE STATEMENT", FONT_PAGE_HEADER, Rectangle.BOTTOM, Element.ALIGN_LEFT, 0, 4));
                headTbl.addCell(runningCell("CONFIDENTIAL AUDIT LEDGER", FONT_PAGE_HEADER, Rectangle.BOTTOM, Element.ALIGN_RIGHT, 0, 4));
                headTbl.writeSelectedRows(0, -1, document.left(), document.top() + 18, writer.getDirectContent());
            }

            PdfPTable footTbl = new PdfPTable(2);
            footTbl.setTotalWidth(width);
            footTbl.setWidthPercentage(100);
            footTbl.addCell(runningCell(
                    "ExpenseTracker Executive Financial Statement  \u00B7  Strictly Confidential  \u00B7  Generated: " + generatedDate,
                    FONT_PAGE_FOOTER, Rectangle.TOP, Element.ALIGN_LEFT, 5, 0));
            footTbl.addCell(runningCell("Page " + writer.getPageNumber(), FONT_PAGE_FOOTER, Rectangle.TOP, Element.ALIGN_RIGHT, 5, 0));
            footTbl.writeSelectedRows(0, -1, document.left(), document.bottom() - 10, writer.getDirectContent());
        }

        private static PdfPCell runningCell(String text, Font font, int border, int align, float padTop, float padBottom) {
            PdfPCell c = new PdfPCell(new Phrase(text, font));
            c.setBorder(border);
            c.setBorderColor(SLATE_200);
            c.setBorderWidth(0.5f);
            c.setHorizontalAlignment(align);
            if (padTop > 0) {
                c.setPaddingTop(padTop);
            }
            if (padBottom > 0) {
                c.setPaddingBottom(padBottom);
            }
            return c;
        }
    }

    private static void addSectionTitle(Document doc, String text) throws DocumentException {
        Paragraph title = new Paragraph(text, FONT_SECTION_TITLE);
        title.setSpacingBefore(8f);
        title.setSpacingAfter(4f);
        doc.add(title);
    }

    private static PdfPTable createLedgerTable(float[] widths) throws DocumentException {
        PdfPTable t = new PdfPTable(widths.length);
        t.setWidthPercentage(100);
        t.setWidths(widths);
        t.setHeaderRows(1);
        return t;
    }

    private static void addEmptyLedgerRow(PdfPTable table, int colspan, String message) {
        PdfPCell empty = new PdfPCell(new Phrase(message, FONT_DATE));
        empty.setColspan(colspan);
        empty.setHorizontalAlignment(Element.ALIGN_CENTER);
        empty.setPadding(10);
        empty.setBackgroundColor(SLATE_50);
        empty.setBorderColor(SLATE_200);
        table.addCell(empty);
    }

    private static void addLedgerTotalRow(PdfPTable table, int labelColspan, String label, String value, Font valueFont) {
        PdfPCell totLbl = new PdfPCell(new Phrase(label, FONT_CELL_BOLD));
        totLbl.setColspan(labelColspan);
        totLbl.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totLbl.setVerticalAlignment(Element.ALIGN_MIDDLE);
        totLbl.setBackgroundColor(SLATE_100);
        totLbl.setBorderColor(SLATE_300);
        totLbl.setPadding(6);
        table.addCell(totLbl);

        PdfPCell totVal = new PdfPCell(new Phrase(value, valueFont));
        totVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
        totVal.setBackgroundColor(SLATE_100);
        totVal.setBorderColor(SLATE_300);
        totVal.setPadding(6);
        table.addCell(totVal);
    }

    static String cleanCurrency(String c) {
        if (c == null || c.isBlank()) {
            return "INR";
        }
        String candidate = c.contains(",") ? c.split(",")[0] : c;
        String trimmed = candidate.trim();
        return trimmed.isEmpty() ? "INR" : trimmed;
    }

    static String safe(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_CELL_TEXT_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\t') {
                sb.append(' ');
            } else if (ch < 0x20 || ch == 0x7F || (ch >= 0x202A && ch <= 0x202E) || (ch >= 0x2066 && ch <= 0x2069)) {
                continue;
            } else {
                sb.append(ch);
            }
            if (sb.length() >= MAX_CELL_TEXT_LENGTH) {
                return sb.append("...").toString();
            }
        }
        return sb.toString();
    }

    static String symbol(String c) {
        String upper = cleanCurrency(c).toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "INR" -> "Rs.";
            case "USD" -> "$";
            case "EUR" -> "\u20AC";
            case "GBP" -> "\u00A3";
            case "JPY" -> "\u00A5";
            case "AED" -> "AED";
            default -> {
                try {
                    String sym = Currency.getInstance(upper).getSymbol(Locale.ROOT);
                    if ("$".equals(sym) || "\u20AC".equals(sym) || "\u00A3".equals(sym) || "\u00A5".equals(sym)) {
                        yield sym;
                    }
                    yield upper;
                } catch (Exception _) {
                    yield upper;
                }
            }
        };
    }

    private static <T> List<T> safeList(List<T> items) {
        return items == null ? List.of() : items;
    }

    private static String fmt(BigDecimal value) {
        return value == null ? "0.00" : String.format(Locale.US, "%,.2f", value);
    }

    private static String categoryName(Category cat) {
        if (cat == null) {
            return "Uncategorized";
        }
        try {
            String name = cat.getName();
            return (name != null && !name.isBlank()) ? safe(name) : "Uncategorized";
        } catch (Exception _) {
            return "Uncategorized";
        }
    }

    private static String safeDate(LocalDate value) {
        return value == null ? "" : value.toString();
    }

    private static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static void kpi(PdfPTable table, String label, String value, String subtitle, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setPadding(8);
        cell.setBackgroundColor(SLATE_50);
        cell.setBorderColor(SLATE_200);
        cell.setBorderWidth(1f);

        Paragraph pLabel = new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.5f, accent));
        pLabel.setSpacingAfter(3f);
        cell.addElement(pLabel);

        Paragraph pVal = new Paragraph(value, FONT_KPI_VALUE);
        pVal.setSpacingAfter(2f);
        cell.addElement(pVal);

        cell.addElement(new Paragraph(subtitle, FONT_KPI_SUB));
        table.addCell(cell);
    }

    private static void head(PdfPTable table, String text, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, FONT_TABLE_HEADER));
        cell.setBackgroundColor(SLATE_900);
        cell.setBorderColor(GOLD_500);
        cell.setPadding(6);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }

    private static void cell(PdfPTable table, String text, Font font, boolean zebra, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setPadding(5);
        cell.setBackgroundColor(zebra ? SLATE_50 : Color.WHITE);
        cell.setBorderColor(SLATE_200);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }
}
