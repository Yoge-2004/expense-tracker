package com.example.expensetracker.domain.expense.service.transfer.pdf;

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
import org.openpdf.text.Chunk;
import org.openpdf.text.Document;
import org.openpdf.text.Element;
import org.openpdf.text.Font;
import org.openpdf.text.FontFactory;
import org.openpdf.text.PageSize;
import org.openpdf.text.Phrase;
import org.openpdf.text.Rectangle;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfWriter;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.EMERALD;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.GOLD;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.HAIRLINE;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.OBSIDIAN;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.PETROL;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.SLATE_DARK;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.SLATE_MUTED;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.SURFACE_ALT;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addCategoryVectorBars;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addHeaderBanner;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addKpiCard;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addLedgerCell;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addLedgerHeader;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addSectionHeading;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addSpacerCell;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.addTotalsFooter;
import static com.example.expensetracker.domain.expense.service.transfer.pdf.ExpensePdfLayoutHelper.formatAmount;

/**
 * Private-Banking Editorial OpenPDF Expense Statement Generator.
 */
@Slf4j
@Component
public class ExpensePdfReportGenerator implements CurrencyAwareDocumentExporter<User, List<Expense>> {

    private static final Comparator<Expense> EXPENSE_LEDGER_COMPARATOR = Comparator
            .comparing(Expense::getExpenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Expense::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private final Clock clock;

    @Autowired
    public ExpensePdfReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public ExpensePdfReportGenerator() {
        this(Clock.systemUTC());
    }

    ExpensePdfReportGenerator(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public String getFormat() {
        return "PDF";
    }

    @Override
    public byte[] export(User user, String preferredCurrency, List<Expense> rawExpenses) {
        return generate(user, preferredCurrency, rawExpenses);
    }

    /** Constructs or generates generate. */
    public byte[] generate(User user, String preferredCurrency, List<Expense> rawExpenses) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        return generate(user, preferredCurrency, rawExpenses, curr, CurrencyFormats.pdfSymbol(curr));
    }

    public byte[] generate(User user, String preferredCurrency, List<Expense> rawExpenses,
                           CurrencyFormats.Metadata curr, String pdfSym) {
        CurrencyFormats.Metadata resolvedCurr = curr != null
                ? curr
                : CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);
        String resolvedPdfSym = pdfSym != null ? pdfSym : CurrencyFormats.pdfSymbol(resolvedCurr);

        List<Expense> expenses = rawExpenses == null ? new ArrayList<>()
                : new ArrayList<>(rawExpenses.stream().filter(Objects::nonNull).toList());
        expenses.sort(EXPENSE_LEDGER_COMPARATOR);

        BigDecimal total = BigDecimal.ZERO;
        BigDecimal recurringTotal = BigDecimal.ZERO;
        Map<String, BigDecimal> catTotals = new LinkedHashMap<>();
        Map<String, Integer> catCounts = new LinkedHashMap<>();
        for (Expense exp : expenses) {
            BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
            total = total.add(amt);
            if (exp.isRecurring()) {
                recurringTotal = recurringTotal.add(amt);
            }
            String cat = resolveCategory(exp);
            catTotals.merge(cat, amt, BigDecimal::add);
            catCounts.merge(cat, 1, Integer::sum);
        }

        List<Map.Entry<String, BigDecimal>> sortedCats = catTotals.entrySet().stream()
                .sorted(Map.Entry.<String, BigDecimal>comparingByValue(Comparator.reverseOrder())
                        .thenComparing(Map.Entry::getKey))
                .toList();

        BigDecimal avg = expenses.isEmpty() ? BigDecimal.ZERO
                : total.divide(BigDecimal.valueOf(expenses.size()), 2, RoundingMode.HALF_UP);
        double recurPct = total.compareTo(BigDecimal.ZERO) > 0
                ? recurringTotal.multiply(BigDecimal.valueOf(100)).divide(total, 1, RoundingMode.HALF_UP).doubleValue()
                : 0.0;

        String generatedDate = LocalDate.now(clock).format(DateTimeFormatter.ISO_DATE);
        Document document = new Document(PageSize.A4, 36, 36, 36, 46);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter writer = PdfWriter.getInstance(document, out);
            writer.setPageEvent(new ExpensePdfLayoutHelper.StatementPageFooter(generatedDate));
            document.open();

            addHeaderBanner(document, user, resolvedCurr, resolvedPdfSym, generatedDate);
            document.add(buildKpiStrip(resolvedCurr, resolvedPdfSym, expenses.size(), total, avg, recurringTotal, recurPct));

            if (!sortedCats.isEmpty()) {
                addSectionHeading(document, "CATEGORY ALLOCATION", "Proportional breakdown of top spending drivers");
                addCategoryVectorBars(document, sortedCats, catCounts, total, resolvedCurr, resolvedPdfSym);
            }

            addSectionHeading(document, "ITEMIZED EXPENSE LEDGER", "Chronological audit trail of recorded disbursements");
            document.add(buildLedgerTable(expenses, total, resolvedCurr, resolvedPdfSym));
            document.close();
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to generate expense PDF for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error generating PDF expense statement", e);
        } finally {
            if (document.isOpen()) {
                document.close();
            }
        }
    }

    private PdfPTable buildKpiStrip(CurrencyFormats.Metadata curr, String pdfSym, int count,
                                    BigDecimal total, BigDecimal avg, BigDecimal recurringTotal, double recurPct) {
        PdfPTable kpiStrip = new PdfPTable(7);
        kpiStrip.setWidthPercentage(100);
        kpiStrip.setWidths(new float[]{23.5f, 2f, 23.5f, 2f, 23.5f, 2f, 23.5f});
        addKpiCard(kpiStrip, "TOTAL OUTFLOW", pdfSym + " " + formatAmount(total, curr.decimals()), "Period debit volume", GOLD);
        addSpacerCell(kpiStrip);
        addKpiCard(kpiStrip, "TRANSACTIONS", String.valueOf(count), "Verified ledger entries", PETROL);
        addSpacerCell(kpiStrip);
        addKpiCard(kpiStrip, "AVERAGE DEBIT", pdfSym + " " + formatAmount(avg, curr.decimals()), "Mean ticket size", SLATE_DARK);
        addSpacerCell(kpiStrip);
        addKpiCard(kpiStrip, "RECURRING SHARE", String.format(Locale.US, "%.1f%%", recurPct),
                pdfSym + " " + formatAmount(recurringTotal, curr.decimals()) + " fixed", EMERALD);
        return kpiStrip;
    }

    private PdfPTable buildLedgerTable(List<Expense> expenses, BigDecimal total,
                                       CurrencyFormats.Metadata curr, String pdfSym) {
        PdfPTable table = new PdfPTable(4);
        table.setWidthPercentage(100);
        table.setWidths(new float[]{16f, 21f, 41f, 22f});
        table.setHeaderRows(1);

        Font hdrFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, Color.WHITE);
        addLedgerHeader(table, "DATE", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(table, "CATEGORY", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(table, "DESCRIPTION", hdrFont, Element.ALIGN_LEFT);
        addLedgerHeader(table, "AMOUNT (" + pdfSym + ")", hdrFont, Element.ALIGN_RIGHT);

        Font dataFont = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, OBSIDIAN);
        Font amtFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, OBSIDIAN);
        Font dateFont = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_MUTED);
        Font tagFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 6.8f, EMERALD);

        if (expenses.isEmpty()) {
            PdfPCell emptyCell = new PdfPCell(new Phrase("No expense records found in this ledger.", dateFont));
            emptyCell.setColspan(4);
            emptyCell.setHorizontalAlignment(Element.ALIGN_CENTER);
            emptyCell.setPadding(12);
            emptyCell.setBackgroundColor(SURFACE_ALT);
            emptyCell.setBorder(Rectangle.BOTTOM);
            emptyCell.setBorderColorBottom(HAIRLINE);
            table.addCell(emptyCell);
        } else {
            int idx = 0;
            for (Expense exp : expenses) {
                Color bg = (idx++ % 2 == 1) ? SURFACE_ALT : Color.WHITE;
                addLedgerCell(table, new Phrase(exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "—", dateFont), bg, Element.ALIGN_LEFT);
                addLedgerCell(table, new Phrase(resolveCategory(exp), dataFont), bg, Element.ALIGN_LEFT);
                Phrase descPhrase = new Phrase();
                String desc = (exp.getDescription() != null && !exp.getDescription().isBlank()) ? exp.getDescription() : "—";
                descPhrase.add(new Chunk(desc, dataFont));
                if (exp.isRecurring()) {
                    descPhrase.add(new Chunk("  ·  RECURRING", tagFont));
                }
                addLedgerCell(table, descPhrase, bg, Element.ALIGN_LEFT);
                BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
                addLedgerCell(table, new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), amtFont), bg, Element.ALIGN_RIGHT);
            }
        }

        addTotalsFooter(table, expenses.size(), total, curr, pdfSym);
        return table;
    }

    private static String resolveCategory(Expense exp) {
        return (exp.getCategory() != null && exp.getCategory().getName() != null && !exp.getCategory().getName().isBlank())
                ? exp.getCategory().getName() : "Uncategorized";
    }
}
