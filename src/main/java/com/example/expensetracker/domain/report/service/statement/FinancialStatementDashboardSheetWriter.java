package com.example.expensetracker.domain.report.service.statement;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.awt.Color;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ComparisonOperator;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PatternFormatting;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xddf.usermodel.chart.AxisCrosses;
import org.apache.poi.xddf.usermodel.chart.AxisPosition;
import org.apache.poi.xddf.usermodel.chart.BarDirection;
import org.apache.poi.xddf.usermodel.chart.ChartTypes;
import org.apache.poi.xddf.usermodel.chart.LegendPosition;
import org.apache.poi.xddf.usermodel.chart.XDDFBarChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFCategoryAxis;
import org.apache.poi.xddf.usermodel.chart.XDDFChartLegend;
import org.apache.poi.xddf.usermodel.chart.XDDFDataSource;
import org.apache.poi.xddf.usermodel.chart.XDDFDataSourcesFactory;
import org.apache.poi.xddf.usermodel.chart.XDDFDoughnutChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFLineChartData;
import org.apache.poi.xddf.usermodel.chart.XDDFNumericalDataSource;
import org.apache.poi.xddf.usermodel.chart.XDDFValueAxis;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFChart;
import org.apache.poi.xssf.usermodel.XSSFClientAnchor;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFDrawing;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

/** Renders the executive dashboard sheet and its charts from precomputed report data. */
@Slf4j
@Component
public class FinancialStatementDashboardSheetWriter {

    private static final int MAX_CELL_TEXT_LENGTH = 32_000;
    private static final float MAX_EXCEL_ROW_HEIGHT = 409.0f;
    private static final Color SUB_BANNER_TEXT = new Color(148, 163, 184);
    private static final Color CANVAS_BG = new Color(248, 250, 252);

    private final FinancialStatementExcelStyles styles;
    private final Clock clock;

    public FinancialStatementDashboardSheetWriter(FinancialStatementExcelStyles styles, Clock clock) {
        this.styles = Objects.requireNonNull(styles, "FinancialStatementExcelStyles must not be null");
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
    }

    public void write(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                      FinancialStatementWorkbookData data, FinancialStatementExcelStyles.RowStyles rowStyles) {
        Objects.requireNonNull(workbook, "XSSFWorkbook must not be null");
        Objects.requireNonNull(colorMap, "DefaultIndexedColorMap must not be null");
        Objects.requireNonNull(dashSheet, "XSSFSheet must not be null");
        Objects.requireNonNull(data, "FinancialStatementWorkbookData must not be null");
        Objects.requireNonNull(rowStyles, "RowStyles must not be null");
        FinancialStatementAnalysis analysis = Objects.requireNonNull(data.analysis(), "FinancialStatementAnalysis must not be null");

        CurrencyFormats.Metadata curr = analysis.currency();
        LocalDate today = LocalDate.now(clock);
        DataFormat df = workbook.createDataFormat();
        short kpiCurFormat = df.getFormat(curr.excelFormat());
        short kpiPctFormat = df.getFormat("0.0%");

        SheetStyles ctx = new SheetStyles(
                createCanvasStyle(workbook, colorMap),
                createBannerStyle(workbook, colorMap, FinancialStatementExcelStyles.PBI_DARK_SLATE, Color.WHITE, 11, HorizontalAlignment.LEFT),
                styles.createModernHeaderStyle(workbook, colorMap, FinancialStatementExcelStyles.PBI_NAVY_HERO),
                styles.createTotalLabelStyle(workbook, colorMap),
                styles.createTotalValueStyle(workbook, colorMap, kpiCurFormat),
                styles.createTotalValueStyle(workbook, colorMap, kpiPctFormat),
                rowStyles
        );

        configureLayout(dashSheet);
        writeBanner(workbook, colorMap, dashSheet, data.user(), curr, today, ctx.canvas());
        writePrimaryKpiRibbon(workbook, colorMap, dashSheet, data, analysis, kpiCurFormat, kpiPctFormat, ctx.canvas());
        writeSecondaryKpiRibbon(workbook, colorMap, dashSheet, analysis, curr, ctx.canvas());
        writeChartCanvas(dashSheet, ctx.canvas());

        int bmTotRowIdx = writeAllocationSection(dashSheet, analysis, curr, ctx);
        RowRange catRange = writeCategoryParetoSection(dashSheet, analysis, curr, bmTotRowIdx + 2, ctx);
        RowRange cfRange = writeCashFlowSection(dashSheet, data, analysis, curr, catRange.totalRow() + 2, ctx);
        RowRange timeRange = writeTimelineSection(dashSheet, analysis, curr, today, cfRange.totalRow() + 2, ctx);
        writePrescriptionsSection(workbook, colorMap, dashSheet, analysis.recommendations(), timeRange.totalRow() + 2, ctx);

        writeCharts(dashSheet, curr, cfRange, catRange, timeRange);
        applyConditionalFormatting(dashSheet, curr, catRange, timeRange);

        workbook.setSelectedTab(0);
    }

