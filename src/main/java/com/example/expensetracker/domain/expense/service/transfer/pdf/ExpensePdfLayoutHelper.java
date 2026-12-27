package com.example.expensetracker.domain.expense.service.transfer.pdf;

import java.awt.Color;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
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
import org.openpdf.text.pdf.ColumnText;
import org.openpdf.text.pdf.PdfContentByte;
import org.openpdf.text.pdf.PdfPCell;
import org.openpdf.text.pdf.PdfPTable;
import org.openpdf.text.pdf.PdfPageEventHelper;
import org.openpdf.text.pdf.PdfWriter;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.user.model.User;

/** Editorial OpenPDF layout primitives, vector bar charts, and page footer for {@link ExpensePdfReportGenerator}. */
final class ExpensePdfLayoutHelper {

    static final Color OBSIDIAN = new Color(15, 23, 42);
    static final Color SLATE_DARK = new Color(30, 41, 59);
    static final Color SLATE_MUTED = new Color(100, 116, 139);
    static final Color SLATE_LIGHT = new Color(148, 163, 184);
    static final Color GOLD = new Color(199, 154, 62);
    static final Color PETROL = new Color(30, 58, 95);
    static final Color EMERALD = new Color(15, 118, 110);
    static final Color SURFACE_ALT = new Color(248, 250, 252);
    static final Color HAIRLINE = new Color(226, 232, 240);
    private static final Color BAR_TRACK = new Color(241, 245, 249);
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);

    private ExpensePdfLayoutHelper() {}

    static void addHeaderBanner(Document doc, User user, CurrencyFormats.Metadata curr,
                                String pdfSym, String generatedDate) throws DocumentException {
        PdfPTable banner = new PdfPTable(2);
        banner.setWidthPercentage(100);
        banner.setWidths(new float[]{68f, 32f});

        PdfPCell left = bannerCell();
        left.addElement(new Paragraph("EXPENSETRACKER PRO", FontFactory.getFont(FontFactory.HELVETICA_BOLD, 15f, Color.WHITE)));
        Paragraph sub = new Paragraph("EXECUTIVE OUTFLOW STATEMENT", FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, GOLD));
        sub.setSpacingBefore(2f);
        left.addElement(sub);
        banner.addCell(left);

        PdfPCell right = bannerCell();
        right.setVerticalAlignment(Element.ALIGN_MIDDLE);
        String owner = user != null && user.getName() != null && !user.getName().isBlank() ? user.getName() : "Account Holder";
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

    private static PdfPCell bannerCell() {
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(OBSIDIAN);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(GOLD);
        cell.setBorderWidthBottom(2.2f);
        cell.setPadding(16);
        return cell;
    }

    static void addKpiCard(PdfPTable table, String label, String value, String sub, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setBackgroundColor(Color.WHITE);
        cell.setBorderColor(HAIRLINE);
        cell.setBorderWidth(0.7f);
        cell.setBorderWidthTop(2.5f);
        cell.setBorderColorTop(accent);
        cell.setPadding(9);
        cell.setPaddingLeft(10);
        cell.setPaddingRight(10);
        Paragraph pVal = new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12f, OBSIDIAN));
        pVal.setSpacingBefore(4f);
        Paragraph pSub = new Paragraph(sub, FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_MUTED));
        pSub.setSpacingBefore(2f);
        cell.addElement(new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 6.8f, SLATE_MUTED)));
        cell.addElement(pVal);
        cell.addElement(pSub);
        table.addCell(cell);
    }

    static void addSpacerCell(PdfPTable table) {
        PdfPCell sp = new PdfPCell();
        sp.setBorder(Rectangle.NO_BORDER);
        table.addCell(sp);
    }

    static void addSectionHeading(Document doc, String title, String subtitle) throws DocumentException {
        Paragraph p = new Paragraph(title, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN));
        p.setSpacingBefore(14f);
        doc.add(p);
        Paragraph s = new Paragraph(subtitle, FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        s.setSpacingAfter(7f);
        doc.add(s);
    }

    static void addCategoryVectorBars(Document doc, List<Map.Entry<String, BigDecimal>> sortedCats,
                                      Map<String, Integer> counts, BigDecimal total,
                                      CurrencyFormats.Metadata curr, String pdfSym) throws DocumentException {
        PdfPTable box = new PdfPTable(4);
        box.setWidthPercentage(100);
        box.setWidths(new float[]{22f, 44f, 18f, 16f});
        Font boldFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8f, OBSIDIAN);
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

            box.addCell(categoryCell(new Phrase(cat, boldFont), Element.ALIGN_LEFT));
            PdfPTable bar = new PdfPTable(2);
            bar.setWidthPercentage(100);
            float filledW = Math.max(2f, fillRatio * 100f);
            bar.setWidths(new float[]{filledW, Math.max(0.1f, 100f - filledW)});
            bar.addCell(barSegment(i == 0 ? GOLD : PETROL));
            bar.addCell(barSegment(BAR_TRACK));

            PdfPCell cBar = new PdfPCell(bar);
            cBar.setBorder(Rectangle.BOTTOM);
            cBar.setBorderColorBottom(HAIRLINE);
            cBar.setPadding(8);
            cBar.setPaddingLeft(6);
            cBar.setPaddingRight(10);
            cBar.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cBar);

            box.addCell(categoryCell(new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), boldFont), Element.ALIGN_RIGHT));
            box.addCell(categoryCell(new Phrase(String.format(Locale.US, "%.1f%% (%d)", share, counts.getOrDefault(cat, 0)), pctFont), Element.ALIGN_RIGHT));
        }
        doc.add(box);
    }

    private static PdfPCell categoryCell(Phrase phrase, int align) {
        PdfPCell cell = new PdfPCell(phrase);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(HAIRLINE);
        cell.setPadding(6);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        return cell;
    }

    private static PdfPCell barSegment(Color color) {
        PdfPCell seg = new PdfPCell();
        seg.setBackgroundColor(color);
        seg.setFixedHeight(8f);
        seg.setBorder(Rectangle.NO_BORDER);
        return seg;
    }

    static void addLedgerHeader(PdfPTable table, String text, Font font, int align) {
        PdfPCell c = new PdfPCell(new Phrase(text, font));
        c.setBackgroundColor(OBSIDIAN);
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderColorBottom(GOLD);
        c.setBorderWidthBottom(1.5f);
        c.setPadding(8);
        c.setHorizontalAlignment(align);
        table.addCell(c);
    }

    static void addLedgerCell(PdfPTable table, Phrase phrase, Color bg, int align) {
        PdfPCell c = new PdfPCell(phrase);
        c.setBackgroundColor(bg);
        c.setBorder(Rectangle.BOTTOM);
        c.setBorderColorBottom(HAIRLINE);
        c.setBorderWidthBottom(0.6f);
        c.setPadding(7);
        c.setPaddingLeft(8);
        c.setPaddingRight(8);
        c.setHorizontalAlignment(align);
        c.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(c);
    }

    static void addTotalsFooter(PdfPTable table, int count, BigDecimal total, CurrencyFormats.Metadata curr, String pdfSym) {
        Font totFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, Color.WHITE);
        table.addCell(totalsCell("TOTAL OUTFLOW (" + count + " ITEMS)", totFont, 3, 10, 0));
        table.addCell(totalsCell(pdfSym + " " + formatAmount(total, curr.decimals()), totFont, 1, 0, 10));
    }

    private static PdfPCell totalsCell(String text, Font font, int colspan, float padLeft, float padRight) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        if (colspan > 1) cell.setColspan(colspan);
        cell.setBackgroundColor(OBSIDIAN);
        cell.setBorder(Rectangle.TOP);
        cell.setBorderColorTop(GOLD);
        cell.setBorderWidthTop(1.5f);
        cell.setPaddingTop(9);
        cell.setPaddingBottom(9);
        if (padLeft > 0) cell.setPaddingLeft(padLeft);
        if (padRight > 0) cell.setPaddingRight(padRight);
        cell.setHorizontalAlignment(Element.ALIGN_RIGHT);
        return cell;
    }

    static String formatAmount(BigDecimal value, boolean decimals) {
        return new DecimalFormat(decimals ? "#,##0.00" : "#,##0", US_SYMBOLS).format(value != null ? value : BigDecimal.ZERO);
    }

    static final class StatementPageFooter extends PdfPageEventHelper {
        private final String generatedDate;
        private final Font footerFont = FontFactory.getFont(FontFactory.HELVETICA, 7.5f, SLATE_MUTED);
        StatementPageFooter(String generatedDate) { this.generatedDate = generatedDate; }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            PdfContentByte cb = writer.getDirectContent();
            float left = document.left(), right = document.right(), y = document.bottom() - 18f;
            cb.setColorStroke(HAIRLINE);
            cb.setLineWidth(0.6f);
            cb.moveTo(left, y + 10f);
            cb.lineTo(right, y + 10f);
            cb.stroke();
            ColumnText.showTextAligned(cb, Element.ALIGN_LEFT,
                    new Phrase("ExpenseTracker PRO  ·  Confidential Private Financial Statement  ·  " + generatedDate, footerFont), left, y, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT,
                    new Phrase("Page " + writer.getPageNumber(), footerFont), right, y, 0);
        }
    }
}
