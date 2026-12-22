package com.example.expensetracker.domain.income.service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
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

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Dedicated OpenPDF report generator producing executive income ledger PDF statements.
 * Satisfies Single Responsibility Principle (SRP) by isolating document rendering from export coordination.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class IncomePdfReportGenerator implements CurrencyAwareDocumentExporter<User, List<Income>> {

    private static final Color OBSIDIAN = new Color(15, 23, 42);
    private static final Color EMERALD_ACCENT = new Color(16, 185, 129);
    private static final Color EMERALD_DARK = new Color(5, 150, 105);
    private static final Color INDIGO_ACCENT = new Color(79, 70, 229);
    private static final Color AMBER_ACCENT = new Color(217, 119, 6);
    private static final Color BLUE_ACCENT = new Color(37, 99, 235);
    private static final Color SLATE_MUTED = new Color(100, 116, 139);
    private static final Color SLATE_DATE = new Color(71, 85, 105);
    private static final Color SLATE_LIGHT = new Color(148, 163, 184);
    private static final Color SURFACE_ALT = new Color(248, 250, 252);
    private static final Color SURFACE_TOTAL = new Color(241, 245, 249);
    private static final Color BORDER_LIGHT = new Color(226, 232, 240);
    private static final Color BORDER_TOTAL = new Color(203, 213, 225);
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);

    private static final Comparator<Income> INCOME_LEDGER_COMPARATOR = Comparator
            .comparing(Income::getIncomeDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Income::getId, Comparator.nullsLast(Comparator.reverseOrder()));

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

    public byte[] generate(User user, String preferredCurrency, List<Income> rawIncomes) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        String pdfSym = CurrencyFormats.pdfSymbol(curr);
        return generate(user, preferredCurrency, rawIncomes, curr, pdfSym);
    }

    public byte[] generate(User user, String preferredCurrency, List<Income> rawIncomes,
                           CurrencyFormats.Metadata curr, String pdfSym) {
        CurrencyFormats.Metadata resolvedCurr = curr != null
                ? curr
                : CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);
        String resolvedPdfSym = pdfSym != null ? pdfSym : CurrencyFormats.pdfSymbol(resolvedCurr);

        List<Income> incomes = rawIncomes == null ? new ArrayList<>()
                : new ArrayList<>(rawIncomes.stream().filter(Objects::nonNull).toList());
        incomes.sort(INCOME_LEDGER_COMPARATOR);

        BigDecimal total = BigDecimal.ZERO;
        Map<String, BigDecimal> srcTotals = new HashMap<>();
        for (Income inc : incomes) {
            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            total = total.add(amt);
            String src = (inc.getSource() != null && !inc.getSource().isBlank()) ? inc.getSource() : "General Inflow";
            srcTotals.merge(src, amt, BigDecimal::add);
        }

        String topSrcName = "None";
        BigDecimal topSrcAmt = BigDecimal.ZERO;
        for (Map.Entry<String, BigDecimal> entry : srcTotals.entrySet()) {
            int cmp = entry.getValue().compareTo(topSrcAmt);
            if (cmp > 0 || (cmp == 0 && entry.getValue().compareTo(BigDecimal.ZERO) > 0
                    && entry.getKey().compareTo(topSrcName) < 0)) {
                topSrcAmt = entry.getValue();
                topSrcName = entry.getKey();
            }
        }

        BigDecimal avg = incomes.isEmpty() ? BigDecimal.ZERO
                : total.divide(BigDecimal.valueOf(incomes.size()), 2, RoundingMode.HALF_UP);

        LocalDate generatedDate = LocalDate.now(clock);
        Document document = new Document(PageSize.A4, 28, 28, 30, 30);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter.getInstance(document, out);
            document.open();

            // 1. Executive Slate & Emerald Banner
            addPdfHeaderBanner(document, "Executive Inflow & Income Streams Statement",
                    EMERALD_ACCENT, user, resolvedCurr, resolvedPdfSym, generatedDate);

            // 2. Executive KPI Summary Cards
            PdfPTable kpiTable = new PdfPTable(4);
            kpiTable.setWidthPercentage(100);
            kpiTable.setWidths(new float[]{25, 25, 25, 25});
            addPdfKpiCard(kpiTable, "TOTAL INFLOW",
                    resolvedPdfSym + " " + formatAmount(total, resolvedCurr.decimals()), EMERALD_DARK);
            addPdfKpiCard(kpiTable, "TOTAL CREDITS", incomes.size() + " Credits", INDIGO_ACCENT);
            addPdfKpiCard(kpiTable, "AVERAGE CREDIT",
                    resolvedPdfSym + " " + formatAmount(avg, resolvedCurr.decimals()), AMBER_ACCENT);
            addPdfKpiCard(kpiTable, "TOP SOURCE",
                    topSrcName + (topSrcAmt.compareTo(BigDecimal.ZERO) > 0
                            ? " (" + resolvedPdfSym + " " + formatAmount(topSrcAmt, resolvedCurr.decimals()) + ")" : ""),
                    BLUE_ACCENT);
            document.add(kpiTable);
            document.add(new Paragraph(" "));

            // 3. Section Title
            Paragraph secTitle = new Paragraph("INCOME STREAMS & CREDITS AUDIT TRAIL",
                    FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10f, OBSIDIAN));
            document.add(secTitle);
            Paragraph secSub = new Paragraph(
                    "Itemized chronological record of all logged revenue, salary, and capital inflows.",
                    FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_MUTED));
            document.add(secSub);
            document.add(new Paragraph(" "));

            // 4. Ledger Table
            PdfPTable table = new PdfPTable(4);
            table.setWidthPercentage(100);
            table.setWidths(new float[]{18, 22, 38, 22});
            table.setHeaderRows(1);

            Font headerFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, Color.WHITE);
            addHeaderCell(table, "Date", headerFont, OBSIDIAN);
            addHeaderCell(table, "Source", headerFont, OBSIDIAN);
            addHeaderCell(table, "Description", headerFont, OBSIDIAN);
            addHeaderCell(table, "Amount (" + resolvedPdfSym + ")", headerFont, OBSIDIAN);

            Font dataFont = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, OBSIDIAN);
            Font dataFontBold = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, EMERALD_DARK);
            Font dateFont = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_DATE);

            int rowIdx = 0;
            for (Income inc : incomes) {
                Color rowBg = (rowIdx++ % 2 == 1) ? SURFACE_ALT : Color.WHITE;

                addLedgerCell(table, inc.getIncomeDate() != null ? inc.getIncomeDate().toString() : "-",
                        dateFont, rowBg, Element.ALIGN_CENTER);

                String srcName = (inc.getSource() != null && !inc.getSource().isBlank())
                        ? inc.getSource() : "General Inflow";
                addLedgerCell(table, srcName, dataFont, rowBg, Element.ALIGN_LEFT);

                String desc = (inc.getDescription() != null && !inc.getDescription().isBlank())
                        ? inc.getDescription() : "—";
                if (Boolean.TRUE.equals(inc.getIsRecurring())) {
                    desc += " [Recurring]";
                }
                addLedgerCell(table, desc, dataFont, rowBg, Element.ALIGN_LEFT);

                BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
                addLedgerCell(table, resolvedPdfSym + " " + formatAmount(amt, resolvedCurr.decimals()),
                        dataFontBold, rowBg, Element.ALIGN_RIGHT);
            }

            if (incomes.isEmpty()) {
                PdfPCell emptyCell = new PdfPCell(new Phrase("No income records found in this ledger.", dateFont));
                emptyCell.setColspan(4);
                emptyCell.setHorizontalAlignment(Element.ALIGN_CENTER);
                emptyCell.setPadding(14);
                emptyCell.setBackgroundColor(SURFACE_ALT);
                emptyCell.setBorderColor(BORDER_LIGHT);
                table.addCell(emptyCell);
            } else {
                PdfPCell totalLabel = new PdfPCell(new Phrase("TOTAL REVENUE INFLOWS (" + resolvedPdfSym + "):",
                        FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, OBSIDIAN)));
                totalLabel.setColspan(3);
                totalLabel.setHorizontalAlignment(Element.ALIGN_RIGHT);
                totalLabel.setVerticalAlignment(Element.ALIGN_MIDDLE);
                totalLabel.setBackgroundColor(SURFACE_TOTAL);
                totalLabel.setBorderColor(BORDER_TOTAL);
                totalLabel.setPadding(7);
                table.addCell(totalLabel);

                PdfPCell totalVal = new PdfPCell(new Phrase(
                        resolvedPdfSym + " " + formatAmount(total, resolvedCurr.decimals()),
                        FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, EMERALD_DARK)));
                totalVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
                totalVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
                totalVal.setBackgroundColor(SURFACE_TOTAL);
                totalVal.setBorderColor(BORDER_TOTAL);
                totalVal.setPadding(7);
                table.addCell(totalVal);
            }

            document.add(table);

            // 5. Executive Footer
            addPdfFooterNote(document);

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

    private void addLedgerCell(PdfPTable table, String text, Font font, Color rowBg, int alignment) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(rowBg);
        cell.setBorderColor(BORDER_LIGHT);
        cell.setPadding(6);
        cell.setHorizontalAlignment(alignment);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }

    private void addPdfHeaderBanner(Document doc, String subtitle, Color accentColor, User user,
                                    CurrencyFormats.Metadata curr, String pdfSym,
                                    LocalDate generatedDate) throws DocumentException {
        PdfPTable banner = new PdfPTable(1);
        banner.setWidthPercentage(100);
        PdfPCell bannerCell = new PdfPCell();
        bannerCell.setBackgroundColor(OBSIDIAN);
        bannerCell.setPaddingTop(12);
        bannerCell.setPaddingBottom(12);
        bannerCell.setPaddingLeft(16);
        bannerCell.setPaddingRight(16);
        bannerCell.setBorder(Rectangle.NO_BORDER);

        Paragraph pTitle = new Paragraph("EXPENSETRACKER PRO",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16, Color.WHITE));
        Paragraph pSub = new Paragraph(subtitle,
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10f, accentColor));
        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        Paragraph pMeta = new Paragraph(
                "Account: " + userName + " (" + userEmail + ")  |  Currency: " + curr.code()
                        + " (" + pdfSym + ")  |  Generated: " + generatedDate,
                FontFactory.getFont(FontFactory.HELVETICA, 8.5f, SLATE_LIGHT));

        bannerCell.addElement(pTitle);
        bannerCell.addElement(pSub);
        bannerCell.addElement(pMeta);
        banner.addCell(bannerCell);
        doc.add(banner);

        PdfPTable rule = new PdfPTable(1);
        rule.setWidthPercentage(100);
        PdfPCell ruleCell = new PdfPCell();
        ruleCell.setBackgroundColor(accentColor);
        ruleCell.setFixedHeight(2.5f);
        ruleCell.setBorder(Rectangle.NO_BORDER);
        rule.addCell(ruleCell);
        doc.add(rule);
        doc.add(new Paragraph(" "));
    }

    private void addPdfKpiCard(PdfPTable table, String label, String value, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setPadding(8);
        cell.setBackgroundColor(SURFACE_ALT);
        cell.setBorderColor(BORDER_LIGHT);
        cell.addElement(new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.5f, accent)));
        cell.addElement(new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11f, OBSIDIAN)));
        table.addCell(cell);
    }

    private void addPdfFooterNote(Document doc) throws DocumentException {
        Paragraph footer = new Paragraph(
                "Generated from verified immutable ledger data • ExpenseTracker Pro Financial Systems • Strictly Confidential",
                FontFactory.getFont(FontFactory.HELVETICA_OBLIQUE, 7.5f, SLATE_LIGHT));
        footer.setAlignment(Element.ALIGN_CENTER);
        doc.add(new Paragraph(" "));
        doc.add(footer);
    }

    private void addHeaderCell(PdfPTable table, String text, Font font, Color bg) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(bg);
        cell.setHorizontalAlignment(Element.ALIGN_CENTER);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setPadding(6);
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
