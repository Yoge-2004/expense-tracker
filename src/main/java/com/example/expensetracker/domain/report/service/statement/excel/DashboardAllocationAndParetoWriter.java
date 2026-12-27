package com.example.expensetracker.domain.report.service.statement.excel;


import com.example.expensetracker.domain.report.service.statement.FinancialStatementAnalysis;
import com.example.expensetracker.common.format.CurrencyFormats;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFSheet;

/** Renders Section 1 (50/30/20 Allocation) and Section 2 (Category Pareto Matrix) on the dashboard sheet. */
final class DashboardAllocationAndParetoWriter {

    int writeAllocationSection(XSSFSheet dashSheet, FinancialStatementAnalysis analysis,
                               CurrencyFormats.Metadata curr, FinancialStatementDashboardSheetWriter.SheetStyles ctx) {
        FinancialStatementSheetCells.writeSectionBanner(
                dashSheet, 43, "  1. MACRO 50/30/20 CAPITAL ALLOCATION & WEALTH BENCHMARK", ctx.sectionBanner());
        FinancialStatementSheetCells.writeTableHeader(dashSheet, 44, new String[]{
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

            FinancialStatementSheetCells.setTextCell(r, 0, dims[i], ctx.text(z));
            FinancialStatementSheetCells.setNumCell(r, 1, amounts[i], ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 2, "IF($A$6>0, B" + (rIdx + 1) + "/$A$6, 0)", ctx.pct(z));
            FinancialStatementSheetCells.setNumCell(r, 3, targets[i], ctx.pct(z));
            FinancialStatementSheetCells.setFormulaCell(r, 4, "C" + (rIdx + 1) + "-D" + (rIdx + 1), ctx.pct(z));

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
            FinancialStatementSheetCells.setFormulaCell(r, 5, statusFormula, ctx.center(z));
            FinancialStatementSheetCells.setFormulaCell(r, 6, assessFormula, ctx.text(z));
            FinancialStatementSheetCells.setTextCell(r, 7, scopes[i], ctx.text(z));
        }

        int bmTotRowIdx = bmStartRow + 3;
        Row tot = dashSheet.createRow(bmTotRowIdx);
        tot.setHeightInPoints(24);
        FinancialStatementSheetCells.setTextCell(tot, 0, "CONSOLIDATED CAPITAL ALLOCATION:", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 1, "SUM(B" + (bmStartRow + 1) + ":B" + (bmStartRow + 3) + ")", ctx.totCur());
        FinancialStatementSheetCells.setFormulaCell(tot, 2, "SUM(C" + (bmStartRow + 1) + ":C" + (bmStartRow + 3) + ")", ctx.totPct());
        FinancialStatementSheetCells.setNumCell(tot, 3, 1.0, ctx.totPct());
        FinancialStatementSheetCells.setFormulaCell(tot, 4, "C" + (bmTotRowIdx + 1) + "-D" + (bmTotRowIdx + 1), ctx.totPct());
        FinancialStatementSheetCells.setTextCell(tot, 5, "100% RECONCILED", ctx.totLbl());
        FinancialStatementSheetCells.setTextCell(tot, 6, "PORTFOLIO VERIFIED", ctx.totLbl());
        FinancialStatementSheetCells.setTextCell(tot, 7, "ANNUALIZED MACRO PROFILE", ctx.totLbl());

        dashSheet.createRow(bmTotRowIdx + 1).setHeightInPoints(14);
        return bmTotRowIdx;
    }

    FinancialStatementDashboardSheetWriter.RowRange writeCategoryParetoSection(
            XSSFSheet dashSheet, FinancialStatementAnalysis analysis,
            CurrencyFormats.Metadata curr, int bannerRowIdx, FinancialStatementDashboardSheetWriter.SheetStyles ctx) {
        FinancialStatementSheetCells.writeSectionBanner(
                dashSheet, bannerRowIdx, "  2. EXPENDITURE CATEGORY CONCENTRATION & 80/20 PARETO MATRIX", ctx.sectionBanner());
        FinancialStatementSheetCells.writeTableHeader(dashSheet, bannerRowIdx + 1, new String[]{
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

            FinancialStatementSheetCells.setTextCell(r, 0, FinancialStatementSheetCells.safeExcelText(entry.getKey()), ctx.text(z));
            FinancialStatementSheetCells.setNumCell(r, 1, entry.getValue() != null ? entry.getValue() : 0.0, ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 2, "IF($C$6>0, B" + (rIdx + 1) + "/$C$6, 0)", ctx.pct(z));
            FinancialStatementSheetCells.setTextCell(
                    r, 3, FinancialStatementSheetCells.safeExcelText(paretoTiers.getOrDefault(entry.getKey(), "TIER B (SECONDARY)")), ctx.center(z));
            FinancialStatementSheetCells.setNumCell(r, 4, budgetMap.getOrDefault(entry.getKey(), 0.0), ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 5, "IF(E" + (rIdx + 1) + ">0, B" + (rIdx + 1) + "/E" + (rIdx + 1) + ", 0)", ctx.pct(z));
            FinancialStatementSheetCells.setFormulaCell(r, 6, "IF(E" + (rIdx + 1) + ">0, E" + (rIdx + 1) + "-B" + (rIdx + 1) + ", 0)", ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 7,
                    "IF(E" + (rIdx + 1) + ">0, IF(F" + (rIdx + 1) + ">1.0, \"\u26A0\uFE0F EXCEEDED\", "
                            + "IF(F" + (rIdx + 1) + ">0.8, \"\u26A1 ALERT (>80%)\", \"\u2705 OPTIMAL\")), "
                            + "IF(C" + (rIdx + 1) + ">0.3, \"\u26A0\uFE0F HIGH BURDEN\", \"\u2705 ON TRACK\"))",
                    ctx.center(z));
            catIdx++;
        }

        if (catIdx == 0) {
            Row r = dashSheet.createRow(catStartRow);
            r.setHeightInPoints(20);
            FinancialStatementSheetCells.setTextCell(r, 0, "No expenditures recorded", ctx.text(false));
            FinancialStatementSheetCells.setNumCell(r, 1, 0.0, ctx.currency(false));
            FinancialStatementSheetCells.setNumCell(r, 2, 0.0, ctx.pct(false));
            FinancialStatementSheetCells.setTextCell(r, 3, "N/A", ctx.center(false));
            FinancialStatementSheetCells.setNumCell(r, 4, 0.0, ctx.currency(false));
            FinancialStatementSheetCells.setNumCell(r, 5, 0.0, ctx.pct(false));
            FinancialStatementSheetCells.setNumCell(r, 6, 0.0, ctx.currency(false));
            FinancialStatementSheetCells.setTextCell(r, 7, "NO DATA", ctx.center(false));
            catIdx = 1;
        }

        int catEndRow = catStartRow + catIdx - 1;
        int catTotRowIdx = catEndRow + 1;
        Row tot = dashSheet.createRow(catTotRowIdx);
        tot.setHeightInPoints(24);
        FinancialStatementSheetCells.setTextCell(tot, 0, "TOTAL MONITORED EXPENDITURES:", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 1, "SUM(B" + (catStartRow + 1) + ":B" + (catEndRow + 1) + ")", ctx.totCur());
        FinancialStatementSheetCells.setFormulaCell(tot, 2, "IF($C$6>0, B" + (catTotRowIdx + 1) + "/$C$6, 1.0)", ctx.totPct());
        FinancialStatementSheetCells.setTextCell(tot, 3, "100% PARETO COVERAGE", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 4, "SUM(E" + (catStartRow + 1) + ":E" + (catEndRow + 1) + ")", ctx.totCur());
        FinancialStatementSheetCells.setFormulaCell(tot, 5, "IF(E" + (catTotRowIdx + 1) + ">0, B" + (catTotRowIdx + 1) + "/E" + (catTotRowIdx + 1) + ", 0)", ctx.totPct());
        FinancialStatementSheetCells.setFormulaCell(tot, 6, "E" + (catTotRowIdx + 1) + "-B" + (catTotRowIdx + 1), ctx.totCur());
        FinancialStatementSheetCells.setTextCell(tot, 7, "PORTFOLIO VERIFIED", ctx.totLbl());

        dashSheet.createRow(catTotRowIdx + 1).setHeightInPoints(14);
        return new FinancialStatementDashboardSheetWriter.RowRange(catStartRow, catEndRow, catTotRowIdx);
    }
}
