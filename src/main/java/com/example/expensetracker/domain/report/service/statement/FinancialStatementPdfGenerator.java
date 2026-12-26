package com.example.expensetracker.domain.report.service.statement;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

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
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.AMBER_DARK;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.AMBER_SURFACE;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.EMERALD;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.GOLD;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.HAIRLINE;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.HUNDRED;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.OBSIDIAN;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.PETROL;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.ROSE;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.SLATE_DATE;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.SLATE_LIGHT;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.SLATE_MUTED;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.SURFACE_ALT;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.VIOLET;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.addKpiCard;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.addLedgerCell;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.addLedgerHeader;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.addSectionHeading;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.addSpacerCell;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.calculateGoalProgress;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.createProgressBarCell;
import static com.example.expensetracker.domain.report.service.statement.FinancialStatementPdfLayoutSupport.formatAmount;

/**
 * Private-banking editorial OpenPDF generator producing executive financial statements:
 * <ul>
 *   <li>Obsidian Navy + Champagne Gold hero banner with account metadata</li>
 *   <li>Floating 4-card KPI strip (Earned Inflow, Net Spend, Net Cash Flow, Savings Rate)</li>
 *   <li>Custody safekeeping and reimbursement accounting disclosure pill when applicable</li>
 *   <li>Top spending category vector allocation bars</li>
 *   <li>Borderless-vertical recent expenditures ledger and visual savings goal progress bars</li>
 *   <li>Running page footer with hairline separator and page numbering</li>
 * </ul>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class FinancialStatementPdfGenerator {

    private static final int MAX_RECENT_EXPENSES = 10;
    private static final int MAX_CATEGORY_BARS = 6;
    private static final DateTimeFormatter HERO_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private static final Comparator<Expense> RECENT_EXPENSE_COMPARATOR = Comparator
            .comparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private final Clock clock;

    @Autowired
    public FinancialStatementPdfGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public FinancialStatementPdfGenerator() {
        this(Clock.systemUTC());
    }

    FinancialStatementPdfGenerator(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    public byte[] generate(User user, String preferredCurrency,
                           List<Expense> expenses, List<Income> incomes,
                           List<SavingsGoal> savingsGoals) {
        List<Expense> safeExpenses = expenses == null ? List.of()
                : expenses.stream().filter(Objects::nonNull).toList();
        List<Income> safeIncomes = incomes == null ? List.of()
                : incomes.stream().filter(Objects::nonNull).toList();
        List<SavingsGoal> safeGoals = savingsGoals == null ? List.of()
                : savingsGoals.stream().filter(Objects::nonNull).toList();

        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        String pdfSym = CurrencyFormats.pdfSymbol(curr);

        FinancialStatementTotals totals = FinancialStatementTotals.calculate(safeExpenses, safeIncomes);
        BigDecimal totalIncome = totals.earnedIncome();
        BigDecimal totalExpenses = totals.expenses();
        BigDecimal netSavings = totals.netSavings();
        BigDecimal custodyTotal = safeIncomes.stream()
                .filter(inc -> IncomeRules.effectiveKind(inc) == IncomeKind.CUSTODY)
                .map(Income::getAmount)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal savingsRate = totalIncome.compareTo(BigDecimal.ZERO) > 0
                ? netSavings.multiply(HUNDRED).divide(totalIncome, 1, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        List<Expense> recentExpenses = safeExpenses.stream()
                .sorted(RECENT_EXPENSE_COMPARATOR)
                .limit(MAX_RECENT_EXPENSES)
                .toList();

        LocalDate generatedDate = LocalDate.now(clock);
        String formattedDate = generatedDate.format(HERO_DATE_FMT);

        Document document = new Document(PageSize.A4, 30, 30, 30, 46);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter writer = PdfWriter.getInstance(document, out);
            writer.setPageEvent(new FinancialStatementPdfLayoutSupport.StatementPageFooter(formattedDate));
            document.open();

            addHeroBanner(document, user, curr, pdfSym, formattedDate);
            addKpiStrip(document, pdfSym, curr, totalIncome, totalExpenses, netSavings, savingsRate);

            if (custodyTotal.compareTo(BigDecimal.ZERO) > 0
                    || totals.reimbursements().compareTo(BigDecimal.ZERO) > 0) {
                addAccountingDisclosure(document, pdfSym, curr, custodyTotal, totals.reimbursements());
            }
            if (!safeExpenses.isEmpty()) {
                addCategoryAllocationSection(document, safeExpenses, pdfSym, curr);
            }
            addRecentExpensesSection(document, recentExpenses, pdfSym, curr);
            if (!safeGoals.isEmpty()) {
                addSavingsGoalsSection(document, safeGoals, pdfSym, curr);
            }

            document.close();
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export financial statement PDF for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error exporting financial statement to PDF", e);
        } finally {
            if (document.isOpen()) {
                document.close();
            }
        }
    }

    private void addHeroBanner(Document doc, User user, CurrencyFormats.Metadata curr,
                               String pdfSym, String formattedDate) throws DocumentException {
        PdfPTable banner = new PdfPTable(1);
        banner.setWidthPercentage(100);
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(OBSIDIAN);
        cell.setPaddingTop(14);
        cell.setPaddingBottom(14);
        cell.setPaddingLeft(18);
        cell.setPaddingRight(18);
        cell.setBorder(Rectangle.NO_BORDER);

        Paragraph brand = new Paragraph("EXPENSETRACKER PRO",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16f, Color.WHITE));
        Paragraph sub = new Paragraph("EXECUTIVE FINANCIAL STATEMENT",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, GOLD));

        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        String accountMeta = userEmail.isBlank() ? userName : userName + " (" + userEmail + ")";

        Paragraph meta = new Paragraph(
                "Account: " + accountMeta + "  |  Currency: " + curr.code()
                        + " (" + pdfSym + ")  |  Issued: " + formattedDate,
                FontFactory.getFont(FontFactory.HELVETICA, 8.2f, SLATE_LIGHT));
        meta.setSpacingBefore(4f);

        cell.addElement(brand);
        cell.addElement(sub);
        cell.addElement(meta);
        banner.addCell(cell);
        doc.add(banner);

        PdfPTable goldRule = new PdfPTable(1);
        goldRule.setWidthPercentage(100);
        PdfPCell ruleCell = new PdfPCell();
        ruleCell.setBackgroundColor(GOLD);
        ruleCell.setFixedHeight(2.5f);
        ruleCell.setBorder(Rectangle.NO_BORDER);
        goldRule.addCell(ruleCell);
        doc.add(goldRule);

        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(10f);
        doc.add(spacer);
    }

    private void addKpiStrip(Document doc, String pdfSym, CurrencyFormats.Metadata curr,
                             BigDecimal totalIncome, BigDecimal totalExpenses,
                             BigDecimal netSavings, BigDecimal savingsRate) throws DocumentException {
        PdfPTable strip = new PdfPTable(7);
        strip.setWidthPercentage(100);
        strip.setWidths(new float[]{23.5f, 2f, 23.5f, 2f, 23.5f, 2f, 23.5f});

        addKpiCard(strip, "EARNED INFLOW", pdfSym + " " + formatAmount(totalIncome, curr.decimals()),
                "Accountable income", EMERALD, OBSIDIAN);
        addSpacerCell(strip);
        addKpiCard(strip, "NET SPEND", pdfSym + " " + formatAmount(totalExpenses, curr.decimals()),
                "After reimbursements", ROSE, OBSIDIAN);
        addSpacerCell(strip);
        Color netColor = netSavings.compareTo(BigDecimal.ZERO) >= 0 ? EMERALD : ROSE;
        addKpiCard(strip, "NET CASH FLOW", pdfSym + " " + formatAmount(netSavings, curr.decimals()),
                netSavings.compareTo(BigDecimal.ZERO) >= 0 ? "Positive surplus" : "Net deficit",
                GOLD, netColor);
        addSpacerCell(strip);
        addKpiCard(strip, "SAVINGS RATE", String.format(Locale.US, "%.1f%%", savingsRate),
                "Of earned inflow", PETROL, OBSIDIAN);

        doc.add(strip);
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(10f);
        doc.add(spacer);
    }

    private void addAccountingDisclosure(Document doc, String pdfSym, CurrencyFormats.Metadata curr,
                                         BigDecimal custodyTotal, BigDecimal reimbursements) throws DocumentException {
        List<String> notes = new ArrayList<>();
        if (custodyTotal.compareTo(BigDecimal.ZERO) > 0) {
            notes.add("Custody / Safekeeping Excluded: " + pdfSym + " " + formatAmount(custodyTotal, curr.decimals()));
        }
        if (reimbursements.compareTo(BigDecimal.ZERO) > 0) {
            notes.add("Reimbursement Offsets Applied: " + pdfSym + " " + formatAmount(reimbursements, curr.decimals()));
        }

        PdfPTable pill = new PdfPTable(1);
        pill.setWidthPercentage(100);
        PdfPCell cell = new PdfPCell(new Phrase(
                "ACCOUNTING NOTE  ·  " + String.join("   |   ", notes),
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.8f, AMBER_DARK)));
        cell.setBackgroundColor(AMBER_SURFACE);
        cell.setBorderColor(GOLD);
        cell.setBorderWidth(0.75f);
        cell.setPaddingTop(6);
        cell.setPaddingBottom(6);
        cell.setPaddingLeft(10);
        cell.setPaddingRight(10);
        pill.addCell(cell);
        doc.add(pill);

        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(10f);
        doc.add(spacer);
    }

    private void addCategoryAllocationSection(Document doc, List<Expense> expenses,
                                              String pdfSym, CurrencyFormats.Metadata curr) throws DocumentException {
        Map<String, BigDecimal> catTotals = new LinkedHashMap<>();
        Map<String, Integer> catCounts = new LinkedHashMap<>();
        BigDecimal grossSpend = BigDecimal.ZERO;
        for (Expense exp : expenses) {
            BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
            String cat = exp.getCategory() != null && exp.getCategory().getName() != null
                    && !exp.getCategory().getName().isBlank() ? exp.getCategory().getName() : "General";
            catTotals.merge(cat, amt, BigDecimal::add);
            catCounts.merge(cat, 1, Integer::sum);
            grossSpend = grossSpend.add(amt);
        }

        if (grossSpend.compareTo(BigDecimal.ZERO) <= 0) {
            return;
        }

        addSectionHeading(doc, "TOP SPENDING CATEGORIES",
                "Gross expenditure distribution across primary categories before reimbursement offsets.");

        List<Map.Entry<String, BigDecimal>> topCats = new ArrayList<>(catTotals.entrySet());
        topCats.sort((a, b) -> b.getValue().compareTo(a.getValue()));
        int limit = Math.min(topCats.size(), MAX_CATEGORY_BARS);

        PdfPTable box = new PdfPTable(4);
        box.setWidthPercentage(100);
        box.setWidths(new float[]{24f, 40f, 20f, 16f});

        Font nameFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, OBSIDIAN);
        Font valFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, OBSIDIAN);
        Font pctFont = FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED);

        for (int i = 0; i < limit; i++) {
            Map.Entry<String, BigDecimal> entry = topCats.get(i);
            String cat = entry.getKey();
            BigDecimal amt = entry.getValue();
            double share = amt.multiply(HUNDRED).divide(grossSpend, 1, RoundingMode.HALF_UP).doubleValue();
            float fillPct = (float) Math.max(2.0, Math.min(100.0, share));

            PdfPCell cName = new PdfPCell(new Phrase(cat, nameFont));
            cName.setBorder(Rectangle.BOTTOM);
            cName.setBorderColorBottom(HAIRLINE);
            cName.setPadding(6);
            cName.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cName);

            PdfPCell cBar = createProgressBarCell(fillPct, i == 0 ? GOLD : PETROL);
            box.addCell(cBar);

            PdfPCell cVal = new PdfPCell(new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), valFont));
            cVal.setBorder(Rectangle.BOTTOM);
            cVal.setBorderColorBottom(HAIRLINE);
            cVal.setPadding(6);
            cVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
            cVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cVal);

            int cnt = catCounts.getOrDefault(cat, 0);
            PdfPCell cPct = new PdfPCell(new Phrase(String.format(Locale.US, "%.1f%% (%d)", share, cnt), pctFont));
            cPct.setBorder(Rectangle.BOTTOM);
            cPct.setBorderColorBottom(HAIRLINE);
            cPct.setPadding(6);
            cPct.setHorizontalAlignment(Element.ALIGN_RIGHT);
            cPct.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cPct);
        }

        doc.add(box);
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(12f);
        doc.add(spacer);
    }

    private void addRecentExpensesSection(Document doc, List<Expense> recentExpenses,
                                          String pdfSym, CurrencyFormats.Metadata curr) throws DocumentException {
        addSectionHeading(doc, "RECENT EXPENDITURES",
                "Latest " + MAX_RECENT_EXPENSES + " recorded outflows in reverse chronological order.");

        PdfPTable expTable = new PdfPTable(4);
        expTable.setWidthPercentage(100);
        expTable.setWidths(new float[]{16f, 22f, 40f, 22f});
        expTable.setHeaderRows(1);

        Font hdrFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, Color.WHITE);
        addLedgerHeader(expTable, "Date", hdrFont, Element.ALIGN_CENTER);
        addLedgerHeader(expTable, "Category", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(expTable, "Description", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(expTable, "Amount (" + pdfSym + ")", hdrFont, Element.ALIGN_RIGHT);

        Font dateFont = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_DATE);
        Font textFont = FontFactory.getFont(FontFactory.HELVETICA, 8.3f, OBSIDIAN);
        Font amtFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.3f, OBSIDIAN);

        int idx = 0;
        for (Expense exp : recentExpenses) {
            Color bg = (idx++ % 2 == 1) ? SURFACE_ALT : Color.WHITE;
            String dt = exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "—";
            String cat = exp.getCategory() != null && exp.getCategory().getName() != null
                    ? exp.getCategory().getName() : "General";
            String desc = exp.getDescription() != null && !exp.getDescription().isBlank()
                    ? exp.getDescription() : "—";
            BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;

            addLedgerCell(expTable, new Phrase(dt, dateFont), bg, Element.ALIGN_CENTER);
            addLedgerCell(expTable, new Phrase(cat, textFont), bg, Element.ALIGN_LEFT);
            addLedgerCell(expTable, new Phrase(desc, textFont), bg, Element.ALIGN_LEFT);
            addLedgerCell(expTable, new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), amtFont),
                    bg, Element.ALIGN_RIGHT);
        }

        if (recentExpenses.isEmpty()) {
            PdfPCell emptyCell = new PdfPCell(new Phrase("No expense records available.", dateFont));
            emptyCell.setColspan(4);
            emptyCell.setHorizontalAlignment(Element.ALIGN_CENTER);
            emptyCell.setPadding(12);
            emptyCell.setBackgroundColor(SURFACE_ALT);
            emptyCell.setBorder(Rectangle.BOTTOM);
            emptyCell.setBorderColorBottom(HAIRLINE);
            expTable.addCell(emptyCell);
        }

        doc.add(expTable);
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(12f);
        doc.add(spacer);
    }

    private void addSavingsGoalsSection(Document doc, List<SavingsGoal> goals,
                                        String pdfSym, CurrencyFormats.Metadata curr) throws DocumentException {
        addSectionHeading(doc, "SAVINGS GOALS VAULT",
                "Active target milestones and verified funding progress.");

        PdfPTable goalTable = new PdfPTable(5);
        goalTable.setWidthPercentage(100);
        goalTable.setWidths(new float[]{26f, 18f, 18f, 24f, 14f});
        goalTable.setHeaderRows(1);

        Font hdrFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, Color.WHITE);
        addLedgerHeader(goalTable, "Goal Name", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(goalTable, "Current (" + pdfSym + ")", hdrFont, Element.ALIGN_RIGHT);
        addLedgerHeader(goalTable, "Target (" + pdfSym + ")", hdrFont, Element.ALIGN_RIGHT);
        addLedgerHeader(goalTable, "Funding Progress", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(goalTable, "Funded", hdrFont, Element.ALIGN_RIGHT);

        Font nameFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, OBSIDIAN);
        Font valFont = FontFactory.getFont(FontFactory.HELVETICA, 8.2f, OBSIDIAN);
        Font pctFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, VIOLET);

        int idx = 0;
        for (SavingsGoal goal : goals) {
            Color bg = (idx++ % 2 == 1) ? SURFACE_ALT : Color.WHITE;
            String name = goal.getName() != null && !goal.getName().isBlank() ? goal.getName() : "Unnamed Goal";
            BigDecimal progress = calculateGoalProgress(goal.getCurrentAmount(), goal.getTargetAmount());
            float fillPct = (float) Math.max(0.0, Math.min(100.0, progress.doubleValue()));

            addLedgerCell(goalTable, new Phrase(name, nameFont), bg, Element.ALIGN_LEFT);
            addLedgerCell(goalTable,
                    new Phrase(pdfSym + " " + formatAmount(goal.getCurrentAmount(), curr.decimals()), valFont),
                    bg, Element.ALIGN_RIGHT);
            addLedgerCell(goalTable,
                    new Phrase(pdfSym + " " + formatAmount(goal.getTargetAmount(), curr.decimals()), valFont),
                    bg, Element.ALIGN_RIGHT);

            PdfPCell barCell = createProgressBarCell(fillPct, fillPct >= 100f ? EMERALD : VIOLET);
            barCell.setBackgroundColor(bg);
            goalTable.addCell(barCell);

            addLedgerCell(goalTable, new Phrase(String.format(Locale.US, "%.1f%%", progress), pctFont),
                    bg, Element.ALIGN_RIGHT);
        }

        doc.add(goalTable);
    }
}