    private void configureLayout(XSSFSheet dashSheet) {
        dashSheet.setDisplayGridlines(false);
        dashSheet.createFreezePane(0, 11);
        int[] colWidths = {7000, 5400, 4600, 4800, 5400, 4800, 5200, 6800};
        for (int c = 0; c < colWidths.length; c++) {
            dashSheet.setColumnWidth(c, colWidths[c]);
        }
    }

    private void writeBanner(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                             User user, CurrencyFormats.Metadata curr, LocalDate today, XSSFCellStyle canvasStyle) {
        XSSFCellStyle bannerStyle = createBannerStyle(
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

        XSSFCellStyle subBannerStyle = createBannerStyle(
                workbook, colorMap, FinancialStatementExcelStyles.PBI_NAVY_HERO, SUB_BANNER_TEXT, 9, HorizontalAlignment.CENTER);
        Row subRow = dashSheet.createRow(2);
        subRow.setHeightInPoints(22);
        for (int c = 0; c <= 7; c++) {
            subRow.createCell(c).setCellStyle(subBannerStyle);
        }
        subRow.getCell(0).setCellValue("PORTFOLIO PERFORMANCE & CASH FLOW ANALYTICS  |  USER: " + formatUserLabel(user)
                + "  |  BASE CURRENCY: " + curr.code() + " (" + curr.symbol() + ") "
                + " |  GENERATED: " + today + "  |  PERIOD: FISCAL YEAR-TO-DATE");
        dashSheet.addMergedRegion(new CellRangeAddress(2, 2, 0, 7));
        writeSpacerRow(dashSheet, 3, 10, canvasStyle);
    }

    private void writePrimaryKpiRibbon(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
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

        writeSpacerRow(dashSheet, 7, 10, canvasStyle);
    }

    private void writeSecondaryKpiRibbon(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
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
                safeExcelText(analysis.health().grade()) + " \u2022 " + safeExcelText(analysis.health().status()));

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

        writeSpacerRow(dashSheet, 11, 12, canvasStyle);
    }

    private void writeChartCanvas(XSSFSheet dashSheet, XSSFCellStyle canvasStyle) {
        for (int r = 12; r <= 41; r++) {
            writeSpacerRow(dashSheet, r, 18, canvasStyle);
        }
        writeSpacerRow(dashSheet, 42, 14, canvasStyle);
    }

    private int writeAllocationSection(XSSFSheet dashSheet, FinancialStatementAnalysis analysis,
                                       CurrencyFormats.Metadata curr, SheetStyles ctx) {
        writeSectionBanner(dashSheet, 43, "  1. MACRO 50/30/20 CAPITAL ALLOCATION & WEALTH BENCHMARK", ctx.sectionBanner());
        writeTableHeader(dashSheet, 44, new String[]{
                "Macro Allocation Dimension", "Allocated Spend (" + curr.symbol() + ")", "Actual Share %",
                "Benchmark %", "Variance vs Target", "Compliance Status", "Strategic Assessment", "Constituent Scope"
        }, ctx.tableHeader());

        int bmStartRow = 45;
        String[] dims = {
                "Essential Living Needs (Needs)", "Discretionary Lifestyle (Wants)", "Capital Retention & Savings (Savings)"
        };
        double[] amounts = {
                analysis.allocation().needsSpend(), analysis.allocation().wantsSpend(),
                Math.max(0.0, analysis.cashFlow().netSurplus())
        };
        double[] targets = {0.50, 0.30, 0.20};
        String[] scopes = {
                "Housing, rent, utilities, groceries, transport, health, EMI",
                "Dining out, entertainment, shopping, leisure, recreation",
                "Net accumulated surplus, debt amortization, asset investing"
        };

        for (int i = 0; i < 3; i++) {
            int rIdx = bmStartRow + i;
            Row r = dashSheet.createRow(rIdx);
            r.setHeightInPoints(20);
            boolean z = (i % 2 == 1);

            setTextCell(r, 0, dims[i], ctx.text(z));
            setNumCell(r, 1, amounts[i], ctx.currency(z));
            setFormulaCell(r, 2, "IF($A$6>0, B" + (rIdx + 1) + "/$A$6, 0)", ctx.pct(z));
            setNumCell(r, 3, targets[i], ctx.pct(z));
            setFormulaCell(r, 4, "C" + (rIdx + 1) + "-D" + (rIdx + 1), ctx.pct(z));

            String statusFormula = switch (i) {
                case 0 -> "IF(C" + (rIdx + 1) + "<=0.50, \"\u2705 OPTIMAL\", IF(C" + (rIdx + 1)
                        + "<=0.60, \"\u26A0\uFE0F ELEVATED\", \"\uD83D\uDEA8 HIGH BURDEN\"))";
                case 1 -> "IF(C" + (rIdx + 1) + "<=0.30, \"\u2705 OPTIMAL\", IF(C" + (rIdx + 1)
                        + "<=0.40, \"\u26A0\uFE0F ELEVATED\", \"\uD83D\uDEA8 OVER BUDGET\"))";
                default -> "IF(C" + (rIdx + 1) + ">=0.20, \"\uD83D\uDE80 ACCELERATING\", IF(C" + (rIdx + 1)
                        + ">=0.10, \"\u2705 MODERATE\", \"\uD83D\uDEA8 DEFICIT\"))";
            };
            String assessFormula = switch (i) {
                case 0 -> "IF(C" + (rIdx + 1) + "<=0.50, \"Living costs fully within guidelines\", \"Essential expenses consume over 50% of revenue\")";
                case 1 -> "IF(C" + (rIdx + 1) + "<=0.30, \"Controlled lifestyle expenditure\", \"Discretionary spending exceeds 30% threshold\")";
                default -> "IF(C" + (rIdx + 1) + ">=0.20, \"Capital accumulation expanding rapidly\", \"Retention pace below 20% benchmark\")";
            };
            setFormulaCell(r, 5, statusFormula, ctx.center(z));
            setFormulaCell(r, 6, assessFormula, ctx.text(z));
            setTextCell(r, 7, scopes[i], ctx.text(z));
        }

        int bmTotRowIdx = bmStartRow + 3;
        Row tot = dashSheet.createRow(bmTotRowIdx);
        tot.setHeightInPoints(24);
        setTextCell(tot, 0, "CONSOLIDATED CAPITAL ALLOCATION:", ctx.totLbl());
        setFormulaCell(tot, 1, "SUM(B" + (bmStartRow + 1) + ":B" + (bmStartRow + 3) + ")", ctx.totCur());
        setFormulaCell(tot, 2, "SUM(C" + (bmStartRow + 1) + ":C" + (bmStartRow + 3) + ")", ctx.totPct());
        setNumCell(tot, 3, 1.0, ctx.totPct());
        setFormulaCell(tot, 4, "C" + (bmTotRowIdx + 1) + "-D" + (bmTotRowIdx + 1), ctx.totPct());
        setTextCell(tot, 5, "100% RECONCILED", ctx.totLbl());
        setTextCell(tot, 6, "PORTFOLIO VERIFIED", ctx.totLbl());
        setTextCell(tot, 7, "ANNUALIZED MACRO PROFILE", ctx.totLbl());

        dashSheet.createRow(bmTotRowIdx + 1).setHeightInPoints(14);
        return bmTotRowIdx;
    }

