package com.example.expensetracker.domain.report.service.statement.pdf;


import com.example.expensetracker.domain.report.service.statement.FinancialStatementTotals;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

import lombok.extern.slf4j.Slf4j;
import org.openpdf.text.Document;
import org.openpdf.text.DocumentException;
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

import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.AMBER_DARK;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.AMBER_SURFACE;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.EMERALD;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.GOLD;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.HUNDRED;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.OBSIDIAN;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.PETROL;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.ROSE;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.SLATE_LIGHT;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.addKpiCard;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.addSpacerCell;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.formatAmount;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfSections.MAX_RECENT_EXPENSES;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfSections.addCategoryAllocationSection;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfSections.addRecentExpensesSection;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfSections.addSavingsGoalsSection;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfSections.addSpacer;

/**
 * Private-banking editorial OpenPDF generator producing executive financial statements.
 * Detail sections are delegated to {@link FinancialStatementPdfSections}.
 */
@Slf4j
@Component
public class FinancialStatementPdfGenerator {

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
                .map(Income::getAmount).filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);

        BigDecimal savingsRate = totalIncome.compareTo(BigDecimal.ZERO) > 0
                ? netSavings.multiply(HUNDRED).divide(totalIncome, 1, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        List<Expense> recentExpenses = safeExpenses.stream()
                .sorted(RECENT_EXPENSE_COMPARATOR).limit(MAX_RECENT_EXPENSES).toList();
        String formattedDate = LocalDate.now(clock).format(HERO_DATE_FMT);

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

        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        String accountMeta = userEmail.isBlank() ? userName : userName + " (" + userEmail + ")";

        Paragraph meta = new Paragraph(
                "Account: " + accountMeta + "  |  Currency: " + curr.code()
                        + " (" + pdfSym + ")  |  Issued: " + formattedDate,
                FontFactory.getFont(FontFactory.HELVETICA, 8.2f, SLATE_LIGHT));
        meta.setSpacingBefore(4f);

        cell.addElement(new Paragraph("EXPENSETRACKER PRO",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16f, Color.WHITE)));
        cell.addElement(new Paragraph("EXECUTIVE FINANCIAL STATEMENT",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, GOLD)));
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
        addSpacer(doc, 10f);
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
        addSpacer(doc, 10f);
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
        addSpacer(doc, 10f);
    }
}
