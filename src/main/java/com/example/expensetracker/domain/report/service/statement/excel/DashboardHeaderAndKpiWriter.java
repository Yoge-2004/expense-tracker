package com.example.expensetracker.domain.report.service.statement.excel;


import com.example.expensetracker.domain.report.service.statement.FinancialStatementAnalysis;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementTotals;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementWorkbookData;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.user.model.User;
import java.awt.Color;
import java.time.LocalDate;
import java.util.Locale;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/** Renders the dashboard sheet layout, hero banner, KPI ribbons, chart canvas, and recommendations. */
final class DashboardHeaderAndKpiWriter {

    private static final float MAX_EXCEL_ROW_HEIGHT = 409.0f;
    private static final Color SUB_BANNER_TEXT = new Color(148, 163, 184);

    private final FinancialStatementExcelStyles styles;

    DashboardHeaderAndKpiWriter(FinancialStatementExcelStyles styles) {
        this.styles = styles;
    }

    void configureLayout(XSSFSheet dashSheet) {
        dashSheet.setDisplayGridlines(false);
        dashSheet.createFreezePane(0, 11);
        int[] colWidths = {7000, 5400, 4600, 4800, 5400, 4800, 5200, 6800};
        for (int c = 0; c < colWidths.length; c++) {
            dashSheet.setColumnWidth(c, colWidths[c]);
        }
    }

    void writeBanner(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                     User user, CurrencyFormats.Metadata curr, LocalDate today, XSSFCellStyle canvasStyle) {
        XSSFCellStyle bannerStyle = FinancialStatementSheetCells.createBannerStyle(
                workbook, colorMap, FinancialStatementExcelStyles.PBI_DARK_SLATE, Color.WHITE, 16, HorizontalAlignment.CENTER);
        for (int r = 0; r <= 1; r++) {
            Row row = dashSheet.createRow(r);
            row.setHeightInPoints(r == 0 ? 24 : 20);
            for (int c = 0; c <= 7; c++) {
                row.createCell(c).setCellStyle(bannerStyle);
            }
        }
        dashSheet.getRow(0).getCell(0).setCellValue("EXECUTIVE FINANCIAL INTELLIGENCE & PERFORMANCE DASHBOARD");
        dashSheet.addMergedRegion(new CellRangeAddress(0, 1, 0, 7));

        XSSFCellStyle subBannerStyle = FinancialStatementSheetCells.createBannerStyle(
                workbook, colorMap, FinancialStatementExcelStyles.PBI_NAVY_HERO, SUB_BANNER_TEXT, 9, HorizontalAlignment.CENTER);
        Row subRow = dashSheet.createRow(2);
        subRow.setHeightInPoints(22);
        for (int c = 0; c <= 7; c++) {
            subRow.createCell(c).setCellStyle(subBannerStyle);
        }
        subRow.getCell(0).setCellValue("PORTFOLIO PERFORMANCE & CASH FLOW ANALYTICS  |  USER: "
                + FinancialStatementSheetCells.formatUserLabel(user)
                + "  |  BASE CURRENCY: " + curr.code() + " (" + curr.symbol() + ") "
                + " |  GENERATED: " + today + "  |  PERIOD: FISCAL YEAR-TO-DATE");
        dashSheet.addMergedRegion(new CellRangeAddress(2, 2, 0, 7));
        FinancialStatementSheetCells.writeSpacerRow(dashSheet, 3, 10, canvasStyle);
    }