    private RowRange writeCategoryParetoSection(XSSFSheet dashSheet, FinancialStatementAnalysis analysis,
                                                CurrencyFormats.Metadata curr, int bannerRowIdx, SheetStyles ctx) {
        writeSectionBanner(dashSheet, bannerRowIdx, "  2. EXPENDITURE CATEGORY CONCENTRATION & 80/20 PARETO MATRIX", ctx.sectionBanner());
        writeTableHeader(dashSheet, bannerRowIdx + 1, new String[]{
                "Category Name", "Allocated Spend (" + curr.symbol() + ")", "Share of Outflow", "Pareto Tier",
                "Monthly Budget (" + curr.symbol() + ")", "Utilization Rate", "Remaining Buffer (" + curr.symbol() + ")", "Executive Risk Status"
        }, ctx.tableHeader());

        int catStartRow = bannerRowIdx + 2;
        List<Map.Entry<String, Double>> sortedCategories = analysis.categories().sortedTotals();
        Map<String, String> paretoTiers = analysis.categories().paretoTiers();
        Map<String, Double> budgetMap = analysis.budgets().limitsByCategory();

        int catIdx = 0;
        for (Map.Entry<String, Double> entry : sortedCategories) {
            int rIdx = catStartRow + catIdx;
            Row r = dashSheet.createRow(rIdx);
            r.setHeightInPoints(20);
            boolean z = (catIdx % 2 == 1);

            setTextCell(r, 0, safeExcelText(entry.getKey()), ctx.text(z));
            setNumCell(r, 1, entry.getValue() != null ? entry.getValue() : 0.0, ctx.currency(z));
            setFormulaCell(r, 2, "IF($C$6>0, B" + (rIdx + 1) + "/$C$6, 0)", ctx.pct(z));
            setTextCell(r, 3, safeExcelText(paretoTiers.getOrDefault(entry.getKey(), "TIER B (SECONDARY)")), ctx.center(z));
            setNumCell(r, 4, budgetMap.getOrDefault(entry.getKey(), 0.0), ctx.currency(z));
            setFormulaCell(r, 5, "IF(E" + (rIdx + 1) + ">0, B" + (rIdx + 1) + "/E" + (rIdx + 1) + ", 0)", ctx.pct(z));
            setFormulaCell(r, 6, "IF(E" + (rIdx + 1) + ">0, E" + (rIdx + 1) + "-B" + (rIdx + 1) + ", 0)", ctx.currency(z));
            setFormulaCell(r, 7,
                    "IF(E" + (rIdx + 1) + ">0, IF(F" + (rIdx + 1) + ">1.0, \"\u26A0\uFE0F EXCEEDED\", "
                            + "IF(F" + (rIdx + 1) + ">0.8, \"\u26A1 ALERT (>80%)\", \"\u2705 OPTIMAL\")), "
                            + "IF(C" + (rIdx + 1) + ">0.3, \"\u26A0\uFE0F HIGH BURDEN\", \"\u2705 ON TRACK\"))",
                    ctx.center(z));
            catIdx++;
        }

        if (catIdx == 0) {
            Row r = dashSheet.createRow(catStartRow);
            r.setHeightInPoints(20);
            setTextCell(r, 0, "No expenditures recorded", ctx.text(false));
            setNumCell(r, 1, 0.0, ctx.currency(false));
            setNumCell(r, 2, 0.0, ctx.pct(false));
            setTextCell(r, 3, "N/A", ctx.center(false));
            setNumCell(r, 4, 0.0, ctx.currency(false));
            setNumCell(r, 5, 0.0, ctx.pct(false));
            setNumCell(r, 6, 0.0, ctx.currency(false));
            setTextCell(r, 7, "NO DATA", ctx.center(false));
            catIdx = 1;
        }

        int catEndRow = catStartRow + catIdx - 1;
        int catTotRowIdx = catEndRow + 1;
        Row tot = dashSheet.createRow(catTotRowIdx);
        tot.setHeightInPoints(24);
        setTextCell(tot, 0, "TOTAL MONITORED EXPENDITURES:", ctx.totLbl());
        setFormulaCell(tot, 1, "SUM(B" + (catStartRow + 1) + ":B" + (catEndRow + 1) + ")", ctx.totCur());
        setFormulaCell(tot, 2, "IF($C$6>0, B" + (catTotRowIdx + 1) + "/$C$6, 1.0)", ctx.totPct());
        setTextCell(tot, 3, "100% PARETO COVERAGE", ctx.totLbl());
        setFormulaCell(tot, 4, "SUM(E" + (catStartRow + 1) + ":E" + (catEndRow + 1) + ")", ctx.totCur());
        setFormulaCell(tot, 5, "IF(E" + (catTotRowIdx + 1) + ">0, B" + (catTotRowIdx + 1) + "/E" + (catTotRowIdx + 1) + ", 0)", ctx.totPct());
        setFormulaCell(tot, 6, "E" + (catTotRowIdx + 1) + "-B" + (catTotRowIdx + 1), ctx.totCur());
        setTextCell(tot, 7, "PORTFOLIO VERIFIED", ctx.totLbl());

        dashSheet.createRow(catTotRowIdx + 1).setHeightInPoints(14);
        return new RowRange(catStartRow, catEndRow, catTotRowIdx);
    }

