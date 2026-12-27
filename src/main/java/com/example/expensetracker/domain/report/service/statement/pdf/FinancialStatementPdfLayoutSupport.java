package com.example.expensetracker.domain.report.service.statement.pdf;

import java.awt.Color;
import java.math.BigDecimal;
import java.math.RoundingMode;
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
 * Palette constants, OpenPDF cell/progress-bar builders, numeric formatting helpers,
 * and running page footer used by {@link FinancialStatementPdfGenerator}.
 */
final class FinancialStatementPdfLayoutSupport {

    static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);

    static final Color OBSIDIAN = new Color(15, 23, 42);
    static final Color GOLD = new Color(199, 154, 62);
    static final Color EMERALD = new Color(5, 150, 105);
    static final Color ROSE = new Color(220, 38, 38);
    static final Color PETROL = new Color(30, 58, 95);
    static final Color VIOLET = new Color(109, 40, 217);
    static final Color AMBER_DARK = new Color(180, 83, 9);
    static final Color AMBER_SURFACE = new Color(255, 251, 235);
    static final Color SLATE_MUTED = new Color(100, 116, 139);
    static final Color SLATE_DATE = new Color(71, 85, 105);
    static final Color SLATE_LIGHT = new Color(148, 163, 184);
    static final Color SURFACE_ALT = new Color(248, 250, 252);
    static final Color BAR_TRACK = new Color(226, 232, 240);
    static final Color HAIRLINE = new Color(226, 232, 240);

    private FinancialStatementPdfLayoutSupport() {
    }

    static void addKpiCard(PdfPTable table, String label, String value, String caption,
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

    static void addSpacerCell(PdfPTable table) {
        PdfPCell spacer = new PdfPCell(new Phrase(""));
        spacer.setBorder(Rectangle.NO_BORDER);
        table.addCell(spacer);
    }

    static void addSectionHeading(Document doc, String title, String subtitle) throws DocumentException {
        Paragraph pTitle = new Paragraph(title, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN));
        Paragraph pSub = new Paragraph(subtitle, FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        pSub.setSpacingAfter(6f);
        doc.add(pTitle);
        doc.add(pSub);
    }

    static PdfPCell createProgressBarCell(float fillPct, Color fillColor) throws DocumentException {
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

    static void addLedgerHeader(PdfPTable table, String text, Font font, int align) {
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

    static void addLedgerCell(PdfPTable table, Phrase phrase, Color bg, int align) {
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

    static BigDecimal calculateGoalProgress(BigDecimal currentAmount, BigDecimal targetAmount) {
        if (targetAmount == null || targetAmount.compareTo(BigDecimal.ZERO) <= 0 || currentAmount == null) {
            return BigDecimal.ZERO;
        }
        return currentAmount.multiply(HUNDRED)
                .divide(targetAmount, 1, RoundingMode.HALF_UP)
                .max(BigDecimal.ZERO);
    }

    static String formatAmount(BigDecimal amount, boolean hasDecimals) {
        if (amount == null) {
            return hasDecimals ? "0.00" : "0";
        }
        DecimalFormat fmt = new DecimalFormat(hasDecimals ? "#,##0.00" : "#,##0", US_SYMBOLS);
        return fmt.format(amount);
    }

    static final class StatementPageFooter extends PdfPageEventHelper {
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
