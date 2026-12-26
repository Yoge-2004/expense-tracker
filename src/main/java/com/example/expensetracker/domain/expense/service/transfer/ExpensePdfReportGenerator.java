package com.example.expensetracker.domain.expense.service.transfer;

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
import org.openpdf.text.Chunk;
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

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Private-Banking Editorial OpenPDF Expense Statement Generator:
 *  - Restrained Obsidian Navy (#0F172A) + Champagne Gold (#C79A3E) + Slate palette
 *  - Floating spaced 4-card KPI strip with hairline borders & top gold/slate accents
 *  - Crisp native vector horizontal bar chart for Top Category Allocation
 *  - Borderless-vertical editorial ledger with repeating headers & running page footer
 */
@Slf4j
@Component
public class ExpensePdfReportGenerator implements CurrencyAwareDocumentExporter<User, List<Expense>> {

    private static final Color OBSIDIAN     = new Color(15, 23, 42);    // #0F172A
    private static final Color SLATE_DARK   = new Color(30, 41, 59);    // #1E293B
    private static final Color SLATE_MUTED  = new Color(100, 116, 139); // #64748B
    private static final Color SLATE_LIGHT  = new Color(148, 163, 184); // #94A3B8
    private static final Color GOLD         = new Color(199, 154, 62);  // #C79A3E
    private static final Color PETROL       = new Color(30, 58, 95);    // #1E3A5F
    private static final Color EMERALD      = new Color(15, 118, 110);  // #0F766E
    private static final Color SURFACE_ALT  = new Color(248, 250, 252); // #F8FAFC
    private static final Color HAIRLINE     = new Color(226, 232, 240); // #E2E8F0
    private static final Color BAR_TRACK    = new Color(241, 245, 249); // #F1F5F9
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);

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
        String pdfSym = CurrencyFormats.pdfSymbol(curr);
        return generate(user, preferredCurrency, rawExpenses, curr, pdfSym);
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
            String cat = (exp.getCategory() != null && exp.getCategory().getName() != null
                    && !exp.getCategory().getName().isBlank())
                    ? exp.getCategory().getName() : "Uncategorized";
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
            writer.setPageEvent(new StatementPageFooter(generatedDate));
            document.open();

            // 1. Private-Banking Obsidian & Champagne Banner
            addHeaderBanner(document, user, resolvedCurr, resolvedPdfSym, generatedDate);

            // 2. Floating Spaced 4-Card KPI Strip (7 columns with 3 gutters)
            PdfPTable kpiStrip = new PdfPTable(7);
            kpiStrip.setWidthPercentage(100);
            kpiStrip.setWidths(new float[]{23.5f, 2f, 23.5f, 2f, 23.5f, 2f, 23.5f});
            addKpiCard(kpiStrip, "TOTAL OUTFLOW", resolvedPdfSym + " " + formatAmount(total, resolvedCurr.decimals()),
                    "Period debit volume", GOLD);
            addSpacerCell(kpiStrip);
            addKpiCard(kpiStrip, "TRANSACTIONS", String.valueOf(expenses.size()), "Verified ledger entries", PETROL);
            addSpacerCell(kpiStrip);
            addKpiCard(kpiStrip, "AVERAGE DEBIT", resolvedPdfSym + " " + formatAmount(avg, resolvedCurr.decimals()),
                    "Mean ticket size", SLATE_DARK);
            addSpacerCell(kpiStrip);
            addKpiCard(kpiStrip, "RECURRING SHARE", String.format(Locale.US, "%.1f%%", recurPct),
                    resolvedPdfSym + " " + formatAmount(recurringTotal, resolvedCurr.decimals()) + " fixed", EMERALD);
            document.add(kpiStrip);

            // 3. Visual Category Allocation Vector Bar Chart
            if (!sortedCats.isEmpty()) {
                addSectionHeading(document, "CATEGORY ALLOCATION", "Proportional breakdown of top spending drivers");
                addCategoryVectorBars(document, sortedCats, catCounts, total, resolvedCurr, resolvedPdfSym);
            }

            // 4. Editorial Itemized Ledger Table (hairline horizontal rules, repeating headers)
            addSectionHeading(document, "ITEMIZED EXPENSE LEDGER", "Chronological audit trail of recorded disbursements");

            PdfPTable table = new PdfPTable(4);
            table.setWidthPercentage(100);
            table.setWidths(new float[]{16f, 21f, 41f, 22f});
            table.setHeaderRows(1);

            Font hdrFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, Color.WHITE);
            addLedgerHeader(table, "DATE", hdrFont, Element.ALIGN_LEFT);
            addLedgerHeader(table, "CATEGORY", hdrFont, Element.ALIGN_LEFT);
            addLedgerHeader(table, "DESCRIPTION", hdrFont, Element.ALIGN_LEFT);
            addLedgerHeader(table, "AMOUNT (" + resolvedPdfSym + ")", hdrFont, Element.ALIGN_RIGHT);

            Font dataFont = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, OBSIDIAN);
            Font amtFont  = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, OBSIDIAN);
            Font dateFont = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_MUTED);
            Font tagFont  = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 6.8f, EMERALD);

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

                    addLedgerCell(table, new Phrase(
                            exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "—", dateFont),
                            bg, Element.ALIGN_LEFT);
                    String cat = (exp.getCategory() != null && exp.getCategory().getName() != null
                            && !exp.getCategory().getName().isBlank())
                            ? exp.getCategory().getName() : "Uncategorized";
                    addLedgerCell(table, new Phrase(cat, dataFont), bg, Element.ALIGN_LEFT);

                    Phrase descPhrase = new Phrase();
                    String desc = (exp.getDescription() != null && !exp.getDescription().isBlank())
                            ? exp.getDescription() : "—";
                    descPhrase.add(new Chunk(desc, dataFont));
                    if (exp.isRecurring()) {
                        descPhrase.add(new Chunk("  ·  RECURRING", tagFont));
                    }
                    addLedgerCell(table, descPhrase, bg, Element.ALIGN_LEFT);

                    BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
                    addLedgerCell(table, new Phrase(
                            resolvedPdfSym + " " + formatAmount(amt, resolvedCurr.decimals()), amtFont),
                            bg, Element.ALIGN_RIGHT);
                }
            }

            // Editorial Totals Footer Row
            Font totFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, Color.WHITE);
            PdfPCell totLbl = new PdfPCell(new Phrase("TOTAL OUTFLOW (" + expenses.size() + " ITEMS)", totFont));
            totLbl.setColspan(3);
            totLbl.setBackgroundColor(OBSIDIAN);
            totLbl.setBorder(Rectangle.TOP);
            totLbl.setBorderColorTop(GOLD);
            totLbl.setBorderWidthTop(1.5f);
            totLbl.setPaddingTop(9);
            totLbl.setPaddingBottom(9);
            totLbl.setPaddingLeft(10);
            totLbl.setHorizontalAlignment(Element.ALIGN_RIGHT);
            table.addCell(totLbl);

            PdfPCell totVal = new PdfPCell(new Phrase(
                    resolvedPdfSym + " " + formatAmount(total, resolvedCurr.decimals()), totFont));
            totVal.setBackgroundColor(OBSIDIAN);
            totVal.setBorder(Rectangle.TOP);
            totVal.setBorderColorTop(GOLD);
            totVal.setBorderWidthTop(1.5f);
            totVal.setPaddingTop(9);
            totVal.setPaddingBottom(9);
            totVal.setPaddingRight(10);
            totVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
            table.addCell(totVal);

            document.add(table);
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

    private void addHeaderBanner(Document doc, User user, CurrencyFormats.Metadata curr,
                                 String pdfSym, String generatedDate) throws DocumentException {
        PdfPTable banner = new PdfPTable(2);
        banner.setWidthPercentage(100);
        banner.setWidths(new float[]{68f, 32f});

        PdfPCell left = new PdfPCell();
        left.setBackgroundColor(OBSIDIAN);
        left.setBorder(Rectangle.BOTTOM);
        left.setBorderColorBottom(GOLD);
        left.setBorderWidthBottom(2.2f);
        left.setPadding(16);
        left.addElement(new Paragraph("EXPENSETRACKER PRO", FontFactory.getFont(FontFactory.HELVETICA_BOLD, 15f, Color.WHITE)));
        Paragraph sub = new Paragraph("EXECUTIVE OUTFLOW STATEMENT", FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, GOLD));
        sub.setSpacingBefore(2f);
        left.addElement(sub);
        banner.addCell(left);

        PdfPCell right = new PdfPCell();
        right.setBackgroundColor(OBSIDIAN);
        right.setBorder(Rectangle.BOTTOM);
        right.setBorderColorBottom(GOLD);
        right.setBorderWidthBottom(2.2f);
        right.setPadding(16);
        right.setVerticalAlignment(Element.ALIGN_MIDDLE);
        String owner = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        Paragraph meta1 = new Paragraph(owner, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, Color.WHITE));
        meta1.setAlignment(Element.ALIGN_RIGHT);
        Paragraph meta2 = new Paragraph(curr.code() + " (" + pdfSym + ")  ·  " + generatedDate,
                FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_LIGHT));
        meta2.setAlignment(Element.ALIGN_RIGHT);
        meta2.setSpacingBefore(3f);
        right.addElement(meta1);
        right.addElement(meta2);
        banner.addCell(right);

        banner.setSpacingAfter(14f);
        doc.add(banner);
    }

    private void addKpiCard(PdfPTable table, String label, String value, String sub, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(Color.WHITE);
        cell.setBorderColor(HAIRLINE);
        cell.setBorderWidth(0.7f);
        cell.setBorderWidthTop(2.5f);
        cell.setBorderColorTop(accent);
        cell.setPaddingTop(9);
        cell.setPaddingBottom(9);
        cell.setPaddingLeft(10);
        cell.setPaddingRight(10);

        Paragraph pLbl = new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 6.8f, SLATE_MUTED));
        Paragraph pVal = new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12f, OBSIDIAN));
        pVal.setSpacingBefore(4f);
        Paragraph pSub = new Paragraph(sub, FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_MUTED));
        pSub.setSpacingBefore(2f);

        cell.addElement(pLbl);
        cell.addElement(pVal);
        cell.addElement(pSub);
        table.addCell(cell);
    }

    private void addSpacerCell(PdfPTable table) {
        PdfPCell sp = new PdfPCell();
        sp.setBorder(Rectangle.NO_BORDER);
        table.addCell(sp);
    }

    private void addSectionHeading(Document doc, String title, String subtitle) throws DocumentException {
        Paragraph p = new Paragraph(title, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN));
        p.setSpacingBefore(14f);
        doc.add(p);
        Paragraph s = new Paragraph(subtitle, FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        s.setSpacingAfter(7f);
        doc.add(s);
    }

    private void addCategoryVectorBars(Document doc, List<Map.Entry<String, BigDecimal>> sortedCats,
                                       Map<String, Integer> counts, BigDecimal total,
                                       CurrencyFormats.Metadata curr, String pdfSym) throws DocumentException {
        PdfPTable box = new PdfPTable(4);
        box.setWidthPercentage(100);
        box.setWidths(new float[]{22f, 44f, 18f, 16f});

        Font catFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, OBSIDIAN);
        Font valFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, OBSIDIAN);
        Font pctFont = FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED);

        BigDecimal maxAmt = sortedCats.getFirst().getValue().max(BigDecimal.ONE);
        int limit = Math.min(sortedCats.size(), 7);
        for (int i = 0; i < limit; i++) {
            Map.Entry<String, BigDecimal> entry = sortedCats.get(i);
            String cat = entry.getKey();
            BigDecimal amt = entry.getValue();
            double share = total.compareTo(BigDecimal.ZERO) > 0
                    ? amt.multiply(BigDecimal.valueOf(100)).divide(total, 1, RoundingMode.HALF_UP).doubleValue() : 0.0;
            float fillRatio = Math.max(0.03f, Math.min(1f, amt.divide(maxAmt, 4, RoundingMode.HALF_UP).floatValue()));

            PdfPCell cName = new PdfPCell(new Phrase(cat, catFont));
            cName.setBorder(Rectangle.BOTTOM);
            cName.setBorderColorBottom(HAIRLINE);
            cName.setPadding(6);
            cName.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cName);

            // Proportional vector bar drawn with nested 2-cell progress track
            PdfPTable bar = new PdfPTable(2);
            bar.setWidthPercentage(100);
            float filledW = Math.max(2f, fillRatio * 100f);
            float emptyW = Math.max(0.1f, 100f - filledW);
            bar.setWidths(new float[]{filledW, emptyW});
            PdfPCell bFill = new PdfPCell();
            bFill.setBackgroundColor(i == 0 ? GOLD : PETROL);
            bFill.setFixedHeight(8f);
            bFill.setBorder(Rectangle.NO_BORDER);
            PdfPCell bEmpty = new PdfPCell();
            bEmpty.setBackgroundColor(BAR_TRACK);
            bEmpty.setFixedHeight(8f);
            bEmpty.setBorder(Rectangle.NO_BORDER);
            bar.addCell(bFill);
            bar.addCell(bEmpty);

            PdfPCell cBar = new PdfPCell(bar);
            cBar.setBorder(Rectangle.BOTTOM);
            cBar.setBorderColorBottom(HAIRLINE);
            cBar.setPaddingTop(8);
            cBar.setPaddingBottom(8);
            cBar.setPaddingLeft(6);
            cBar.setPaddingRight(10);
            cBar.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cBar);

            PdfPCell cVal = new PdfPCell(new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), valFont));
            cVal.setBorder(Rectangle.BOTTOM);
            cVal.setBorderColorBottom(HAIRLINE);
            cVal.setPadding(6);
            cVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
            cVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cVal);

            int cnt = counts.getOrDefault(cat, 0);
            PdfPCell cPct = new PdfPCell(new Phrase(String.format(Locale.US, "%.1f%% (%d)", share, cnt), pctFont));
            cPct.setBorder(Rectangle.BOTTOM);
            cPct.setBorderColorBottom(HAIRLINE);
            cPct.setPadding(6);
            cPct.setHorizontalAlignment(Element.ALIGN_RIGHT);
            cPct.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cPct);
        }
        doc.add(box);
    }

    private void addLedgerHeader(PdfPTable table, String text, Font font, int align) {
        PdfPCell c = new PdfPCell(new Phrase(text, font));
        c.setBackgroundColor(OBSIDIAN);
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderColorBottom(GOLD);
        c.setBorderWidthBottom(1.5f);
        c.setPaddingTop(8);
        c.setPaddingBottom(8);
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
        c.setPaddingTop(7);
        c.setPaddingBottom(7);
        c.setPaddingLeft(8);
        c.setPaddingRight(8);
        c.setHorizontalAlignment(align);
        c.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(c);
    }

    private static String formatAmount(BigDecimal value, boolean decimals) {
        DecimalFormat df = new DecimalFormat(decimals ? "#,##0.00" : "#,##0", US_SYMBOLS);
        return df.format(value != null ? value : BigDecimal.ZERO);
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
                    new Phrase("ExpenseTracker PRO  ·  Confidential Private Financial Statement  ·  " + generatedDate, footerFont),
                    left, y, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT,
                    new Phrase("Page " + writer.getPageNumber(), footerFont),
                    right, y, 0);
        }
    }
}
