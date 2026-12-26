package com.example.expensetracker.domain.report.service.statement;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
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
import org.openpdf.text.pdf.ColumnText;
import org.openpdf.text.pdf.PdfContentByte;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfPageEventHelper;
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
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);
    private static final DateTimeFormatter HERO_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private static final Color OBSIDIAN = new Color(15, 23, 42);
    private static final Color GOLD = new Color(199, 154, 62);
    private static final Color EMERALD = new Color(5, 150, 105);
    private static final Color ROSE = new Color(220, 38, 38);
    private static final Color PETROL = new Color(30, 58, 95);
    private static final Color VIOLET = new Color(109, 40, 217);
    private static final Color AMBER_DARK = new Color(180, 83, 9);
    private static final Color AMBER_SURFACE = new Color(255, 251, 235);
    private static final Color SLATE_MUTED = new Color(100, 116, 139);
    private static final Color SLATE_DATE = new Color(71, 85, 105);
    private static final Color SLATE_LIGHT = new Color(148, 163, 184);
    private static final Color SURFACE_ALT = new Color(248, 250, 252);
    private static final Color BAR_TRACK = new Color(226, 232, 240);
    private static final Color HAIRLINE = new Color(226, 232, 240);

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
            writer.setPageEvent(new StatementPageFooter(formattedDate));
            document.open();

            // 1. Editorial Obsidian + Gold Hero Banner
            addHeroBanner(document, user, curr, pdfSym, formattedDate);

            // 2. Floating 4-Card KPI Strip
            addKpiStrip(document, pdfSym, curr, totalIncome, totalExpenses, netSavings, savingsRate);

            // 3. Custody & Reimbursement Accounting Note (only when applicable)
            if (custodyTotal.compareTo(BigDecimal.ZERO) > 0
                    || totals.reimbursements().compareTo(BigDecimal.ZERO) > 0) {
                addAccountingDisclosure(document, pdfSym, curr, custodyTotal, totals.reimbursements());
            }

            // 4. Top Spending Categories Allocation Bars
            if (!safeExpenses.isEmpty()) {
                addCategoryAllocationSection(document, safeExpenses, pdfSym, curr);
            }

            // 5. Recent Expenditures Editorial Ledger
            addRecentExpensesSection(document, recentExpenses, pdfSym, curr);

            // 6. Savings Goals Progress Vault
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

    private void addKpiCard(PdfPTable table, String label, String value, String caption,
                            Color topAccent, Color valueColor) {
        PdfPCell card = new PdfPCell();
        card.setBackgroundColor(SURFACE_ALT);
        card.setBorderColor(HAIRLINE);
        card.setBorderWidth(0.75f);
        card.setBorderWidthTop(2.2f);
        card.setBorderColorTop(topAccent);
        card.setPaddingTop(8);
        card.setPaddingBottom(8);
        card.setPaddingLeft(10);
        card.setPaddingRight(8);

        Paragraph pLbl = new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7f, topAccent));
        Paragraph pVal = new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11.5f, valueColor));
        pVal.setSpacingBefore(3f);
        Paragraph pCap = new Paragraph(caption, FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_MUTED));
        pCap.setSpacingBefore(2f);

        card.addElement(pLbl);
        card.addElement(pVal);
        card.addElement(pCap);
        table.addCell(card);
    }

    private void addSpacerCell(PdfPTable table) {
        PdfPCell spacer = new PdfPCell(new Phrase(""));
        spacer.setBorder(Rectangle.NO_BORDER);
        table.addCell(spacer);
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

    private void addSectionHeading(Document doc, String title, String subtitle) throws DocumentException {
        Paragraph pTitle = new Paragraph(title, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN));
        Paragraph pSub = new Paragraph(subtitle, FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        pSub.setSpacingAfter(6f);
        doc.add(pTitle);
        doc.add(pSub);
    }

    private PdfPCell createProgressBarCell(float fillPct, Color fillColor) throws DocumentException {
        PdfPTable bar = new PdfPTable(2);
        bar.setWidthPercentage(100);
        float clamped = Math.max(0f, Math.min(100f, fillPct));
        float leftW = clamped <= 0f ? 0.5f : clamped;
        float rightW = Math.max(0.5f, 100f - leftW);
        bar.setWidths(new float[]{leftW, rightW});

        PdfPCell bFill = new PdfPCell();
        bFill.setBackgroundColor(clamped <= 0f ? BAR_TRACK : fillColor);
        bFill.setFixedHeight(7.5f);
        bFill.setBorder(Rectangle.NO_BORDER);

        PdfPCell bEmpty = new PdfPCell();
        bEmpty.setBackgroundColor(BAR_TRACK);
        bEmpty.setFixedHeight(7.5f);
        bEmpty.setBorder(Rectangle.NO_BORDER);

        bar.addCell(bFill);
        bar.addCell(bEmpty);

        PdfPCell cell = new PdfPCell(bar);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(HAIRLINE);
        cell.setBorderWidthBottom(0.6f);
        cell.setPaddingTop(8);
        cell.setPaddingBottom(8);
        cell.setPaddingLeft(6);
        cell.setPaddingRight(8);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        return cell;
    }

    private void addLedgerHeader(PdfPTable table, String text, Font font, int align) {
        PdfPCell c = new PdfPCell(new Phrase(text, font));
        c.setBackgroundColor(OBSIDIAN);
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderColorBottom(GOLD);
        c.setBorderWidthBottom(1.5f);
        c.setPaddingTop(7);
        c.setPaddingBottom(7);
        c.setPaddingLeft(8);
        c.setPaddingRight(8);
        c.setHorizontalAlignment(align);
        table.addCell(c);
    }

    private void addLedgerCell(PdfPTable table, Phrase phrase, Color bg, int align) {
        PdfPCell c = new PdfPCell(phrase);
        c.setBackgroundColor(bg);
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderColorBottom(HAIRLINE);
        c.setBorderWidthBottom(0.6f);
        c.setPaddingTop(6.5f);
        c.setPaddingBottom(6.5f);
        c.setPaddingLeft(8);
        c.setPaddingRight(8);
        c.setHorizontalAlignment(align);
        c.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(c);
    }

    private BigDecimal calculateGoalProgress(BigDecimal currentAmount, BigDecimal targetAmount) {
        if (targetAmount == null || targetAmount.compareTo(BigDecimal.ZERO) <= 0 || currentAmount == null) {
            return BigDecimal.ZERO;
        }
        return currentAmount.multiply(HUNDRED)
                .divide(targetAmount, 1, RoundingMode.HALF_UP)
                .max(BigDecimal.ZERO);
    }

    private String formatAmount(BigDecimal amount, boolean hasDecimals) {
        if (amount == null) {
            return hasDecimals ? "0.00" : "0";
        }
        DecimalFormat fmt = new DecimalFormat(hasDecimals ? "#,##0.00" : "#,##0", US_SYMBOLS);
        return fmt.format(amount);
    }

    private static final class StatementPageFooter extends PdfPageEventHelper {
        private final String generatedDate;
        private final Font footerFont = FontFactory.getFont(FontFactory.HELVETICA, 7.5f, SLATE_MUTED);

        StatementPageFooter(String generatedDate) {
            this.generatedDate = generatedDate;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            PdfContentByte cb = writer.getDirectContent();
            float left = document.left();
            float right = document.right();
            float y = document.bottom() - 18f;

            cb.setColorStroke(HAIRLINE);
            cb.setLineWidth(0.6f);
            cb.moveTo(left, y + 10f);
            cb.lineTo(right, y + 10f);
            cb.stroke();

            ColumnText.showTextAligned(cb, Element.ALIGN_LEFT,
                    new Phrase("ExpenseTracker PRO  ·  Executive Financial Statement  ·  " + generatedDate, footerFont),
                    left, y, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT,
                    new Phrase("Page " + writer.getPageNumber(), footerFont),
                    right, y, 0);
        }
    }
}