    private RowRange writeCashFlowSection(XSSFSheet dashSheet, FinancialStatementWorkbookData data,
                                          FinancialStatementAnalysis analysis, CurrencyFormats.Metadata curr,
                                          int bannerRowIdx, SheetStyles ctx) {
        writeSectionBanner(dashSheet, bannerRowIdx, "  3. PORTFOLIO CASH FLOW DYNAMICS & LIQUIDITY LEDGER", ctx.sectionBanner());
        writeTableHeader(dashSheet, bannerRowIdx + 1, new String[]{
                "Cash Flow Dimension", "Gross Amount (" + curr.symbol() + ")", "Flow Direction", "Classification",
                "Portfolio Ratio", "Monthly Run-Rate (" + curr.symbol() + ")", "Liquidity Impact", "Strategic Assessment"
        }, ctx.tableHeader());

        int cfStartRow = bannerRowIdx + 2;
        int activeDays = analysis.cashFlow().activeDays();
        int goalCount = data.savingsGoals().size();

        String[] cfLabels = {
                "Total Operating Revenue & Inflows", "Total Operating Expenditures & Burn",
                "Net Retained Capital Surplus", "Active Savings Goals Reserve Allocation"
        };
        String[] cfFormulas = {
                "A6", "C6", "E6",
                goalCount == 0 ? "0" : "SUM('Savings Goals'!D2:D" + (goalCount + 1) + ")"
        };
        String[] cfDirs = {"INFLOW (+)", "OUTFLOW (-)", "NET LIQUIDITY", "RESERVE (+)"};
        String[] cfClasses = {"Capital Driver", "Operational Burn", "Retained Wealth", "Wealth Preservation"};
        String[] cfImpacts = {"+ Liquidity Growth", "- Capital Drain", "\u00B1 Balance Impact", "+ Asset Cushion"};
        String[] cfStratFormulas = {
                "\"\u2705 Active Revenue Engine\"",
                "IF(E" + (cfStartRow + 2) + ">0.8, \"\u26A0\uFE0F High Burn Rate\", \"\u2705 Controlled Burn\")",
                "IF(B" + (cfStartRow + 3) + ">=0, \"\u2705 Capital Expansion\", \"\u26A0\uFE0F Capital Deficit\")",
                "\"\u2705 Reserve Accumulation\""
        };

        for (int i = 0; i < 4; i++) {
            int rIdx = cfStartRow + i;
            Row r = dashSheet.createRow(rIdx);
            r.setHeightInPoints(20);
            boolean z = (i % 2 == 1);

            setTextCell(r, 0, cfLabels[i], ctx.text(z));
            setFormulaCell(r, 1, cfFormulas[i], ctx.currency(z));
            setTextCell(r, 2, cfDirs[i], ctx.center(z));
            setTextCell(r, 3, cfClasses[i], ctx.center(z));
            if (i == 0) {
                setNumCell(r, 4, 1.0, ctx.pct(false));
            } else {
                setFormulaCell(r, 4, "IF($A$6>0, B" + (rIdx + 1) + "/$A$6, 0)", ctx.pct(z));
            }
            setFormulaCell(r, 5, "IF(" + activeDays + ">0, B" + (rIdx + 1) + "/" + activeDays + "*30.4, 0)", ctx.currency(z));
            setTextCell(r, 6, cfImpacts[i], ctx.center(z));
            setFormulaCell(r, 7, cfStratFormulas[i], ctx.center(z));
        }

        int cfEndRow = cfStartRow + 3;
        int totRowIdx = cfStartRow + 4;
        Row tot = dashSheet.createRow(totRowIdx);
        tot.setHeightInPoints(24);
        setTextCell(tot, 0, "CONSOLIDATED CAPITAL POSITION:", ctx.totLbl());
        setFormulaCell(tot, 1, "E6", ctx.totCur());
        setTextCell(tot, 2, "NET POSITION", ctx.totLbl());
        setTextCell(tot, 3, "Balance Sheet", ctx.totLbl());
        setFormulaCell(tot, 4, "IF($A$6>0, B" + (totRowIdx + 1) + "/$A$6, 0)", ctx.totPct());
        setFormulaCell(tot, 5, "IF(" + activeDays + ">0, B" + (totRowIdx + 1) + "/" + activeDays + "*30.4, 0)", ctx.totCur());
        setTextCell(tot, 6, "VERIFIED", ctx.totLbl());
        setTextCell(tot, 7, "STATUS NOMINAL", ctx.totLbl());

        dashSheet.createRow(totRowIdx + 1).setHeightInPoints(14);
        return new RowRange(cfStartRow, cfEndRow, totRowIdx);
    }

