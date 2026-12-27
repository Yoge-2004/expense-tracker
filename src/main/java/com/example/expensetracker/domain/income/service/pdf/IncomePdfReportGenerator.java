package com.example.expensetracker.domain.income.service.pdf;

import static com.example.expensetracker.domain.income.service.pdf.IncomePdfCellPrimitives.*;
import static com.example.expensetracker.domain.income.service.pdf.IncomePdfLayoutHelper.*;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.openpdf.text.Document;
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

/**
 * Private-banking editorial OpenPDF report generator producing executive income ledger statements.
 * Delegates financial aggregation to {@link IncomePdfSummary}, section layout to
 * {@link IncomePdfLayoutHelper}, and cell/footer primitives to {@link IncomePdfCellPrimitives} (SRP, &lt;= 250 LOC).
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class IncomePdfReportGenerator implements CurrencyAwareDocumentExporter<User, List<Income>> {

    private static final DateTimeFormatter HERO_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private final Clock clock;

    @Autowired
    public IncomePdfReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public IncomePdfReportGenerator() {
        this(Clock.systemUTC());
    }

    IncomePdfReportGenerator(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public String getFormat() {
        return "PDF";
    }

    @Override
    public byte[] export(User user, String preferredCurrency, List<Income> rawIncomes) {
        return generate(user, preferredCurrency, rawIncomes);
    }

    /** Generates a styled PDF income statement using the resolved user/request currency. */
    public byte[] generate(User user, String preferredCurrency, List<Income> rawIncomes) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        return generate(user, preferredCurrency, rawIncomes, curr, CurrencyFormats.pdfSymbol(curr));
    }

    /** Generates a styled PDF income statement with explicit currency metadata and PDF symbol. */
    public byte[] generate(User user, String preferredCurrency, List<Income> rawIncomes,
                           CurrencyFormats.Metadata curr, String pdfSym) {
        CurrencyFormats.Metadata resolvedCurr = curr != null
                ? curr
                : CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);
        String resolvedPdfSym = pdfSym != null ? pdfSym : CurrencyFormats.pdfSymbol(resolvedCurr);
        IncomePdfSummary summary = IncomePdfSummary.compute(rawIncomes);
        String formattedDate = LocalDate.now(clock).format(HERO_DATE_FMT);

        log.debug("Generating income PDF statement: userId={}, entries={}, currency={}",
                user != null ? user.getId() : "unknown", summary.sortedIncomes().size(), resolvedCurr.code());

        Document document = new Document(PageSize.A4, 30, 30, 30, 46);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter writer = PdfWriter.getInstance(document, out);
            writer.setPageEvent(new IncomePageFooter(formattedDate));
            document.open();

            addPdfHeaderBanner(document, user, resolvedCurr, resolvedPdfSym, formattedDate);
            addKpiStrip(document, resolvedPdfSym, resolvedCurr, summary);
            if (!summary.srcTotals().isEmpty() && summary.earnedTotal().compareTo(BigDecimal.ZERO) > 0) {
                addSourceMixSection(document, summary, resolvedPdfSym, resolvedCurr);
            }
            addLedgerSection(document, summary, resolvedCurr, resolvedPdfSym);

            document.close();
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export incomes to PDF for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error exporting incomes to PDF", e);
        } finally {
            if (document.isOpen()) {
                document.close();
            }
        }
    }

    private void addLedgerSection(Document document, IncomePdfSummary summary,
                                  CurrencyFormats.Metadata resolvedCurr, String resolvedPdfSym) throws Exception {
        document.add(new Paragraph("INCOME STREAMS & CREDITS AUDIT TRAIL",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN)));
        Paragraph secSub = new Paragraph(
                "Itemized chronological record of revenue, salary, reimbursements, and excluded custody safekeeping.",
                FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        secSub.setSpacingAfter(6f);
        document.add(secSub);

        PdfPTable table = new PdfPTable(5);
        table.setWidthPercentage(100);
        table.setWidths(new float[]{14f, 20f, 14f, 32f, 20f});
        table.setHeaderRows(1);

        Font headerFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, Color.WHITE);
        addHeaderCell(table, "Date", headerFont, Element.ALIGN_CENTER);
        addHeaderCell(table, "Source", headerFont, Element.ALIGN_LEFT);
        addHeaderCell(table, "Kind", headerFont, Element.ALIGN_CENTER);
        addHeaderCell(table, "Description", headerFont, Element.ALIGN_LEFT);
        addHeaderCell(table, "Amount (" + resolvedPdfSym + ")", headerFont, Element.ALIGN_RIGHT);

        Font dataFont = FontFactory.getFont(FontFactory.HELVETICA, 8.2f, OBSIDIAN);
        Font earnedAmtFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, EMERALD_DARK);
        Font custodyFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, AMBER_DARK);
        Font reimbFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, INDIGO);
        Font dateFont = FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_DATE);

        int rowIdx = 0;
        for (Income inc : summary.sortedIncomes()) {
            IncomeKind kind = IncomeRules.effectiveKind(inc);
            boolean isCustody = kind == IncomeKind.CUSTODY;
            boolean isReimb = kind == IncomeKind.REIMBURSEMENT;
            Color rowBg = isCustody ? AMBER_SURFACE : ((rowIdx % 2 == 1) ? SURFACE_ALT : Color.WHITE);
            rowIdx++;

            addLedgerCell(table, inc.getIncomeDate() != null ? inc.getIncomeDate().toString() : "—",
                    dateFont, rowBg, Element.ALIGN_CENTER);
            String srcName = (inc.getSource() != null && !inc.getSource().isBlank()) ? inc.getSource() : "General Inflow";
            addLedgerCell(table, srcName, dataFont, rowBg, Element.ALIGN_LEFT);

            String kindTag = isCustody ? "CUSTODY" : (isReimb ? "OFFSET" : "EARNED");
            Font kindFont = isCustody ? custodyFont : (isReimb ? reimbFont : earnedAmtFont);
            addLedgerCell(table, kindTag, kindFont, rowBg, Element.ALIGN_CENTER);

            String desc = (inc.getDescription() != null && !inc.getDescription().isBlank()) ? inc.getDescription() : "—";
            if (Boolean.TRUE.equals(inc.getIsRecurring())) {
                desc += " [Recurring]";
            }
            addLedgerCell(table, desc, dataFont, rowBg, Element.ALIGN_LEFT);

            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            addLedgerCell(table, resolvedPdfSym + " " + formatAmount(amt, resolvedCurr.decimals()),
                    kindFont, rowBg, Element.ALIGN_RIGHT);
        }

        if (summary.sortedIncomes().isEmpty()) {
            PdfPCell emptyCell = new PdfPCell(new Phrase("No income records found in this ledger.", dateFont));
            emptyCell.setColspan(5);
            emptyCell.setHorizontalAlignment(Element.ALIGN_CENTER);
            emptyCell.setPadding(14);
            emptyCell.setBackgroundColor(SURFACE_ALT);
            emptyCell.setBorder(Rectangle.BOTTOM);
            emptyCell.setBorderColorBottom(HAIRLINE);
            table.addCell(emptyCell);
        } else {
            addSummaryTotalRow(table, "TOTAL EARNED INFLOW (" + resolvedPdfSym + ")",
                    resolvedPdfSym + " " + formatAmount(summary.earnedTotal(), resolvedCurr.decimals()),
                    SURFACE_TOTAL, OBSIDIAN, EMERALD_DARK);
            if (summary.custodyTotal().compareTo(BigDecimal.ZERO) > 0) {
                addSummaryTotalRow(table, "CUSTODY / SAFEKEEPING EXCLUDED (" + resolvedPdfSym + ")",
                        resolvedPdfSym + " " + formatAmount(summary.custodyTotal(), resolvedCurr.decimals()),
                        AMBER_SURFACE, AMBER_DARK, AMBER_DARK);
            }
        }
        document.add(table);
    }
}
