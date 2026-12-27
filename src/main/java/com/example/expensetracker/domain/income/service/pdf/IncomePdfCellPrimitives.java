package com.example.expensetracker.domain.income.service.pdf;

import java.awt.Color;
import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;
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

/**
 * Color palette, table cell primitives, amount formatting, and running page footer
 * for {@link IncomePdfReportGenerator} (SRP, &lt;= 250 LOC).
 */
final class IncomePdfCellPrimitives {

    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);

    static final Color OBSIDIAN = new Color(15, 23, 42);
    static final Color EMERALD = new Color(16, 185, 129);
    static final Color EMERALD_DARK = new Color(5, 150, 105);
    static final Color GOLD = new Color(199, 154, 62);
    static final Color INDIGO = new Color(79, 70, 229);
    static final Color AMBER_DARK = new Color(180, 83, 9);
    static final Color AMBER_SURFACE = new Color(255, 251, 235);
    static final Color PETROL = new Color(30, 58, 95);
    static final Color SLATE_MUTED = new Color(100, 116, 139);
    static final Color SLATE_DATE = new Color(71, 85, 105);
    static final Color SLATE_LIGHT = new Color(148, 163, 184);
    static final Color SURFACE_ALT = new Color(248, 250, 252);
    static final Color SURFACE_TOTAL = new Color(241, 245, 249);
    static final Color BAR_TRACK = new Color(226, 232, 240);
    static final Color HAIRLINE = new Color(226, 232, 240);

    private IncomePdfCellPrimitives() {
    }

    static void addHeaderCell(PdfPTable table, String text, Font font, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(OBSIDIAN);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(EMERALD);
        cell.setBorderWidthBottom(1.5f);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setPaddingTop(7);
        cell.setPaddingBottom(7);
        cell.setPaddingLeft(8);
        cell.setPaddingRight(8);
        table.addCell(cell);
    }

    static void addLedgerCell(PdfPTable table, String text, Font font, Color rowBg, int alignment) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setBackgroundColor(rowBg);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(HAIRLINE);
        cell.setBorderWidthBottom(0.6f);
        cell.setPaddingTop(6.5f);
        cell.setPaddingBottom(6.5f);
        cell.setPaddingLeft(8);
        cell.setPaddingRight(8);
        cell.setHorizontalAlignment(alignment);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }

    static void addSummaryTotalRow(PdfPTable table, String label, String value,
                                   Color bg, Color labelColor, Color valColor) {
        PdfPCell totalLabel = new PdfPCell(new Phrase(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, labelColor)));
        totalLabel.setColspan(4);
        styleTotalCell(totalLabel, bg);
        table.addCell(totalLabel);

        PdfPCell totalVal = new PdfPCell(new Phrase(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, valColor)));
        styleTotalCell(totalVal, bg);
        table.addCell(totalVal);
    }

    static void addPdfKpiCard(PdfPTable table, String label, String value, String caption, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setPaddingTop(8);
        cell.setPaddingBottom(8);
        cell.setPaddingLeft(10);
        cell.setPaddingRight(8);
        cell.setBackgroundColor(SURFACE_ALT);
        cell.setBorderColor(HAIRLINE);
        cell.setBorderWidth(0.75f);
        cell.setBorderWidthTop(2.2f);
        cell.setBorderColorTop(accent);

        cell.addElement(new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7f, accent)));
        Paragraph pVal = new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11f, OBSIDIAN));
        pVal.setSpacingBefore(3f);
        cell.addElement(pVal);
        Paragraph pCap = new Paragraph(caption, FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_MUTED));
        pCap.setSpacingBefore(2f);
        cell.addElement(pCap);
        table.addCell(cell);
    }

    static void addSpacerCell(PdfPTable table) {
        PdfPCell spacer = new PdfPCell(new Phrase(""));
        spacer.setBorder(Rectangle.NO_BORDER);
        table.addCell(spacer);
    }

    static void addSpacer(Document doc, float leading) throws DocumentException {
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(leading);
        doc.add(spacer);
    }

    static PdfPCell bottomBorderCell(Phrase phrase, int align, float pad) {
        PdfPCell cell = new PdfPCell(phrase);
        cell.setBorder(Rectangle.BOTTOM);
        cell.setBorderColorBottom(HAIRLINE);
        cell.setPadding(pad);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        return cell;
    }

    static PdfPCell barSegment(Color bg) {
        PdfPCell seg = new PdfPCell();
        seg.setBackgroundColor(bg);
        seg.setFixedHeight(7.5f);
        seg.setBorder(Rectangle.NO_BORDER);
        return seg;
    }

    static String formatAmount(BigDecimal amount, boolean hasDecimals) {
        if (amount == null) {
            return hasDecimals ? "0.00" : "0";
        }
        return new DecimalFormat(hasDecimals ? "#,##0.00" : "#,##0", US_SYMBOLS).format(amount);
    }

    private static void styleTotalCell(PdfPCell cell, Color bg) {
        cell.setHorizontalAlignment(Element.ALIGN_RIGHT);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        cell.setBackgroundColor(bg);
        cell.setBorder(Rectangle.TOP | Rectangle.BOTTOM);
        cell.setBorderColor(HAIRLINE);
        cell.setPadding(7);
    }

    /** Running page footer with hairline rule and page numbering. */
    static final class IncomePageFooter extends PdfPageEventHelper {
        private final String generatedDate;
        private final Font footerFont = FontFactory.getFont(FontFactory.HELVETICA, 7.5f, SLATE_MUTED);

        IncomePageFooter(String generatedDate) {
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
                    new Phrase("ExpenseTracker PRO  ·  Executive Income Statement  ·  " + generatedDate, footerFont),
                    left, y, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT,
                    new Phrase("Page " + writer.getPageNumber(), footerFont),
                    right, y, 0);
        }
    }
}
