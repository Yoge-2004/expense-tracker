package com.example.expensetracker.domain.report.service.statement.excel;


import com.example.expensetracker.domain.report.service.statement.FinancialStatementAnalysis;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementWorkbookData;
import com.example.expensetracker.common.format.CurrencyFormats;
import java.time.LocalDate;
import java.util.Map;
import java.util.NavigableMap;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFSheet;

/** Renders Section 3 (Cash Flow Dynamics) and Section 4 (Chronological Outflow Timeline) on the dashboard sheet. */
final class DashboardCashFlowAndTimelineWriter {

    FinancialStatementDashboardSheetWriter.RowRange writeCashFlowSection(
            XSSFSheet dashSheet, FinancialStatementWorkbookData data,
            FinancialStatementAnalysis analysis, CurrencyFormats.Metadata curr,
            int bannerRowIdx, FinancialStatementDashboardSheetWriter.SheetStyles ctx) {
        FinancialStatementSheetCells.writeSectionBanner(
                dashSheet, bannerRowIdx, "  3. PORTFOLIO CASH FLOW DYNAMICS & LIQUIDITY LEDGER", ctx.sectionBanner());
        FinancialStatementSheetCells.writeTableHeader(dashSheet, bannerRowIdx + 1, new String[]{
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

            FinancialStatementSheetCells.setTextCell(r, 0, cfLabels[i], ctx.text(z));
            FinancialStatementSheetCells.setFormulaCell(r, 1, cfFormulas[i], ctx.currency(z));
            FinancialStatementSheetCells.setTextCell(r, 2, cfDirs[i], ctx.center(z));
            FinancialStatementSheetCells.setTextCell(r, 3, cfClasses[i], ctx.center(z));
            if (i == 0) {
                FinancialStatementSheetCells.setNumCell(r, 4, 1.0, ctx.pct(false));
            } else {
                FinancialStatementSheetCells.setFormulaCell(r, 4, "IF($A$6>0, B" + (rIdx + 1) + "/$A$6, 0)", ctx.pct(z));
            }
            FinancialStatementSheetCells.setFormulaCell(r, 5, "IF(" + activeDays + ">0, B" + (rIdx + 1) + "/" + activeDays + "*30.4, 0)", ctx.currency(z));
            FinancialStatementSheetCells.setTextCell(r, 6, cfImpacts[i], ctx.center(z));
            FinancialStatementSheetCells.setFormulaCell(r, 7, cfStratFormulas[i], ctx.center(z));
        }

        int cfEndRow = cfStartRow + 3;
        int totRowIdx = cfStartRow + 4;
        Row tot = dashSheet.createRow(totRowIdx);
        tot.setHeightInPoints(24);
        FinancialStatementSheetCells.setTextCell(tot, 0, "CONSOLIDATED CAPITAL POSITION:", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 1, "E6", ctx.totCur());
        FinancialStatementSheetCells.setTextCell(tot, 2, "NET POSITION", ctx.totLbl());
        FinancialStatementSheetCells.setTextCell(tot, 3, "Balance Sheet", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 4, "IF($A$6>0, B" + (totRowIdx + 1) + "/$A$6, 0)", ctx.totPct());
        FinancialStatementSheetCells.setFormulaCell(tot, 5, "IF(" + activeDays + ">0, B" + (totRowIdx + 1) + "/" + activeDays + "*30.4, 0)", ctx.totCur());
        FinancialStatementSheetCells.setTextCell(tot, 6, "VERIFIED", ctx.totLbl());
        FinancialStatementSheetCells.setTextCell(tot, 7, "STATUS NOMINAL", ctx.totLbl());

        dashSheet.createRow(totRowIdx + 1).setHeightInPoints(14);
        return new FinancialStatementDashboardSheetWriter.RowRange(cfStartRow, cfEndRow, totRowIdx);
    }

    FinancialStatementDashboardSheetWriter.RowRange writeTimelineSection(
            XSSFSheet dashSheet, FinancialStatementAnalysis analysis,
            CurrencyFormats.Metadata curr, LocalDate today,
            int bannerRowIdx, FinancialStatementDashboardSheetWriter.SheetStyles ctx) {
        FinancialStatementSheetCells.writeSectionBanner(
                dashSheet, bannerRowIdx, "  4. CHRONOLOGICAL CASH OUTFLOW RUN-RATE & TIMELINE", ctx.sectionBanner());
        FinancialStatementSheetCells.writeTableHeader(dashSheet, bannerRowIdx + 1, new String[]{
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

            FinancialStatementSheetCells.setTextCell(r, 0, FinancialStatementSheetCells.safeExcelText(entry.getKey()), ctx.center(z));
            FinancialStatementSheetCells.setNumCell(r, 1, entry.getValue() != null ? entry.getValue() : 0.0, ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 2, "IF($C$6>0, B" + (rIdx + 1) + "/$C$6, 0)", ctx.pct(z));
            FinancialStatementSheetCells.setFormulaCell(r, 3, "COUNTIF(Expenses!B:B, A" + (rIdx + 1) + ")", ctx.center(z));
            FinancialStatementSheetCells.setFormulaCell(r, 4, "IF($C$6>0, $C$6/" + totalDailyEntries + ", 0)", ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 5, "B" + (rIdx + 1) + "-E" + (rIdx + 1), ctx.currency(z));
            FinancialStatementSheetCells.setFormulaCell(r, 6,
                    "IF(B" + (rIdx + 1) + ">E" + (rIdx + 1) + "*1.5, \"\u26A1 HIGH SURGE\", "
                            + "IF(B" + (rIdx + 1) + ">E" + (rIdx + 1) + ", \"\u25B2 ELEVATED\", \"\u25BC CONTROLLED\"))",
                    ctx.center(z));
            FinancialStatementSheetCells.setFormulaCell(r, 7,
                    "IF(B" + (rIdx + 1) + ">E" + (rIdx + 1) + "*1.5, \"\u26A0\uFE0F REVIEW TRANSACTIONS\", \"\u2705 NOMINAL RUN-RATE\")",
                    ctx.center(z));
            timeIdx++;
        }

        if (timeIdx == 0) {
            Row r = dashSheet.createRow(timeStartRow);
            r.setHeightInPoints(20);
            FinancialStatementSheetCells.setTextCell(r, 0, today.toString(), ctx.center(false));
            FinancialStatementSheetCells.setNumCell(r, 1, 0.0, ctx.currency(false));
            FinancialStatementSheetCells.setNumCell(r, 2, 0.0, ctx.pct(false));
            FinancialStatementSheetCells.setNumCell(r, 3, 0.0, ctx.center(false));
            FinancialStatementSheetCells.setNumCell(r, 4, 0.0, ctx.currency(false));
            FinancialStatementSheetCells.setNumCell(r, 5, 0.0, ctx.currency(false));
            FinancialStatementSheetCells.setTextCell(r, 6, "NO ACTIVITY", ctx.center(false));
            FinancialStatementSheetCells.setTextCell(r, 7, "NOMINAL", ctx.center(false));
            timeIdx = 1;
        }

        int timeEndRow = timeStartRow + timeIdx - 1;
        int totRowIdx = timeEndRow + 1;
        Row tot = dashSheet.createRow(totRowIdx);
        tot.setHeightInPoints(24);
        FinancialStatementSheetCells.setTextCell(tot, 0, "TOTAL RECORDED DISBURSEMENTS:", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 1, "SUM(B" + (timeStartRow + 1) + ":B" + (timeEndRow + 1) + ")", ctx.totCur());
        FinancialStatementSheetCells.setFormulaCell(tot, 2, "IF($C$6>0, B" + (totRowIdx + 1) + "/$C$6, 1.0)", ctx.totPct());
        FinancialStatementSheetCells.setFormulaCell(tot, 3, "SUM(D" + (timeStartRow + 1) + ":D" + (timeEndRow + 1) + ")", ctx.totLbl());
        FinancialStatementSheetCells.setFormulaCell(tot, 4, "E" + (timeStartRow + 1), ctx.totCur());
        FinancialStatementSheetCells.setFormulaCell(tot, 5, "MAX(F" + (timeStartRow + 1) + ":F" + (timeEndRow + 1) + ")", ctx.totCur());
        FinancialStatementSheetCells.setTextCell(tot, 6, "ACTIVE TIMELINE", ctx.totLbl());
        FinancialStatementSheetCells.setTextCell(tot, 7, "STATUS NOMINAL", ctx.totLbl());

        dashSheet.createRow(totRowIdx + 1).setHeightInPoints(14);
        return new FinancialStatementDashboardSheetWriter.RowRange(timeStartRow, timeEndRow, totRowIdx);
    }
}