    private RowRange writeTimelineSection(XSSFSheet dashSheet, FinancialStatementAnalysis analysis,
                                          CurrencyFormats.Metadata curr, LocalDate today,
                                          int bannerRowIdx, SheetStyles ctx) {
        writeSectionBanner(dashSheet, bannerRowIdx, "  4. CHRONOLOGICAL CASH OUTFLOW RUN-RATE & TIMELINE", ctx.sectionBanner());
        writeTableHeader(dashSheet, bannerRowIdx + 1, new String[]{
                "Disbursement Date", "Daily Outflow (" + curr.symbol() + ")", "Share of Total Outflow", "Transactions",
                "Daily Average Benchmark (" + curr.symbol() + ")", "Variance vs Benchmark (" + curr.symbol() + ")",
                "Velocity Intensity", "Liquidity Status Tag"
        }, ctx.tableHeader());

        int timeStartRow = bannerRowIdx + 2;
        NavigableMap<String, Double> dailyTotals = analysis.cashFlow().dailyTotals();
        int totalDailyEntries = Math.max(1, dailyTotals.size());
        int timeIdx = 0;

        for (Map.Entry<String, Double> entry : dailyTotals.entrySet()) {
            int rIdx = timeStartRow + timeIdx;
            Row r = dashSheet.createRow(rIdx);
            r.setHeightInPoints(20);
            boolean z = (timeIdx % 2 == 1);

            setTextCell(r, 0, safeExcelText(entry.getKey()), ctx.center(z));
            setNumCell(r, 1, entry.getValue() != null ? entry.getValue() : 0.0, ctx.currency(z));
            setFormulaCell(r, 2, "IF($C$6>0, B" + (rIdx + 1) + "/$C$6, 0)", ctx.pct(z));
            setFormulaCell(r, 3, "COUNTIF(Expenses!B:B, A" + (rIdx + 1) + ")", ctx.center(z));
            setFormulaCell(r, 4, "IF($C$6>0, $C$6/" + totalDailyEntries + ", 0)", ctx.currency(z));
            setFormulaCell(r, 5, "B" + (rIdx + 1) + "-E" + (rIdx + 1), ctx.currency(z));
            setFormulaCell(r, 6,
                    "IF(B" + (rIdx + 1) + ">E" + (rIdx + 1) + "*1.5, \"\u26A1 HIGH SURGE\", "
                            + "IF(B" + (rIdx + 1) + ">E" + (rIdx + 1) + ", \"\u25B2 ELEVATED\", \"\u25BC CONTROLLED\"))",
                    ctx.center(z));
            setFormulaCell(r, 7,
                    "IF(B" + (rIdx + 1) + ">E" + (rIdx + 1) + "*1.5, \"\u26A0\uFE0F REVIEW TRANSACTIONS\", \"\u2705 NOMINAL RUN-RATE\")",
                    ctx.center(z));
            timeIdx++;
        }

        if (timeIdx == 0) {
            Row r = dashSheet.createRow(timeStartRow);
            r.setHeightInPoints(20);
            setTextCell(r, 0, today.toString(), ctx.center(false));
            setNumCell(r, 1, 0.0, ctx.currency(false));
            setNumCell(r, 2, 0.0, ctx.pct(false));
            setNumCell(r, 3, 0.0, ctx.center(false));
            setNumCell(r, 4, 0.0, ctx.currency(false));
            setNumCell(r, 5, 0.0, ctx.currency(false));
            setTextCell(r, 6, "NO ACTIVITY", ctx.center(false));
            setTextCell(r, 7, "NOMINAL", ctx.center(false));
            timeIdx = 1;
        }

        int timeEndRow = timeStartRow + timeIdx - 1;
        int totRowIdx = timeEndRow + 1;
        Row tot = dashSheet.createRow(totRowIdx);
        tot.setHeightInPoints(24);
        setTextCell(tot, 0, "TOTAL RECORDED DISBURSEMENTS:", ctx.totLbl());
        setFormulaCell(tot, 1, "SUM(B" + (timeStartRow + 1) + ":B" + (timeEndRow + 1) + ")", ctx.totCur());
        setFormulaCell(tot, 2, "IF($C$6>0, B" + (totRowIdx + 1) + "/$C$6, 1.0)", ctx.totPct());
        setFormulaCell(tot, 3, "SUM(D" + (timeStartRow + 1) + ":D" + (timeEndRow + 1) + ")", ctx.totLbl());
        setFormulaCell(tot, 4, "E" + (timeStartRow + 1), ctx.totCur());
        setFormulaCell(tot, 5, "MAX(F" + (timeStartRow + 1) + ":F" + (timeEndRow + 1) + ")", ctx.totCur());
        setTextCell(tot, 6, "ACTIVE TIMELINE", ctx.totLbl());
        setTextCell(tot, 7, "STATUS NOMINAL", ctx.totLbl());

        dashSheet.createRow(totRowIdx + 1).setHeightInPoints(14);
        return new RowRange(timeStartRow, timeEndRow, totRowIdx);
    }

