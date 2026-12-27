package com.example.expensetracker.domain.report.service.statement.pdf;

import java.awt.Color;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.openpdf.text.Document;
import org.openpdf.text.DocumentException;
import org.openpdf.text.Element;
import org.openpdf.text.Font;
import org.openpdf.text.FontFactory;
import org.openpdf.text.Paragraph;
import org.openpdf.text.Phrase;
import org.openpdf.text.Rectangle;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;

import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.EMERALD;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.GOLD;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.HAIRLINE;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.HUNDRED;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.OBSIDIAN;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.PETROL;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.SLATE_DATE;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.SLATE_MUTED;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.SURFACE_ALT;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.VIOLET;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.addLedgerCell;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.addLedgerHeader;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.addSectionHeading;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.calculateGoalProgress;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.createProgressBarCell;
import static com.example.expensetracker.domain.report.service.statement.pdf.FinancialStatementPdfLayoutSupport.formatAmount;

/**
 * Detail section renderers (category allocation bars, recent expenditures ledger,
 * and savings goal vault table) extracted from {@link FinancialStatementPdfGenerator} (SRP).
 */
final class FinancialStatementPdfSections {

    static final int MAX_RECENT_EXPENSES = 10;
    private static final int MAX_CATEGORY_BARS = 6;

    private FinancialStatementPdfSections() {
    }

    static void addCategoryAllocationSection(Document doc, List<Expense> expenses,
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

            box.addCell(bottomRuleCell(new Phrase(cat, nameFont), Element.ALIGN_LEFT));
            box.addCell(createProgressBarCell(fillPct, i == 0 ? GOLD : PETROL));
            box.addCell(bottomRuleCell(
                    new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), valFont), Element.ALIGN_RIGHT));
            int cnt = catCounts.getOrDefault(cat, 0);
            box.addCell(bottomRuleCell(
                    new Phrase(String.format(Locale.US, "%.1f%% (%d)", share, cnt), pctFont), Element.ALIGN_RIGHT));
        }

        doc.add(box);
        addSpacer(doc, 12f);
    }

    static void addRecentExpensesSection(Document doc, List<Expense> recentExpenses,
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
        addSpacer(doc, 12f);
    }

    static void addSavingsGoalsSection(Document doc, List<SavingsGoal> goals,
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

    static void addSpacer(Document doc, float leading) throws DocumentException {
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(leading);
        doc.add(spacer);
    }

    private static PdfPCell bottomRuleCell(Phrase phrase, int alignment) {
        PdfPCell cell = new PdfPCell(phrase);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(HAIRLINE);
        cell.setPadding(6);
        cell.setHorizontalAlignment(alignment);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        return cell;
    }
}
