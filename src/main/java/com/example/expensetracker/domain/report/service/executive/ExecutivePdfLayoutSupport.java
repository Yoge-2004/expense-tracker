package com.example.expensetracker.domain.report.service.executive;

import com.example.expensetracker.domain.expense.model.Category;
import java.awt.Color;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.List;
import java.util.Locale;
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
import org.openpdf.text.pdf.PdfPageEventHelper;
import org.openpdf.text.pdf.PdfWriter;

/**
 * Shared palette, typography, table primitives, page chrome, and text formatting helpers
 * for {@link ExecutivePdfReportGenerator}.
 */
final class ExecutivePdfLayoutSupport {

    private static final int MAX_CELL_TEXT_LENGTH = 500;

    static final Color SLATE_900 = new Color(15, 23, 42);
    static final Color SLATE_700 = new Color(51, 65, 85);
    static final Color SLATE_600 = new Color(71, 85, 105);
    static final Color SLATE_500 = new Color(100, 116, 139);
    static final Color SLATE_400 = new Color(148, 163, 184);
    static final Color SLATE_300 = new Color(203, 213, 225);
    static final Color SLATE_200 = new Color(226, 232, 240);
    static final Color SLATE_100 = new Color(241, 245, 249);
    static final Color SLATE_50 = new Color(248, 250, 252);
    static final Color GOLD_500 = new Color(199, 154, 62);
    static final Color CRIMSON_600 = new Color(220, 38, 38);
    static final Color EMERALD_600 = new Color(5, 150, 105);
    static final Color INDIGO_600 = new Color(79, 70, 229);
    static final Color PURPLE_600 = new Color(124, 58, 237);
    static final Color AMBER_600 = new Color(217, 119, 6);
    static final Color BLUE_600 = new Color(37, 99, 235);

