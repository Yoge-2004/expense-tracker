package com.example.expensetracker.domain.report.service.statement;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

import lombok.extern.slf4j.Slf4j;
import org.openpdf.text.Document;
import org.openpdf.text.Element;
import org.openpdf.text.Font;
import org.openpdf.text.FontFactory;
import org.openpdf.text.PageSize;
import org.openpdf.text.Paragraph;
import org.openpdf.text.Phrase;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Dedicated report generator producing executive financial statement PDF documents.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class FinancialStatementPdfGenerator {

    private static final int MAX_RECENT_EXPENSES = 10;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);

    private static final Color EMERALD_BG = new Color(16, 185, 129);
    private static final Color RED_BG = new Color(239, 68, 68);
    private static final Color BLUE_BG = new Color(59, 130, 246);
    private static final Color INDIGO_BG = new Color(79, 70, 229);
    private static final Color VIOLET_BG = new Color(139, 92, 246);
    private static final Color KPI_SURFACE = new Color(248, 250, 252);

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

        List<Expense> recentExpenses = safeExpenses.stream()
                .sorted(RECENT_EXPENSE_COMPARATOR)
                .limit(MAX_RECENT_EXPENSES)
                .toList();

        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        LocalDate generatedDate = LocalDate.now(clock);

        Document document = new Document(PageSize.A4, 36, 36, 36, 36);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter.getInstance(document, out);
            document.open();

            Font titleFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 20, Color.DARK_GRAY);
            Paragraph title = new Paragraph("EXECUTIVE FINANCIAL STATEMENT", titleFont);
            title.setAlignment(Element.ALIGN_CENTER);
            document.add(title);

            Font subTitleFont = FontFactory.getFont(FontFactory.HELVETICA, 10, Color.GRAY);
            Paragraph userPara = new Paragraph(
                    "User: " + userName + " (" + userEmail + ") | Currency: "
                            + curr.code() + " (" + pdfSym + ") | Generated: " + generatedDate + "\n\n",
                    subTitleFont
            );
            userPara.setAlignment(Element.ALIGN_CENTER);
            document.add(userPara);

            // Summary KPI Table
            PdfPTable kpiTable = new PdfPTable(3);
            kpiTable.setWidthPercentage(100);
            kpiTable.setWidths(new float[]{33, 33, 34});

            Font kpiHeaderFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10, Color.WHITE);
            addHeaderCell(kpiTable, "Total Earnings (" + pdfSym + ")", kpiHeaderFont, EMERALD_BG);
            addHeaderCell(kpiTable, "Total Spendings (" + pdfSym + ")", kpiHeaderFont, RED_BG);
            addHeaderCell(kpiTable, "Net Cash Flow (" + pdfSym + ")", kpiHeaderFont, BLUE_BG);

            Font kpiValueFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12, Color.DARK_GRAY);
            addKpiCell(kpiTable, pdfSym + " " + formatAmount(totalIncome, curr.decimals()), kpiValueFont);
            addKpiCell(kpiTable, pdfSym + " " + formatAmount(totalExpenses, curr.decimals()), kpiValueFont);
            addKpiCell(kpiTable, pdfSym + " " + formatAmount(netSavings, curr.decimals()), kpiValueFont);

            document.add(kpiTable);
            document.add(new Paragraph("\n"));

            // Recent Expenses Section
            Paragraph expSection = new Paragraph("Recent Expenditures",
                    FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12, Color.DARK_GRAY));
            document.add(expSection);
            document.add(new Paragraph(" "));

            PdfPTable expTable = new PdfPTable(4);
            expTable.setWidthPercentage(100);
            expTable.setWidths(new float[]{20, 25, 35, 20});
            expTable.setHeaderRows(1);

            Font tableHeaderFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9, Color.WHITE);
            addHeaderCell(expTable, "Date", tableHeaderFont, INDIGO_BG);
            addHeaderCell(expTable, "Category", tableHeaderFont, INDIGO_BG);
            addHeaderCell(expTable, "Description", tableHeaderFont, INDIGO_BG);
            addHeaderCell(expTable, "Amount (" + pdfSym + ")", tableHeaderFont, INDIGO_BG);

            Font dataFont = FontFactory.getFont(FontFactory.HELVETICA, 8, Color.BLACK);
            for (Expense exp : recentExpenses) {
                expTable.addCell(new Phrase(
                        exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "", dataFont));
                String categoryName = exp.getCategory() != null && exp.getCategory().getName() != null
                        ? exp.getCategory().getName() : "General";
                expTable.addCell(new Phrase(categoryName, dataFont));
                expTable.addCell(new Phrase(exp.getDescription() != null ? exp.getDescription() : "", dataFont));
                BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
                expTable.addCell(new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), dataFont));
            }
            if (recentExpenses.isEmpty()) {
                PdfPCell emptyCell = new PdfPCell(new Phrase("No expense records available", dataFont));
                emptyCell.setColspan(4);
                emptyCell.setHorizontalAlignment(Element.ALIGN_CENTER);
                emptyCell.setPadding(8);
                expTable.addCell(emptyCell);
            }
            document.add(expTable);
            document.add(new Paragraph("\n"));

            // Savings Goals Progress Section
            if (!safeGoals.isEmpty()) {
                Paragraph goalSection = new Paragraph("Savings Goals Tracking",
                        FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12, Color.DARK_GRAY));
                document.add(goalSection);
                document.add(new Paragraph(" "));

                PdfPTable goalTable = new PdfPTable(4);
                goalTable.setWidthPercentage(100);
                goalTable.setWidths(new float[]{30, 25, 25, 20});
                goalTable.setHeaderRows(1);

                addHeaderCell(goalTable, "Goal Name", tableHeaderFont, VIOLET_BG);
                addHeaderCell(goalTable, "Target (" + pdfSym + ")", tableHeaderFont, VIOLET_BG);
                addHeaderCell(goalTable, "Current (" + pdfSym + ")", tableHeaderFont, VIOLET_BG);
                addHeaderCell(goalTable, "Progress", tableHeaderFont, VIOLET_BG);

                for (SavingsGoal goal : safeGoals) {
                    goalTable.addCell(new Phrase(
                            goal.getName() != null && !goal.getName().isBlank() ? goal.getName() : "Unnamed Goal",
                            dataFont));
                    goalTable.addCell(new Phrase(
                            pdfSym + " " + formatAmount(goal.getTargetAmount(), curr.decimals()), dataFont));
                    goalTable.addCell(new Phrase(
                            pdfSym + " " + formatAmount(goal.getCurrentAmount(), curr.decimals()), dataFont));
                    BigDecimal progress = calculateGoalProgress(goal.getCurrentAmount(), goal.getTargetAmount());
                    goalTable.addCell(new Phrase(String.format(Locale.US, "%.1f%%", progress), dataFont));
                }
                document.add(goalTable);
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

    private BigDecimal calculateGoalProgress(BigDecimal currentAmount, BigDecimal targetAmount) {
        if (targetAmount == null || targetAmount.compareTo(BigDecimal.ZERO) <= 0 || currentAmount == null) {
            return BigDecimal.ZERO;
        }
        return currentAmount.multiply(HUNDRED)
                .divide(targetAmount, 1, RoundingMode.HALF_UP)
                .max(BigDecimal.ZERO);
    }

    private void addHeaderCell(PdfPTable table, String text, Font font, Color bg) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(bg);
        cell.setHorizontalAlignment(Element.ALIGN_CENTER);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setPadding(6);
        table.addCell(cell);
    }

    private void addKpiCell(PdfPTable table, String text, Font font) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setHorizontalAlignment(Element.ALIGN_CENTER);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setPadding(10);
        cell.setBackgroundColor(KPI_SURFACE);
        table.addCell(cell);
    }

    private String formatAmount(BigDecimal amount, boolean hasDecimals) {
        if (amount == null) {
            return hasDecimals ? "0.00" : "0";
        }
        DecimalFormat fmt = new DecimalFormat(hasDecimals ? "#,##0.00" : "#,##0", US_SYMBOLS);
        return fmt.format(amount);
    }
}