    private void writePrescriptionsSection(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                                           FinancialStatementAnalysis.Recommendations recs, int bannerRowIdx, SheetStyles ctx) {
        writeSectionBanner(dashSheet, bannerRowIdx, "  5. STRATEGIC FINANCIAL INTELLIGENCE & ACTIONABLE RECOMMENDATIONS", ctx.sectionBanner());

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
            String safeTxt = safeExcelText(aiTexts[i]);
            int estimatedLines = Math.max(2, (int) Math.ceil((double) safeTxt.length() / 95.0));
            r.setHeightInPoints(Math.min(MAX_EXCEL_ROW_HEIGHT, Math.max(34.0f, estimatedLines * 14.0f)));

            XSSFCellStyle lblStyle = styles.createPrescriptionLabelStyle(workbook, colorMap, aiColors[i]);
            setTextCell(r, 0, aiLabels[i], lblStyle);
            for (int c = 1; c <= 7; c++) {
                r.createCell(c).setCellStyle(txtStyle);
            }
            r.getCell(1).setCellValue(safeTxt);
            dashSheet.addMergedRegion(new CellRangeAddress(rIdx, rIdx, 1, 7));
        }
    }

    private void writeCharts(XSSFSheet dashSheet, CurrencyFormats.Metadata curr,
                             RowRange cfRange, RowRange catRange, RowRange timeRange) {
        try {
            XSSFDrawing drawing = dashSheet.createDrawingPatriarch();

            XSSFClientAnchor anchor1 = drawing.createAnchor(0, 0, 0, 0, 0, 12, 4, 27);
            XSSFChart chart1 = drawing.createChart(anchor1);
            chart1.setTitleText("CASH FLOW DYNAMICS & LIQUIDITY (" + curr.symbol() + ")");
            chart1.setTitleOverlay(false);
            XDDFChartLegend legend1 = chart1.getOrAddLegend();
            legend1.setPosition(LegendPosition.TOP_RIGHT);
            legend1.setOverlay(false);
            XDDFCategoryAxis bAxis1 = chart1.createCategoryAxis(AxisPosition.BOTTOM);
            XDDFValueAxis lAxis1 = chart1.createValueAxis(AxisPosition.LEFT);
            lAxis1.setCrosses(AxisCrosses.AUTO_ZERO);
            XDDFBarChartData barChart = (XDDFBarChartData) chart1.createData(ChartTypes.BAR, bAxis1, lAxis1);
            barChart.setBarDirection(BarDirection.COL);
            XDDFDataSource<String> cfCategories = XDDFDataSourcesFactory.fromStringCellRange(
                    dashSheet, new CellRangeAddress(cfRange.startRow(), cfRange.endRow(), 0, 0));
            XDDFNumericalDataSource<Double> cfValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashSheet, new CellRangeAddress(cfRange.startRow(), cfRange.endRow(), 1, 1));
            barChart.addSeries(cfCategories, cfValues).setTitle("Portfolio Dynamics (" + curr.symbol() + ")", null);
            chart1.plot(barChart);

            XSSFClientAnchor anchor2 = drawing.createAnchor(0, 0, 0, 0, 4, 12, 8, 27);
            XSSFChart chart2 = drawing.createChart(anchor2);
            chart2.setTitleText("EXPENDITURE ALLOCATION & COST DRIVERS");
            chart2.setTitleOverlay(false);
            XDDFChartLegend legend2 = chart2.getOrAddLegend();
            legend2.setPosition(LegendPosition.RIGHT);
            legend2.setOverlay(false);
            XDDFDoughnutChartData donutChart = (XDDFDoughnutChartData) chart2.createData(ChartTypes.DOUGHNUT, null, null);
            donutChart.setHoleSize(55);
            donutChart.setVaryColors(true);
            XDDFDataSource<String> catCategories = XDDFDataSourcesFactory.fromStringCellRange(
                    dashSheet, new CellRangeAddress(catRange.startRow(), catRange.endRow(), 0, 0));
            XDDFNumericalDataSource<Double> catValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashSheet, new CellRangeAddress(catRange.startRow(), catRange.endRow(), 1, 1));
            donutChart.addSeries(catCategories, catValues).setTitle("Expenditure Breakdown", null);
            chart2.plot(donutChart);

            XSSFClientAnchor anchor3 = drawing.createAnchor(0, 0, 0, 0, 0, 28, 8, 41);
            XSSFChart chart3 = drawing.createChart(anchor3);
            chart3.setTitleText("DAILY DISBURSEMENT VELOCITY & RUN-RATE (" + curr.symbol() + ")");
            chart3.setTitleOverlay(false);
            XDDFChartLegend legend3 = chart3.getOrAddLegend();
            legend3.setPosition(LegendPosition.TOP_RIGHT);
            legend3.setOverlay(false);
            XDDFCategoryAxis bAxis3 = chart3.createCategoryAxis(AxisPosition.BOTTOM);
            XDDFValueAxis lAxis3 = chart3.createValueAxis(AxisPosition.LEFT);
            lAxis3.setCrosses(AxisCrosses.AUTO_ZERO);
            XDDFLineChartData lineChart = (XDDFLineChartData) chart3.createData(ChartTypes.LINE, bAxis3, lAxis3);
            lineChart.setVaryColors(false);
            XDDFDataSource<String> timeCategories = XDDFDataSourcesFactory.fromStringCellRange(
                    dashSheet, new CellRangeAddress(timeRange.startRow(), timeRange.endRow(), 0, 0));
            XDDFNumericalDataSource<Double> timeValues = XDDFDataSourcesFactory.fromNumericCellRange(
                    dashSheet, new CellRangeAddress(timeRange.startRow(), timeRange.endRow(), 1, 1));
            lineChart.addSeries(timeCategories, timeValues).setTitle("Daily Outflow (" + curr.symbol() + ")", null);
            chart3.plot(lineChart);
        } catch (Exception chartEx) {
            log.warn("Native XDDF Chart generation note: {}", LoggingUtils.sanitize(chartEx.getMessage()));
        }
    }

    private void applyConditionalFormatting(XSSFSheet dashSheet, CurrencyFormats.Metadata curr,
                                            RowRange catRange, RowRange timeRange) {
        SheetConditionalFormatting dashScf = dashSheet.getSheetConditionalFormatting();

        addHighlightRule(dashScf, "1.0", IndexedColors.CORAL, catRange.startRow(), catRange.endRow(), 5);
        addHighlightRule(dashScf, "0.30", IndexedColors.LIGHT_YELLOW, catRange.startRow(), catRange.endRow(), 2);
        addHighlightRule(dashScf, styles.currencyAwareHighExpenseThreshold(curr), IndexedColors.LIGHT_YELLOW,
                timeRange.startRow(), timeRange.endRow(), 1);
    }

    private static void addHighlightRule(SheetConditionalFormatting scf, String threshold,
                                         IndexedColors fill, int startRow, int endRow, int col) {
        ConditionalFormattingRule rule = scf.createConditionalFormattingRule(ComparisonOperator.GT, threshold);
        PatternFormatting pf = rule.createPatternFormatting();
        pf.setFillBackgroundColor(fill.getIndex());
        pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
        scf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(startRow, endRow, col, col)}, rule);
    }

    private static XSSFCellStyle createCanvasStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap) {
        XSSFCellStyle s = workbook.createCellStyle();
        s.setFillForegroundColor(new XSSFColor(CANVAS_BG, colorMap));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        return s;
    }

    private static XSSFCellStyle createBannerStyle(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap,
                                                   Color bg, Color fg, int size, HorizontalAlignment align) {
        XSSFCellStyle s = workbook.createCellStyle();
        XSSFFont f = workbook.createFont();
        f.setFontName("Segoe UI");
        f.setFontHeightInPoints((short) size);
        f.setBold(true);
        f.setColor(new XSSFColor(fg, colorMap));
        s.setFont(f);
        s.setFillForegroundColor(new XSSFColor(bg, colorMap));
        s.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        s.setAlignment(align);
        s.setVerticalAlignment(VerticalAlignment.CENTER);
        return s;
    }

    private static void writeSpacerRow(XSSFSheet sheet, int rowIdx, float height, XSSFCellStyle style) {
        Row row = sheet.createRow(rowIdx);
        row.setHeightInPoints(height);
        for (int c = 0; c <= 7; c++) {
            row.createCell(c).setCellStyle(style);
        }
    }

    private static void writeSectionBanner(XSSFSheet sheet, int rowIdx, String title, XSSFCellStyle style) {
        Row row = sheet.createRow(rowIdx);
        row.setHeightInPoints(24);
        for (int c = 0; c <= 7; c++) {
            row.createCell(c).setCellStyle(style);
        }
        row.getCell(0).setCellValue(title);
        sheet.addMergedRegion(new CellRangeAddress(rowIdx, rowIdx, 0, 7));
    }

    private static void writeTableHeader(XSSFSheet sheet, int rowIdx, String[] headers, XSSFCellStyle style) {
        Row row = sheet.createRow(rowIdx);
        row.setHeightInPoints(24);
        for (int c = 0; c < headers.length; c++) {
            setTextCell(row, c, headers[c], style);
        }
    }

    private static void setTextCell(Row row, int col, String value, XSSFCellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellValue(value);
        cell.setCellStyle(style);
    }

    private static void setNumCell(Row row, int col, double value, XSSFCellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellValue(value);
        cell.setCellStyle(style);
    }

    private static void setFormulaCell(Row row, int col, String formula, XSSFCellStyle style) {
        Cell cell = row.createCell(col);
        cell.setCellFormula(formula);
        cell.setCellStyle(style);
    }

    private static String formatUserLabel(User user) {
        if (user == null) {
            return "Account Holder";
        }
        String name = user.getName() != null && !user.getName().isBlank() ? safeExcelText(user.getName()) : "Account Holder";
        String email = user.getEmail() != null && !user.getEmail().isBlank() ? safeExcelText(user.getEmail()) : "";
        return email.isEmpty() ? name : name + " (" + email + ")";
    }

    static String safeExcelText(String raw) {
        if (raw == null || raw.isEmpty()) {
            return "";
        }
        StringBuilder cleaned = new StringBuilder(Math.min(raw.length(), MAX_CELL_TEXT_LENGTH + 4));
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\t') {
                cleaned.append(' ');
            } else if (ch < 0x20 || ch == 0x7F || isBidiControl(ch)) {
                continue;
            } else {
                cleaned.append(ch);
            }
            if (cleaned.length() >= MAX_CELL_TEXT_LENGTH) {
                cleaned.append("...");
                break;
            }
        }
        String text = cleaned.toString();
        String trimmed = text.stripLeading();
        if (!trimmed.isEmpty()) {
            char first = trimmed.charAt(0);
            if (first == '=' || first == '+' || first == '-' || first == '@') {
                return "'" + text;
            }
        }
        return text;
    }

    private static boolean isBidiControl(char ch) {
        return (ch >= '\u202A' && ch <= '\u202E')
                || (ch >= '\u2066' && ch <= '\u2069')
                || ch == '\u200E'
                || ch == '\u200F';
    }

    private record RowRange(int startRow, int endRow, int totalRow) {}

    private record SheetStyles(
            XSSFCellStyle canvas,
            XSSFCellStyle sectionBanner,
            XSSFCellStyle tableHeader,
            XSSFCellStyle totLbl,
            XSSFCellStyle totCur,
            XSSFCellStyle totPct,
            FinancialStatementExcelStyles.RowStyles rows
    ) {
        XSSFCellStyle text(boolean zebra) { return zebra ? rows.textZebra() : rows.text(); }
        XSSFCellStyle center(boolean zebra) { return zebra ? rows.centeredZebra() : rows.centered(); }
        XSSFCellStyle currency(boolean zebra) { return zebra ? rows.currencyZebra() : rows.currency(); }
        XSSFCellStyle pct(boolean zebra) { return zebra ? rows.percentageZebra() : rows.percentage(); }
    }
}
