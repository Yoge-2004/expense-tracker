package com.example.expensetracker.domain.income.service;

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
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Private-banking editorial OpenPDF report generator producing executive income ledger statements:
 * <ul>
 *   <li>Obsidian Navy + Emerald + Champagne Gold hero banner</li>
 *   <li>Floating 4-card KPI strip separating Earned Inflow from Custody Safekeeping</li>
 *   <li>Top income source vector allocation bars</li>
 *   <li>Borderless-vertical audit ledger with {@code Kind} tags and repeating headers</li>
 *   <li>Running page footer with hairline rule and page numbering</li>
 * </ul>
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class IncomePdfReportGenerator implements CurrencyAwareDocumentExporter<User, List<Income>> {

    private static final int MAX_SOURCE_BARS = 6;
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final DecimalFormatSymbols US_SYMBOLS = new DecimalFormatSymbols(Locale.US);
    private static final DateTimeFormatter HERO_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private static final Color OBSIDIAN = new Color(15, 23, 42);
    private static final Color EMERALD = new Color(16, 185, 129);
    private static final Color EMERALD_DARK = new Color(5, 150, 105);
    private static final Color GOLD = new Color(199, 154, 62);
    private static final Color INDIGO = new Color(79, 70, 229);
    private static final Color AMBER_DARK = new Color(180, 83, 9);
    private static final Color AMBER_SURFACE = new Color(255, 251, 235);
    private static final Color PETROL = new Color(30, 58, 95);
    private static final Color SLATE_MUTED = new Color(100, 116, 139);
    private static final Color SLATE_DATE = new Color(71, 85, 105);
    private static final Color SLATE_LIGHT = new Color(148, 163, 184);
    private static final Color SURFACE_ALT = new Color(248, 250, 252);
    private static final Color SURFACE_TOTAL = new Color(241, 245, 249);
    private static final Color BAR_TRACK = new Color(226, 232, 240);
    private static final Color HAIRLINE = new Color(226, 232, 240);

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

    /** Constructs or generates generate. */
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

        BigDecimal earnedTotal = BigDecimal.ZERO;
        BigDecimal custodyTotal = BigDecimal.ZERO;
        int earnedCount = 0;
        int recurringCount = 0;
        Map<String, BigDecimal> srcTotals = new LinkedHashMap<>();
        Map<String, Integer> srcCounts = new LinkedHashMap<>();

        for (Income inc : incomes) {
            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            IncomeKind kind = IncomeRules.effectiveKind(inc);
            if (kind == IncomeKind.CUSTODY) {
                custodyTotal = custodyTotal.add(amt);
            } else if (kind.countsTowardIncome()) {
                earnedTotal = earnedTotal.add(amt);
                earnedCount++;
                if (Boolean.TRUE.equals(inc.getIsRecurring())) {
                    recurringCount++;
                }
                String src = (inc.getSource() != null && !inc.getSource().isBlank())
                        ? inc.getSource().trim() : "General Inflow";
                srcTotals.merge(src, amt, BigDecimal::add);
                srcCounts.merge(src, 1, Integer::sum);
            }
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

        BigDecimal avgEarned = earnedCount == 0 ? BigDecimal.ZERO
                : earnedTotal.divide(BigDecimal.valueOf(earnedCount), 2, RoundingMode.HALF_UP);
        double recurringPct = earnedCount == 0 ? 0.0 : (recurringCount * 100.0) / earnedCount;

        LocalDate generatedDate = LocalDate.now(clock);
        String formattedDate = generatedDate.format(HERO_DATE_FMT);

        Document document = new Document(PageSize.A4, 30, 30, 30, 46);
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter writer = PdfWriter.getInstance(document, out);
            writer.setPageEvent(new IncomePageFooter(formattedDate));
            document.open();

            // 1. Editorial Obsidian + Emerald Banner
            addPdfHeaderBanner(document, user, resolvedCurr, resolvedPdfSym, formattedDate);

            // 2. Floating 4-Card KPI Strip
            addKpiStrip(document, resolvedPdfSym, resolvedCurr, earnedTotal, custodyTotal,
                    earnedCount, recurringPct, avgEarned, topSrcName, topSrcAmt);

            // 3. Source Mix Visual Breakdown
            if (!srcTotals.isEmpty() && earnedTotal.compareTo(BigDecimal.ZERO) > 0) {
                addSourceMixSection(document, srcTotals, srcCounts, earnedTotal, resolvedPdfSym, resolvedCurr);
            }

            // 4. Ledger Section
            Paragraph secTitle = new Paragraph("INCOME STREAMS & CREDITS AUDIT TRAIL",
                    FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN));
            Paragraph secSub = new Paragraph(
                    "Itemized chronological record of revenue, salary, reimbursements, and excluded custody safekeeping.",
                    FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
            secSub.setSpacingAfter(6f);
            document.add(secTitle);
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
            for (Income inc : incomes) {
                IncomeKind kind = IncomeRules.effectiveKind(inc);
                boolean isCustody = kind == IncomeKind.CUSTODY;
                boolean isReimb = kind == IncomeKind.REIMBURSEMENT;
                Color rowBg = isCustody ? AMBER_SURFACE : ((rowIdx % 2 == 1) ? SURFACE_ALT : Color.WHITE);
                rowIdx++;

                addLedgerCell(table, inc.getIncomeDate() != null ? inc.getIncomeDate().toString() : "—",
                        dateFont, rowBg, Element.ALIGN_CENTER);

                String srcName = (inc.getSource() != null && !inc.getSource().isBlank())
                        ? inc.getSource() : "General Inflow";
                addLedgerCell(table, srcName, dataFont, rowBg, Element.ALIGN_LEFT);

                String kindTag = isCustody ? "CUSTODY" : (isReimb ? "OFFSET" : "EARNED");
                Font kindFont = isCustody ? custodyFont : (isReimb ? reimbFont : earnedAmtFont);
                addLedgerCell(table, kindTag, kindFont, rowBg, Element.ALIGN_CENTER);

                String desc = (inc.getDescription() != null && !inc.getDescription().isBlank())
                        ? inc.getDescription() : "—";
                if (Boolean.TRUE.equals(inc.getIsRecurring())) {
                    desc += " [Recurring]";
                }
                addLedgerCell(table, desc, dataFont, rowBg, Element.ALIGN_LEFT);

                BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
                Font amtFont = isCustody ? custodyFont : (isReimb ? reimbFont : earnedAmtFont);
                addLedgerCell(table, resolvedPdfSym + " " + formatAmount(amt, resolvedCurr.decimals()),
                        amtFont, rowBg, Element.ALIGN_RIGHT);
            }

            if (incomes.isEmpty()) {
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
                        resolvedPdfSym + " " + formatAmount(earnedTotal, resolvedCurr.decimals()),
                        SURFACE_TOTAL, OBSIDIAN, EMERALD_DARK);

                if (custodyTotal.compareTo(BigDecimal.ZERO) > 0) {
                    addSummaryTotalRow(table, "CUSTODY / SAFEKEEPING EXCLUDED (" + resolvedPdfSym + ")",
                            resolvedPdfSym + " " + formatAmount(custodyTotal, resolvedCurr.decimals()),
                            AMBER_SURFACE, AMBER_DARK, AMBER_DARK);
                }
            }

            document.add(table);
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

    private void addPdfHeaderBanner(Document doc, User user, CurrencyFormats.Metadata curr,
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

        Paragraph pTitle = new Paragraph("EXPENSETRACKER PRO",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 16f, Color.WHITE));
        Paragraph pSub = new Paragraph("EXECUTIVE INFLOW & INCOME STREAMS STATEMENT",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, EMERALD));
        String userName = user != null && user.getName() != null && !user.getName().isBlank()
                ? user.getName() : "Account Holder";
        String userEmail = user != null && user.getEmail() != null ? user.getEmail() : "";
        String accountMeta = userEmail.isBlank() ? userName : userName + " (" + userEmail + ")";
        Paragraph pMeta = new Paragraph(
                "Account: " + accountMeta + "  |  Currency: " + curr.code()
                        + " (" + pdfSym + ")  |  Issued: " + formattedDate,
                FontFactory.getFont(FontFactory.HELVETICA, 8.2f, SLATE_LIGHT));
        pMeta.setSpacingBefore(4f);

        bannerCell.addElement(pTitle);
        bannerCell.addElement(pSub);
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

        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(10f);
        doc.add(spacer);
    }

    private void addKpiStrip(Document doc, String pdfSym, CurrencyFormats.Metadata curr,
                             BigDecimal earnedTotal, BigDecimal custodyTotal, int earnedCount,
                             double recurringPct, BigDecimal avgEarned,
                             String topSrcName, BigDecimal topSrcAmt) throws DocumentException {
        PdfPTable strip = new PdfPTable(7);
        strip.setWidthPercentage(100);
        strip.setWidths(new float[]{23.5f, 2f, 23.5f, 2f, 23.5f, 2f, 23.5f});

        addPdfKpiCard(strip, "EARNED INFLOW", pdfSym + " " + formatAmount(earnedTotal, curr.decimals()),
                earnedCount + " accountable credits", EMERALD_DARK);
        addSpacerCell(strip);

        if (custodyTotal.compareTo(BigDecimal.ZERO) > 0) {
            addPdfKpiCard(strip, "CUSTODY EXCLUDED", pdfSym + " " + formatAmount(custodyTotal, curr.decimals()),
                    "Safekeeping ledger only", AMBER_DARK);
        } else {
            addPdfKpiCard(strip, "AVERAGE CREDIT", pdfSym + " " + formatAmount(avgEarned, curr.decimals()),
                    "Per earned entry", PETROL);
        }
        addSpacerCell(strip);

        addPdfKpiCard(strip, "RECURRING RATIO", String.format(Locale.US, "%.0f%%", recurringPct),
                "Scheduled income mix", INDIGO);
        addSpacerCell(strip);

        String topCaption = topSrcAmt.compareTo(BigDecimal.ZERO) > 0
                ? pdfSym + " " + formatAmount(topSrcAmt, curr.decimals()) : "No earned credits";
        addPdfKpiCard(strip, "TOP SOURCE", topSrcName, topCaption, GOLD);

        doc.add(strip);
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(10f);
        doc.add(spacer);
    }

    private void addSourceMixSection(Document doc, Map<String, BigDecimal> srcTotals,
                                     Map<String, Integer> srcCounts, BigDecimal earnedTotal,
                                     String pdfSym, CurrencyFormats.Metadata curr) throws DocumentException {
        Paragraph title = new Paragraph("EARNED INCOME SOURCE MIX",
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f, OBSIDIAN));
        Paragraph sub = new Paragraph("Primary revenue streams ranked by accountable inflow volume.",
                FontFactory.getFont(FontFactory.HELVETICA, 7.8f, SLATE_MUTED));
        sub.setSpacingAfter(6f);
        doc.add(title);
        doc.add(sub);

        List<Map.Entry<String, BigDecimal>> sorted = new ArrayList<>(srcTotals.entrySet());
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
            double share = amt.multiply(HUNDRED).divide(earnedTotal, 1, RoundingMode.HALF_UP).doubleValue();
            float fillPct = (float) Math.max(2.0, Math.min(100.0, share));

            PdfPCell cName = new PdfPCell(new Phrase(src, nameFont));
            cName.setBorder(Rectangle.BOTTOM);
            cName.setBorderColorBottom(HAIRLINE);
            cName.setPadding(6);
            cName.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cName);

            PdfPTable bar = new PdfPTable(2);
            bar.setWidthPercentage(100);
            bar.setWidths(new float[]{fillPct, Math.max(0.5f, 100f - fillPct)});
            PdfPCell bFill = new PdfPCell();
            bFill.setBackgroundColor(i == 0 ? EMERALD_DARK : PETROL);
            bFill.setFixedHeight(7.5f);
            bFill.setBorder(Rectangle.NO_BORDER);
            PdfPCell bEmpty = new PdfPCell();
            bEmpty.setBackgroundColor(BAR_TRACK);
            bEmpty.setFixedHeight(7.5f);
            bEmpty.setBorder(Rectangle.NO_BORDER);
            bar.addCell(bFill);
            bar.addCell(bEmpty);

            PdfPCell cBar = new PdfPCell(bar);
            cBar.setBorder(Rectangle.BOTTOM);
            cBar.setBorderColorBottom(HAIRLINE);
            cBar.setPaddingTop(8);
            cBar.setPaddingBottom(8);
            cBar.setPaddingLeft(6);
            cBar.setPaddingRight(8);
            cBar.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cBar);

            PdfPCell cVal = new PdfPCell(new Phrase(pdfSym + " " + formatAmount(amt, curr.decimals()), valFont));
            cVal.setBorder(Rectangle.BOTTOM);
            cVal.setBorderColorBottom(HAIRLINE);
            cVal.setPadding(6);
            cVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
            cVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cVal);

            int cnt = srcCounts.getOrDefault(src, 0);
            PdfPCell cPct = new PdfPCell(new Phrase(String.format(Locale.US, "%.1f%% (%d)", share, cnt), pctFont));
            cPct.setBorder(Rectangle.BOTTOM);
            cPct.setBorderColorBottom(HAIRLINE);
            cPct.setPadding(6);
            cPct.setHorizontalAlignment(Element.ALIGN_RIGHT);
            cPct.setVerticalAlignment(Element.ALIGN_MIDDLE);
            box.addCell(cPct);
        }

        doc.add(box);
        Paragraph spacer = new Paragraph(" ");
        spacer.setLeading(12f);
        doc.add(spacer);
    }

    private void addPdfKpiCard(PdfPTable table, String label, String value, String caption, Color accent) {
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

        Paragraph pLbl = new Paragraph(label, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7f, accent));
        Paragraph pVal = new Paragraph(value, FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11f, OBSIDIAN));
        pVal.setSpacingBefore(3f);
        Paragraph pCap = new Paragraph(caption, FontFactory.getFont(FontFactory.HELVETICA, 7f, SLATE_MUTED));
        pCap.setSpacingBefore(2f);

        cell.addElement(pLbl);
        cell.addElement(pVal);
        cell.addElement(pCap);
        table.addCell(cell);
    }

    private void addSpacerCell(PdfPTable table) {
        PdfPCell spacer = new PdfPCell(new Phrase(""));
        spacer.setBorder(Rectangle.NO_BORDER);
        table.addCell(spacer);
    }

    private void addHeaderCell(PdfPTable table, String text, Font font, int align) {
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

    private void addLedgerCell(PdfPTable table, String text, Font font, Color rowBg, int alignment) {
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

    private void addSummaryTotalRow(PdfPTable table, String label, String value,
                                    Color bg, Color labelColor, Color valColor) {
        PdfPCell totalLabel = new PdfPCell(new Phrase(label,
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f, labelColor)));
        totalLabel.setColspan(4);
        totalLabel.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totalLabel.setVerticalAlignment(Element.ALIGN_MIDDLE);
        totalLabel.setBackgroundColor(bg);
        totalLabel.setBorder(Rectangle.TOP | Rectangle.BOTTOM);
        totalLabel.setBorderColor(HAIRLINE);
        totalLabel.setPadding(7);
        table.addCell(totalLabel);

        PdfPCell totalVal = new PdfPCell(new Phrase(value,
                FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9f, valColor)));
        totalVal.setHorizontalAlignment(Element.ALIGN_RIGHT);
        totalVal.setVerticalAlignment(Element.ALIGN_MIDDLE);
        totalVal.setBackgroundColor(bg);
        totalVal.setBorder(Rectangle.TOP | Rectangle.BOTTOM);
        totalVal.setBorderColor(HAIRLINE);
        totalVal.setPadding(7);
        table.addCell(totalVal);
    }

    private String formatAmount(BigDecimal amount, boolean hasDecimals) {
        if (amount == null) {
            return hasDecimals ? "0.00" : "0";
        }
        DecimalFormat fmt = new DecimalFormat(hasDecimals ? "#,##0.00" : "#,##0", US_SYMBOLS);
        return fmt.format(amount);
    }

    private static final class IncomePageFooter extends PdfPageEventHelper {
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
