package com.example.expensetracker.domain.income.service.pdf;

import static com.example.expensetracker.domain.income.service.pdf.IncomePdfCellPrimitives.*;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.user.model.User;
import java.awt.Color;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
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

/**
 * Renders the executive header banner, 4-card KPI strip, and source-mix allocation section
 * for {@link IncomePdfReportGenerator} (SRP, &lt;= 250 LOC).
 */
final class IncomePdfLayoutHelper {

    private static final int MAX_SOURCE_BARS = 6;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private IncomePdfLayoutHelper() {
    }

    static void addPdfHeaderBanner(Document doc, User user, CurrencyFormats.Metadata curr,
                                   String pdfSym, String formattedDate) throws DocumentException {
        PdfPTable banner = new PdfPTable(1);
        banner.setWidthPercentage(100);
        PdfPCell bannerCell = new PdfPCell();
        bannerCell.setBackgroundColor(OBSIDIAN);
        bannerCell.setPaddingTop(14);
        bannerCell.setPaddingBottom(14);
        bannerCell.setPaddingLeft(18);
        bannerCell.setPaddingRight(18);
        bannerCell.setBorder(Rectangle.NO_BORDER);

        bannerCell.addElement(new Paragraph("EXPENSETRACKER PRO",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16f, Color.WHITE)));
        bannerCell.addElement(new Paragraph("EXECUTIVE INFLOW & INCOME STREAMS STATEMENT",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, EMERALD)));
        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        String accountMeta = userEmail.isBlank() ? userName : userName + " (" + userEmail + ")";
        Paragraph pMeta = new Paragraph(
                "Account: " + accountMeta + "  |  Currency: " + curr.code()
                        + " (" + pdfSym + ")  |  Issued: " + formattedDate,
                FontFactory.getFont(FontFactory.HELVETICA, 8.2f, SLATE_LIGHT));
        pMeta.setSpacingBefore(4f);
        bannerCell.addElement(pMeta);
        banner.addCell(bannerCell);
        doc.add(banner);

        PdfPTable rule = new PdfPTable(1);
        rule.setWidthPercentage(100);
        PdfPCell ruleCell = new PdfPCell();
        ruleCell.setBackgroundColor(EMERALD);
        ruleCell.setFixedHeight(2.5f);
        ruleCell.setBorder(Rectangle.NO_BORDER);
        rule.addCell(ruleCell);
        doc.add(rule);
        addSpacer(doc, 10f);
    }

    static void addKpiStrip(Document doc, String pdfSym, CurrencyFormats.Metadata curr,
                            IncomePdfSummary s) throws DocumentException {
        PdfPTable strip = new PdfPTable(7);
        strip.setWidthPercentage(100);
        strip.setWidths(new float[]{23.5f, 2f, 23.5f, 2f, 23.5f, 2f, 23.5f});

        addPdfKpiCard(strip, "EARNED INFLOW", pdfSym + " " + formatAmount(s.earnedTotal(), curr.decimals()),
                s.earnedCount() + " accountable credits", EMERALD_DARK);
        addSpacerCell(strip);

        if (s.custodyTotal().compareTo(BigDecimal.ZERO) > 0) {
            addPdfKpiCard(strip, "CUSTODY EXCLUDED", pdfSym + " " + formatAmount(s.custodyTotal(), curr.decimals()),
                    "Safekeeping ledger only", AMBER_DARK);
        } else {
            addPdfKpiCard(strip, "AVERAGE CREDIT", pdfSym + " " + formatAmount(s.avgEarned(), curr.decimals()),
                    "Per earned entry", PETROL);
        }
        addSpacerCell(strip);

        addPdfKpiCard(strip, "RECURRING RATIO", String.format(Locale.US, "%.0f%%", s.recurringPct()),
                "Scheduled income mix", INDIGO);
        addSpacerCell(strip);

        String topCaption = s.topSrcAmt().compareTo(BigDecimal.ZERO) > 0
                ? pdfSym + " " + formatAmount(s.topSrcAmt(), curr.decimals()) : "No earned credits";
        addPdfKpiCard(strip, "TOP SOURCE", s.topSrcName(), topCaption, GOLD);

        doc.add(strip);
        addSpacer(doc, 10f);
    }

    static void addSourceMixSection(Document doc, IncomePdfSummary s,
                                    String pdfSym, CurrencyFormats.Metadata curr) throws DocumentException {
        doc.add(new Paragraph("EARNED INCOME SOURCE MIX",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN)));
        Paragraph sub = new Paragraph("Primary revenue streams ranked by accountable inflow volume.",
                FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        sub.setSpacingAfter(6f);
        doc.add(sub);

        List<Map.Entry<String, BigDecimal>> sorted = new ArrayList<>(s.srcTotals().entrySet());
        sorted.sort((a, b) -> b.getValue().compareTo(a.getValue()));
        int limit = Math.min(sorted.size(), MAX_SOURCE_BARS);

        PdfPTable box = new PdfPTable(4);
        box.setWidthPercentage(100);
        box.setWidths(new float[]{24f, 40f, 20f, 16f});

        Font nameFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, OBSIDIAN);
        Font valFont = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.2f, EMERALD_DARK);
        Font pctFont = FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED);

        for (int i = 0; i < limit; i++) {
            Map.Entry<String, BigDecimal> entry = sorted.get(i);
            String src = entry.getKey();
            BigDecimal amt = entry.getValue();
            double share = amt.multiply(HUNDRED).divide(s.earnedTotal(), 1, RoundingMode.HALF_UP).doubleValue();
            float fillPct = (float) Math.max(2.0, Math.min(100.0, share));

            box.addCell(bottomBorderCell(new Phrase(src, nameFont), Element.ALIGN_LEFT, 6));

            PdfPTable bar = new PdfPTable(2);
            bar.setWidthPercentage(100);
            bar.setWidths(new float[]{fillPct, Math.max(0.5f, 100f - fillPct)});
            bar.addCell(barSegment(i == 0 ? EMERALD_DARK : PETROL));
            bar.addCell(barSegment(BAR_TRACK));

            PdfPCell cBar = new PdfPCell(bar);
            cBar.setBorder(Rectangle.BOTTOM);
            cBar.setBorderColorBottom(HAIRLINE);
            cBar.setPaddingTop(8);
            cBar.setPaddingBottom(8);
            cBar.setPaddingLeft(6);
            cBar.setPaddingRight(8);
            cBar.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cBar);

            box.addCell(bottomBorderCell(new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), valFont), Element.ALIGN_RIGHT, 6));
            int cnt = s.srcCounts().getOrDefault(src, 0);
            box.addCell(bottomBorderCell(new Phrase(String.format(Locale.US, "%.1f%% (%d)", share, cnt), pctFont), Element.ALIGN_RIGHT, 6));
        }

        doc.add(box);
        addSpacer(doc, 12f);
    }
}