    void writePrimaryKpiRibbon(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                               FinancialStatementWorkbookData data, FinancialStatementAnalysis analysis,
                               short kpiCurFormat, short kpiPctFormat, XSSFCellStyle canvasStyle) {
        dashSheet.createRow(4).setHeightInPoints(20);
        dashSheet.createRow(5).setHeightInPoints(36);
        dashSheet.createRow(6).setHeightInPoints(18);

        FinancialStatementTotals totals = analysis.totals() != null
                ? analysis.totals()
                : FinancialStatementTotals.calculate(data.expenses(), data.incomes());

        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 4, 5, 6, 0, 1,
                "\u25B2 TOTAL REVENUE & INFLOW", totals.earnedIncome().toPlainString(),
                FinancialStatementExcelStyles.PBI_EMERALD_GREEN, kpiCurFormat, "Earned income, excl. reimbursements");
        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 4, 5, 6, 2, 3,
                "\u25BC TOTAL OPERATING EXPENDITURES", totals.expenses().toPlainString(),
                FinancialStatementExcelStyles.PBI_ROSE_RED, kpiCurFormat, "Spending, net of reimbursements");
        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 4, 5, 6, 4, 5,
                "\u25C6 NET CAPITAL SURPLUS", "A6-C6",
                FinancialStatementExcelStyles.PBI_INDIGO_ACCENT, kpiCurFormat, "Net retained capital velocity");
        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 4, 5, 6, 6, 7,
                "\u2605 CAPITAL RETENTION RATE", "IF(AND(A6>0, E6>0), E6/A6, 0)",
                FinancialStatementExcelStyles.PBI_AMBER_GOLD, kpiPctFormat, "Target Benchmark: \u2265 20.0%");

        FinancialStatementSheetCells.writeSpacerRow(dashSheet, 7, 10, canvasStyle);
    }

    void writeSecondaryKpiRibbon(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                                 FinancialStatementAnalysis analysis, CurrencyFormats.Metadata curr,
                                 XSSFCellStyle canvasStyle) {
        dashSheet.createRow(8).setHeightInPoints(20);
        dashSheet.createRow(9).setHeightInPoints(34);
        dashSheet.createRow(10).setHeightInPoints(18);

        int healthScore = analysis.health().score();
        Color healthColor = healthScore >= 70 ? FinancialStatementExcelStyles.PBI_EMERALD_GREEN
                : healthScore >= 55 ? FinancialStatementExcelStyles.PBI_AMBER_GOLD
                : FinancialStatementExcelStyles.PBI_ROSE_RED;

        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 8, 9, 10, 0, 1,
                "\u25C8 FINANCIAL RESILIENCE INDEX", healthScore + " / 100", healthColor, (short) 0,
                FinancialStatementSheetCells.safeExcelText(analysis.health().grade()) + " \u2022 "
                        + FinancialStatementSheetCells.safeExcelText(analysis.health().status()));

        double dailyBurn = analysis.cashFlow().dailyBurn();
        double monthlyBurnRunRate = analysis.cashFlow().monthlyBurnRunRate();
        short kpiCurFormat = workbook.createDataFormat().getFormat(curr.excelFormat());
        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 8, 9, 10, 2, 3,
                "\u26A1 DAILY CASH BURN VELOCITY", String.format(Locale.US, "%.2f", dailyBurn),
                FinancialStatementExcelStyles.PBI_ROSE_RED, kpiCurFormat,
                String.format(Locale.US, "Monthly Run-Rate: %s %,.0f", curr.symbol(), monthlyBurnRunRate));

        double runwayDays = analysis.cashFlow().runwayDays();
        double runwayMonths = analysis.cashFlow().runwayMonths();
        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 8, 9, 10, 4, 5,
                "\u29BE LIQUIDITY SURVIVAL RUNWAY",
                Double.isInfinite(runwayDays) ? "\u221E Continuous" : String.format(Locale.US, "%.0f Days", runwayDays),
                FinancialStatementExcelStyles.PBI_INDIGO_ACCENT, (short) 0,
                Double.isInfinite(runwayDays) ? "Surplus growing without net burn"
                        : String.format(Locale.US, "%.1f Months of operational capital", runwayMonths));

        double needsPct = analysis.allocation().needsPercent();
        double wantsPct = analysis.allocation().wantsPercent();
        double savingsPct = analysis.allocation().savingsPercent();
        styles.createPowerBiKpiCard(workbook, colorMap, dashSheet, 8, 9, 10, 6, 7,
                "\u2731 50/30/20 ALLOCATION STATUS",
                savingsPct >= 0.20 ? "\u2705 COMPOUNDING"
                        : (wantsPct > 0.35 ? "\u26A0\uFE0F HIGH WANTS" : "\u26A1 DISCIPLINED"),
                savingsPct >= 0.20 ? FinancialStatementExcelStyles.PBI_EMERALD_GREEN : FinancialStatementExcelStyles.PBI_AMBER_GOLD,
                (short) 0,
                String.format(Locale.US, "Needs: %.0f%% \u2022 Wants: %.0f%% \u2022 Save: %.0f%%",
                        needsPct * 100, wantsPct * 100, savingsPct * 100));

        FinancialStatementSheetCells.writeSpacerRow(dashSheet, 11, 12, canvasStyle);
    }

    void writeChartCanvas(XSSFSheet dashSheet, XSSFCellStyle canvasStyle) {
        for (int r = 12; r <= 41; r++) {
            FinancialStatementSheetCells.writeSpacerRow(dashSheet, r, 18, canvasStyle);
        }
        FinancialStatementSheetCells.writeSpacerRow(dashSheet, 42, 14, canvasStyle);
    }

    void writePrescriptionsSection(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                                   FinancialStatementAnalysis.Recommendations recs, int bannerRowIdx,
                                   FinancialStatementDashboardSheetWriter.SheetStyles ctx) {
        FinancialStatementSheetCells.writeSectionBanner(
                dashSheet, bannerRowIdx, "  5. STRATEGIC FINANCIAL INTELLIGENCE & ACTIONABLE RECOMMENDATIONS", ctx.sectionBanner());

        String[] aiLabels = {
                "\uD83C\uDFAF COST OPTIMIZATION", "\uD83D\uDEE1\uFE0F LIQUIDITY RUNWAY",
                "\u2696\uFE0F 50/30/20 BENCHMARK", "\uD83D\uDE80 WEALTH ACCELERATION"
        };
        String[] aiTexts = recs != null
                ? new String[]{recs.costOptimization(), recs.liquidity(), recs.allocation(), recs.goals()}
                : new String[]{"", "", "", ""};
        Color[] aiColors = {
                FinancialStatementExcelStyles.PBI_ROSE_RED, FinancialStatementExcelStyles.PBI_INDIGO_ACCENT,
                FinancialStatementExcelStyles.PBI_AMBER_GOLD, FinancialStatementExcelStyles.PBI_EMERALD_GREEN
        };

        XSSFCellStyle txtStyle = styles.createPrescriptionTextStyle(workbook, colorMap);
        int aiStartRow = bannerRowIdx + 1;
        for (int i = 0; i < 4; i++) {
            int rIdx = aiStartRow + i;
            Row r = dashSheet.createRow(rIdx);
            String safeTxt = FinancialStatementSheetCells.safeExcelText(aiTexts[i]);
            int estimatedLines = Math.max(2, (int) Math.ceil((double) safeTxt.length() / 95.0));
            r.setHeightInPoints(Math.min(MAX_EXCEL_ROW_HEIGHT, Math.max(34.0f, estimatedLines * 14.0f)));

            XSSFCellStyle lblStyle = styles.createPrescriptionLabelStyle(workbook, colorMap, aiColors[i]);
            FinancialStatementSheetCells.setTextCell(r, 0, aiLabels[i], lblStyle);
            for (int c = 1; c <= 7; c++) {
                r.createCell(c).setCellStyle(txtStyle);
            }
            r.getCell(1).setCellValue(safeTxt);
            dashSheet.addMergedRegion(new CellRangeAddress(rIdx, rIdx, 1, 7));
        }
    }
}