    static final Font FONT_BANNER_TITLE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16f, Color.WHITE);
    static final Font FONT_BANNER_SUB = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 10f, GOLD_500);
    static final Font FONT_BANNER_META = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_400);
    static final Font FONT_SECTION_TITLE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, SLATE_900);
    static final Font FONT_MUTED = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, SLATE_500);
    static final Font FONT_INSIGHT = FontFactory.getFont(FontFactory.HELVETICA, 8.5f, SLATE_700);
    static final Font FONT_TABLE_HEADER = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, Color.WHITE);
    static final Font FONT_DATE = FontFactory.getFont(FontFactory.HELVETICA, 8f, SLATE_600);
    static final Font FONT_CELL_BOLD = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, SLATE_900);
    static final Font FONT_AMOUNT_INCOME = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, EMERALD_600);
    static final Font FONT_AMOUNT_EXPENSE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, CRIMSON_600);
    static final Font FONT_AMOUNT_SAVINGS = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, PURPLE_600);
    static final Font FONT_AMOUNT_SUB = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, AMBER_600);
    static final Font FONT_AMOUNT_BUDGET = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, BLUE_600);
    static final Font FONT_TOTAL_INCOME = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, EMERALD_600);
    static final Font FONT_TOTAL_EXPENSE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, CRIMSON_600);
    static final Font FONT_KPI_VALUE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 12f, SLATE_900);
    static final Font FONT_KPI_SUB = FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_500);
    static final Font FONT_PAGE_HEADER = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.5f, SLATE_500);
    static final Font FONT_PAGE_FOOTER = FontFactory.getFont(FontFactory.HELVETICA, 7.5f, SLATE_400);

    private ExecutivePdfLayoutSupport() {
    }

    static final class ExecutiveReportPageEvent extends PdfPageEventHelper {
        private final LocalDate generatedDate;

        ExecutiveReportPageEvent(LocalDate generatedDate) {
            this.generatedDate = generatedDate;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            float width = document.right() - document.left();
            if (writer.getPageNumber() > 1) {
                PdfPTable headTbl = new PdfPTable(2);
                headTbl.setTotalWidth(width);
                headTbl.setWidthPercentage(100);
                headTbl.addCell(runningCell("EXPENSETRACKER PRO  |  EXECUTIVE STATEMENT", FONT_PAGE_HEADER, Rectangle.BOTTOM, Element.ALIGN_LEFT, 0, 4));
                headTbl.addCell(runningCell("CONFIDENTIAL AUDIT LEDGER", FONT_PAGE_HEADER, Rectangle.BOTTOM, Element.ALIGN_RIGHT, 0, 4));
                headTbl.writeSelectedRows(0, -1, document.left(), document.top() + 18, writer.getDirectContent());
            }

            PdfPTable footTbl = new PdfPTable(2);
            footTbl.setTotalWidth(width);
            footTbl.setWidthPercentage(100);
            footTbl.addCell(runningCell(
                    "ExpenseTracker Executive Financial Statement  \u00B7  Strictly Confidential  \u00B7  Generated: " + generatedDate,
                    FONT_PAGE_FOOTER, Rectangle.TOP, Element.ALIGN_LEFT, 5, 0));
            footTbl.addCell(runningCell("Page " + writer.getPageNumber(), FONT_PAGE_FOOTER, Rectangle.TOP, Element.ALIGN_RIGHT, 5, 0));
            footTbl.writeSelectedRows(0, -1, document.left(), document.bottom() - 10, writer.getDirectContent());
        }

        private static PdfPCell runningCell(String text, Font font, int border, int align, float padTop, float padBottom) {
            PdfPCell c = new PdfPCell(new Phrase(text, font));
            c.setBorder(border);
            c.setBorderColor(SLATE_200);
            c.setBorderWidth(0.5f);
            c.setHorizontalAlignment(align);
            if (padTop > 0) {
                c.setPaddingTop(padTop);
            }
            if (padBottom > 0) {
                c.setPaddingBottom(padBottom);
            }
            return c;
        }
    }

    static void addSectionTitle(Document doc, String text) throws DocumentException {
        Paragraph title = new Paragraph(text, FONT_SECTION_TITLE);
        title.setSpacingBefore(8f);
        title.setSpacingAfter(4f);
        doc.add(title);
    }

    static PdfPTable createLedgerTable(float[] widths) throws DocumentException {
        PdfPTable t = new PdfPTable(widths.length);
        t.setWidthPercentage(100);
        t.setWidths(widths);
        t.setHeaderRows(1);
        return t;
    }

    static void addEmptyLedgerRow(PdfPTable table, int colspan, String message) {
        PdfPCell empty = new PdfPCell(new Phrase(message, FONT_DATE));
        empty.setColspan(colspan);
        empty.setHorizontalAlignment(Element.ALIGN_CENTER);
        empty.setPadding(10);
        empty.setBackgroundColor(SLATE_50);
        empty.setBorderColor(SLATE_200);
        table.addCell(empty);
    }

    static void addLedgerTotalRow(PdfPTable table, int labelColspan, String label, String value, Font valueFont) {
        PdfPCell totLbl = new PdfPCell(new Phrase(label, FONT_CELL_BOLD));
        totLbl.setColspan(labelColspan);
        totLbl.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totLbl.setVerticalAlignment(Element.ALIGN_MIDDLE);
        totLbl.setBackgroundColor(SLATE_100);
        totLbl.setBorderColor(SLATE_300);
        totLbl.setPadding(6);
        table.addCell(totLbl);

        PdfPCell totVal = new PdfPCell(new Phrase(value, valueFont));
        totVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
        totVal.setBackgroundColor(SLATE_100);
        totVal.setBorderColor(SLATE_300);
        totVal.setPadding(6);
        table.addCell(totVal);
    }

    static String cleanCurrency(String c) {
        if (c == null || c.isBlank()) {
            return "INR";
        }
        String candidate = c.contains(",") ? c.split(",")[0] : c;
        String trimmed = candidate.trim();
        return trimmed.isEmpty() ? "INR" : trimmed;
    }

    static String safe(String value) {
        if (value == null || value.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(Math.min(value.length(), MAX_CELL_TEXT_LENGTH));
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\t') {
                sb.append(' ');
            } else if (ch < 0x20 || ch == 0x7F || (ch >= 0x202A && ch <= 0x202E) || (ch >= 0x2066 && ch <= 0x2069)) {
                continue;
            } else {
                sb.append(ch);
            }
            if (sb.length() >= MAX_CELL_TEXT_LENGTH) {
                return sb.append("...").toString();
            }
        }
        return sb.toString();
    }

    static String symbol(String c) {
        String upper = cleanCurrency(c).toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "INR" -> "Rs.";
            case "USD" -> "$";
            case "EUR" -> "\u20AC";
            case "GBP" -> "\u00A3";
            case "JPY" -> "\u00A5";
            case "AED" -> "AED";
            default -> {
                try {
                    String sym = Currency.getInstance(upper).getSymbol(Locale.ROOT);
                    if ("$".equals(sym) || "\u20AC".equals(sym) || "\u00A3".equals(sym) || "\u00A5".equals(sym)) {
                        yield sym;
                    }
                    yield upper;
                } catch (Exception _) {
                    yield upper;
                }
            }
        };
    }

    static <T> List<T> safeList(List<T> items) {
        return items == null ? List.of() : items;
    }

    static String fmt(BigDecimal value) {
        return value == null ? "0.00" : String.format(Locale.US, "%,.2f", value);
    }

    static String categoryName(Category cat) {
        if (cat == null) {
            return "Uncategorized";
        }
        try {
            String name = cat.getName();
            return (name != null && !name.isBlank()) ? safe(name) : "Uncategorized";
        } catch (Exception _) {
            return "Uncategorized";
        }
    }

    static String safeDate(LocalDate value) {
        return value == null ? "" : value.toString();
    }

    static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    static void kpi(PdfPTable table, String label, String value, String subtitle, Color accent) {
        PdfPCell cell = new PdfPCell();
        cell.setPadding(8);
        cell.setBackgroundColor(SLATE_50);
        cell.setBorderColor(SLATE_200);
        cell.setBorderWidth(1f);

        Paragraph pLabel = new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7.5f, accent));
        pLabel.setSpacingAfter(3f);
        cell.addElement(pLabel);

        Paragraph pVal = new Paragraph(value, FONT_KPI_VALUE);
        pVal.setSpacingAfter(2f);
        cell.addElement(pVal);

        cell.addElement(new Paragraph(subtitle, FONT_KPI_SUB));
        table.addCell(cell);
    }

    static void head(PdfPTable table, String text, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, FONT_TABLE_HEADER));
        cell.setBackgroundColor(SLATE_900);
        cell.setBorderColor(GOLD_500);
        cell.setPadding(6);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }

    static void cell(PdfPTable table, String text, Font font, boolean zebra, int align) {
        PdfPCell cell = new PdfPCell(new Phrase(text, font));
        cell.setPadding(5);
        cell.setBackgroundColor(zebra ? SLATE_50 : Color.WHITE);
        cell.setBorderColor(SLATE_200);
        cell.setHorizontalAlignment(align);
        cell.setVerticalAlignment(Element.ALIGN_MIDDLE);
        table.addCell(cell);
    }
}
