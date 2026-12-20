package com.example.expensetracker.domain.report.service.executive;


import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xddf.usermodel.chart.*;
import org.apache.poi.xssf.usermodel.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.model.LoanType;



/**
 * Dedicated generator for multi-tab executive financial Excel dashboards with charts and formatting.
 */
@Slf4j
@Component
public class ExecutiveExcelReportGenerator implements ReportExportStrategy {

    private static final org.springframework.http.MediaType XLSX =
            org.springframework.http.MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    @Override
    public String format() {
        return "excel";
    }

    @Override
    public org.springframework.http.MediaType mediaType() {
        return XLSX;
    }

    @Override
    public String filename(ExecutiveReportDateRange range) {
        return "ExpenseTracker_Executive_Dashboard.xlsx";
    }

    @Override
    public byte[] generate(ExecutiveReportData data, ExecutiveReportDateRange range, String currency, String userName) {
        return generate(data, range, currency);
    }

    public byte[] generate(ExecutiveReportData d, ExecutiveReportDateRange range, String currency) {
        String symbol = symbol(currency);
        BigDecimal spend = d.spend();
        BigDecimal income = d.income();
        BigDecimal net = income.subtract(spend);

        try (XSSFWorkbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            // Power BI Executive Styles
            XSSFCellStyle hero = style(wb, "0F1E36", "FFFFFF", true, 15, HorizontalAlignment.CENTER, false);
            XSSFCellStyle subHero = style(wb, "1E293B", "94A3B8", true, 9, HorizontalAlignment.CENTER, false);

            XSSFCellStyle tblHeader = style(wb, "1E293B", "FFFFFF", true, 10, HorizontalAlignment.LEFT, true);
            XSSFCellStyle tblHeaderRight = style(wb, "1E293B", "FFFFFF", true, 10, HorizontalAlignment.RIGHT, true);
            XSSFCellStyle tblHeaderCenter = style(wb, "1E293B", "FFFFFF", true, 10, HorizontalAlignment.CENTER, true);

            XSSFCellStyle dataLeft = style(wb, "FFFFFF", "0F172A", false, 10, HorizontalAlignment.LEFT, true);
            XSSFCellStyle dataLeftZebra = style(wb, "F8FAFC", "0F172A", false, 10, HorizontalAlignment.LEFT, true);

            XSSFCellStyle dataCenter = style(wb, "FFFFFF", "0F172A", false, 10, HorizontalAlignment.CENTER, true);
            XSSFCellStyle dataCenterZebra = style(wb, "F8FAFC", "0F172A", false, 10, HorizontalAlignment.CENTER, true);

            String moneyFormat = "\"" + symbol + " \"#,##0.00;(\"" + symbol + " \"#,##0.00);\"-\"";
            short moneyFormatIdx = wb.createDataFormat().getFormat(moneyFormat);

            XSSFCellStyle dataMoney = style(wb, "FFFFFF", "0F172A", false, 10, HorizontalAlignment.RIGHT, true);
            dataMoney.setDataFormat(moneyFormatIdx);
            XSSFCellStyle dataMoneyZebra = style(wb, "F8FAFC", "0F172A", false, 10, HorizontalAlignment.RIGHT, true);
            dataMoneyZebra.setDataFormat(moneyFormatIdx);

            short pctFormatIdx = wb.createDataFormat().getFormat("0.0%");
            XSSFCellStyle dataPct = style(wb, "FFFFFF", "0F172A", false, 10, HorizontalAlignment.RIGHT, true);
            dataPct.setDataFormat(pctFormatIdx);
            XSSFCellStyle dataPctZebra = style(wb, "F8FAFC", "0F172A", false, 10, HorizontalAlignment.RIGHT, true);
            dataPctZebra.setDataFormat(pctFormatIdx);

            XSSFCellStyle totalLabelStyle = style(wb, "F1F5F9", "0F172A", true, 10, HorizontalAlignment.RIGHT, true);
            XSSFCellStyle totalMoneyStyle = style(wb, "F1F5F9", "0F172A", true, 10, HorizontalAlignment.RIGHT, true);
            totalMoneyStyle.setDataFormat(moneyFormatIdx);
            totalMoneyStyle.setBorderBottom(BorderStyle.DOUBLE);

            // KPI Card Styles for Executive Dashboard
            XSSFCellStyle kpiCardHeader = style(wb, "F8FAFC", "64748B", true, 9, HorizontalAlignment.CENTER, true);
            XSSFCellStyle kpiInflowVal = style(wb, "ECFDF5", "059669", true, 15, HorizontalAlignment.CENTER, true);
            kpiInflowVal.setDataFormat(moneyFormatIdx);
            XSSFCellStyle kpiSpendVal = style(wb, "FEF2F2", "DC2626", true, 15, HorizontalAlignment.CENTER, true);
            kpiSpendVal.setDataFormat(moneyFormatIdx);
            XSSFCellStyle kpiNetVal = style(wb, net.signum() >= 0 ? "ECFDF5" : "FEF2F2", net.signum() >= 0 ? "059669" : "DC2626", true, 15, HorizontalAlignment.CENTER, true);
            kpiNetVal.setDataFormat(moneyFormatIdx);
            XSSFCellStyle kpiTxVal = style(wb, "F1F5F9", "0284C7", true, 15, HorizontalAlignment.CENTER, true);
            XSSFCellStyle kpiFooter = style(wb, "F8FAFC", "94A3B8", false, 8, HorizontalAlignment.CENTER, true);

            // 1. EXECUTIVE DASHBOARD SHEET
            XSSFSheet dashboard = wb.createSheet("Executive Dashboard");
            setTab(dashboard, "4F46E5");
            dashboard.setDisplayGridlines(false);

            // Hero Banner (Rows 0-1)
            for (int r = 0; r <= 1; r++) {
                Row row = dashboard.createRow(r);
                row.setHeightInPoints(r == 0 ? 22 : 18);
                for (int c = 0; c < 8; c++) put(dashboard, r, c, "", hero);
            }
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(0, 1, 0, 7));
            put(dashboard, 0, 0, "EXPENSETRACKER | EXECUTIVE FINANCIAL DASHBOARD", hero);

            // Sub-Banner (Row 2)
            Row subRow = dashboard.createRow(2);
            subRow.setHeightInPoints(20);
            for (int c = 0; c < 8; c++) put(dashboard, 2, c, "", subHero);
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(2, 2, 0, 7));
            put(dashboard, 2, 0, "POWER BI EXECUTIVE AUDIT  |  PERIOD: " + range.label().toUpperCase() + "  |  BASE CURRENCY: " + symbol + "  |  GENERATED: " + LocalDate.now(), subHero);

            // Spacer Row 3
            dashboard.createRow(3).setHeightInPoints(10);

            // Power BI 4-Card Metric Ribbon (Rows 4, 5, 6)
            dashboard.createRow(4).setHeightInPoints(18);
            dashboard.createRow(5).setHeightInPoints(30);
            dashboard.createRow(6).setHeightInPoints(16);

            // Card 1: TOTAL INFLOW (Cols 0-1)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(4, 4, 0, 1));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(5, 5, 0, 1));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(6, 6, 0, 1));
            put(dashboard, 4, 0, "▲ TOTAL INFLOW", kpiCardHeader);
            put(dashboard, 4, 1, "", kpiCardHeader);
            put(dashboard, 5, 0, income, kpiInflowVal);
            put(dashboard, 5, 1, "", kpiInflowVal);
            put(dashboard, 6, 0, "Verified incoming revenue streams", kpiFooter);
            put(dashboard, 6, 1, "", kpiFooter);

            // Card 2: TOTAL SPEND (Cols 2-3)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(4, 4, 2, 3));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(5, 5, 2, 3));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(6, 6, 2, 3));
            put(dashboard, 4, 2, "▼ TOTAL SPEND", kpiCardHeader);
            put(dashboard, 4, 3, "", kpiCardHeader);
            put(dashboard, 5, 2, spend, kpiSpendVal);
            put(dashboard, 5, 3, "", kpiSpendVal);
            put(dashboard, 6, 2, "Discretionary & operating outflow", kpiFooter);
            put(dashboard, 6, 3, "", kpiFooter);

            // Card 3: NET CASH FLOW (Cols 4-5)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(4, 4, 4, 5));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(5, 5, 4, 5));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(6, 6, 4, 5));
            put(dashboard, 4, 4, "◆ NET CASH FLOW", kpiCardHeader);
            put(dashboard, 4, 5, "", kpiCardHeader);
            put(dashboard, 5, 4, net, kpiNetVal);
            put(dashboard, 5, 5, "", kpiNetVal);
            put(dashboard, 6, 4, net.signum() >= 0 ? "Net surplus retained" : "Net operating deficit", kpiFooter);
            put(dashboard, 6, 5, "", kpiFooter);

            // Card 4: CAPITAL RETENTION RATE (Cols 6-7)
            double savingsRate = income.compareTo(BigDecimal.ZERO) > 0
                    ? Math.max(0.0, net.divide(income, 4, RoundingMode.HALF_UP).doubleValue()) : 0.0;
            XSSFCellStyle kpiSavingsVal = style(wb,
                    savingsRate >= 0.20 ? "ECFDF5" : (savingsRate > 0 ? "FFFBEB" : "FEF2F2"),
                    savingsRate >= 0.20 ? "059669" : (savingsRate > 0 ? "D97706" : "DC2626"),
                    true, 15, HorizontalAlignment.CENTER, true);
            kpiSavingsVal.setDataFormat(pctFormatIdx);

            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(4, 4, 6, 7));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(5, 5, 6, 7));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(6, 6, 6, 7));
            put(dashboard, 4, 6, "SAVINGS RETENTION RATE", kpiCardHeader);
            put(dashboard, 4, 7, "", kpiCardHeader);
            put(dashboard, 5, 6, savingsRate, kpiSavingsVal);
            put(dashboard, 5, 7, "", kpiSavingsVal);
            put(dashboard, 6, 6, "Target Benchmark: >= 20.0%", kpiFooter);
            put(dashboard, 6, 7, "", kpiFooter);

            // Spacer Row 7
            dashboard.createRow(7).setHeightInPoints(8);

            // Secondary 4-Card Resilience & Velocity Ribbon (Rows 8, 9, 10 across Cols 0-7)
            dashboard.createRow(8).setHeightInPoints(18);
            dashboard.createRow(9).setHeightInPoints(28);
            dashboard.createRow(10).setHeightInPoints(16);

            // Health Resilience Score calculation
            int resilienceScore = 65;
            if (savingsRate >= 0.20) resilienceScore += 20;
            else if (savingsRate >= 0.10) resilienceScore += 10;
            else if (net.signum() < 0) resilienceScore -= 20;
            if (d.budgets.stream().allMatch(b -> b.getLimitAmount().compareTo(BigDecimal.ZERO) > 0)) resilienceScore += 10;
            resilienceScore = Math.clamp(resilienceScore, 15, 99);

            // Daily Burn Calculation
            int activeDays = d.expenses.isEmpty() ? 1 : 30;
            BigDecimal dailyBurn = spend.divide(BigDecimal.valueOf(activeDays), 2, RoundingMode.HALF_UP);

            // Total liquid savings
            BigDecimal totalSaved = d.savingsGoals.stream()
                    .map(g -> nz(g.getCurrentAmount()))
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            double runwayMonths = (spend.compareTo(BigDecimal.ZERO) > 0 && totalSaved.compareTo(BigDecimal.ZERO) > 0)
                    ? totalSaved.divide(spend, 1, RoundingMode.HALF_UP).doubleValue() : 0.0;

            // Card 5: RESILIENCE SCORE (Cols 0-1)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(8, 8, 0, 1));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(9, 9, 0, 1));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(10, 10, 0, 1));
            put(dashboard, 8, 0, "FINANCIAL RESILIENCE SCORE", kpiCardHeader);
            put(dashboard, 8, 1, "", kpiCardHeader);
            put(dashboard, 9, 0, resilienceScore + " / 100", kpiInflowVal);
            put(dashboard, 9, 1, "", kpiInflowVal);
            put(dashboard, 10, 0, resilienceScore >= 80 ? "Grade A - Robust Stability" : "Grade B - Controlled Exposure", kpiFooter);
            put(dashboard, 10, 1, "", kpiFooter);

            // Card 6: DAILY CASH BURN VELOCITY (Cols 2-3)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(8, 8, 2, 3));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(9, 9, 2, 3));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(10, 10, 2, 3));
            put(dashboard, 8, 2, "DAILY CASH BURN RATE", kpiCardHeader);
            put(dashboard, 8, 3, "", kpiCardHeader);
            put(dashboard, 9, 2, dailyBurn, kpiSpendVal);
            put(dashboard, 9, 3, "", kpiSpendVal);
            put(dashboard, 10, 2, "Outflow velocity per 24 hours", kpiFooter);
            put(dashboard, 10, 3, "", kpiFooter);

            // Card 7: EMERGENCY SAVINGS RUNWAY (Cols 4-5)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(8, 8, 4, 5));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(9, 9, 4, 5));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(10, 10, 4, 5));
            put(dashboard, 8, 4, "EMERGENCY RESERVES RUNWAY", kpiCardHeader);
            put(dashboard, 8, 5, "", kpiCardHeader);
            put(dashboard, 9, 4, String.format(Locale.US, "%.1f Months", runwayMonths), kpiNetVal);
            put(dashboard, 9, 5, "", kpiNetVal);
            put(dashboard, 10, 4, "Buffer based on liquid savings", kpiFooter);
            put(dashboard, 10, 5, "", kpiFooter);

            // Card 8: VERIFIED TRANSACTIONS (Cols 6-7)
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(8, 8, 6, 7));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(9, 9, 6, 7));
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(10, 10, 6, 7));
            put(dashboard, 8, 6, "VERIFIED TRANSACTIONS", kpiCardHeader);
            put(dashboard, 8, 7, "", kpiCardHeader);
            put(dashboard, 9, 6, d.expenses.size() + d.incomes.size(), kpiTxVal);
            put(dashboard, 9, 7, "", kpiTxVal);
            put(dashboard, 10, 6, "Dual ledger reconciled", kpiFooter);
            put(dashboard, 10, 7, "", kpiFooter);

            // Spacer Row 11
            dashboard.createRow(11).setHeightInPoints(10);
            dashboard.createFreezePane(0, 11);

            // SECTION 1: Category Distribution Matrix (Cols 0-3) vs Telemetry & Insights (Cols 4-7)
            put(dashboard, 12, 0, "CATEGORY (PARETO 80/20)", tblHeader);
            put(dashboard, 12, 1, "ITEMS", tblHeaderRight);
            put(dashboard, 12, 2, "OUTFLOW (" + symbol + ")", tblHeaderRight);
            put(dashboard, 12, 3, "SHARE %", tblHeaderRight);

            // Group expenses by category
            Map<String, List<Expense>> catMap = d.expenses.stream()
                    .collect(Collectors.groupingBy(e -> categoryName(e.getCategory())));
            List<Map.Entry<String, List<Expense>>> sortedCats = catMap.entrySet().stream()
                    .sorted((a, b) -> {
                        BigDecimal sumA = a.getValue().stream().map(e -> nz(e.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
                        BigDecimal sumB = b.getValue().stream().map(e -> nz(e.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
                        return sumB.compareTo(sumA);
                    })
                    .limit(8)
                    .toList();

            double totalSpendDouble = spend.doubleValue();
            int catRow = 13;
            for (Map.Entry<String, List<Expense>> entry : sortedCats) {
                boolean z = (catRow % 2 == 1);
                BigDecimal cSum = entry.getValue().stream().map(e -> nz(e.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
                double cPct = totalSpendDouble > 0 ? (cSum.doubleValue() / totalSpendDouble) : 0.0;
                put(dashboard, catRow, 0, entry.getKey(), z ? dataLeftZebra : dataLeft);
                put(dashboard, catRow, 1, entry.getValue().size(), z ? dataCenterZebra : dataCenter);
                put(dashboard, catRow, 2, cSum, z ? dataMoneyZebra : dataMoney);
                put(dashboard, catRow, 3, cPct, z ? dataPctZebra : dataPct);
                catRow++;
            }
            if (sortedCats.isEmpty()) {
                put(dashboard, catRow, 0, "No expenses recorded", dataLeft);
                put(dashboard, catRow, 1, 0, dataCenter);
                put(dashboard, catRow, 2, BigDecimal.ZERO, dataMoney);
                put(dashboard, catRow, 3, 0.0, dataPct);
                catRow++;
            }

            // Key Insights Section (Cols 4-7)
            List<String> insights = d.insights(spend, income, symbol);
            dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(12, 12, 4, 7));
            put(dashboard, 12, 4, "EXECUTIVE TELEMETRY & STRATEGIC AUDIT", tblHeader);
            for (int c = 5; c < 8; c++) put(dashboard, 12, c, "", tblHeader);

            for (int n = 0; n < Math.max(insights.size(), catRow - 13); n++) {
                int targetRow = 13 + n;
                boolean z = (n % 2 == 1);
                String insText = n < insights.size() ? insights.get(n) : "";
                dashboard.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(targetRow, targetRow, 4, 7));
                put(dashboard, targetRow, 4, insText, z ? dataLeftZebra : dataLeft);
                for (int c = 5; c < 8; c++) put(dashboard, targetRow, c, "", z ? dataLeftZebra : dataLeft);
            }

            int sec1End = Math.max(catRow, 13 + insights.size());

            // Section 2: Portfolio Liquidity Flows (Cols 0-3) & Chronological Outflow Run-Rate (Cols 4-7)
            dashboard.createRow(sec1End).setHeightInPoints(10); // Spacer
            int sec2HeadRow = sec1End + 1;
            put(dashboard, sec2HeadRow, 0, "PORTFOLIO LIQUIDITY FLOWS", tblHeader);
            put(dashboard, sec2HeadRow, 1, "AMOUNT (" + symbol + ")", tblHeaderRight);
            put(dashboard, sec2HeadRow, 2, "SHARE %", tblHeaderRight);
            put(dashboard, sec2HeadRow, 3, "FLOW VECTOR", tblHeaderCenter);

            put(dashboard, sec2HeadRow, 4, "CHRONOLOGICAL TIMELINE", tblHeaderCenter);
            put(dashboard, sec2HeadRow, 5, "DISBURSEMENT (" + symbol + ")", tblHeaderRight);
            put(dashboard, sec2HeadRow, 6, "VELOCITY RUN-RATE", tblHeaderCenter);
            put(dashboard, sec2HeadRow, 7, "STATUS TAG", tblHeaderCenter);

            int cfStartRow = sec2HeadRow + 1;
            String[] cfLabels = {
                    "Total Operating Revenue",
                    "Total Operating Spend",
                    "Net Retained Cash Flow",
                    "Active Liquid Reserves"
            };
            BigDecimal[] cfAmounts = {
                    income,
                    spend,
                    net,
                    totalSaved
            };
            double[] cfShares = {
                    income.compareTo(BigDecimal.ZERO) > 0 ? 1.0 : 0.0,
                    income.compareTo(BigDecimal.ZERO) > 0 ? spend.divide(income, 4, RoundingMode.HALF_UP).doubleValue() : 0.0,
                    savingsRate,
                    0.0
            };
            String[] cfVectors = {
                    "INFLOW (+)",
                    "OUTFLOW (-)",
                    net.signum() >= 0 ? "SURPLUS (+)" : "DEFICIT (-)",
                    "RESERVE (+)"
            };

            for (int i = 0; i < 4; i++) {
                int rIdx = cfStartRow + i;
                boolean z = (i % 2 == 1);
                put(dashboard, rIdx, 0, cfLabels[i], z ? dataLeftZebra : dataLeft);
                put(dashboard, rIdx, 1, cfAmounts[i], z ? dataMoneyZebra : dataMoney);
                put(dashboard, rIdx, 2, cfShares[i], z ? dataPctZebra : dataPct);
                put(dashboard, rIdx, 3, cfVectors[i], z ? dataCenterZebra : dataCenter);
            }
            int cfEndRow = cfStartRow + 3;

            // Chronological Timeline Data (Cols 4-7)
            Map<String, BigDecimal> dailySpendMap = d.expenses.stream()
                    .filter(x -> x.getExpenseDate() != null)
                    .collect(Collectors.groupingBy(
                            x -> x.getExpenseDate().toString(),
                            TreeMap::new,
                            Collectors.mapping(x -> nz(x.getAmount()), Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));

            List<Map.Entry<String, BigDecimal>> timeEntries = new ArrayList<>(dailySpendMap.entrySet());
            if (timeEntries.isEmpty()) {
                timeEntries.add(Map.entry(LocalDate.now().minusDays(1).toString(), BigDecimal.ZERO));
                timeEntries.add(Map.entry(LocalDate.now().toString(), BigDecimal.ZERO));
            }
            if (timeEntries.size() > 6) {
                timeEntries = timeEntries.subList(timeEntries.size() - 6, timeEntries.size());
            }

            int timeStartRow = sec2HeadRow + 1;
            int numTimeRows = Math.max(4, timeEntries.size());
            for (int i = 0; i < numTimeRows; i++) {
                int rIdx = timeStartRow + i;
                boolean z = (i % 2 == 1);
                if (i < timeEntries.size()) {
                    Map.Entry<String, BigDecimal> te = timeEntries.get(i);
                    put(dashboard, rIdx, 4, te.getKey(), z ? dataCenterZebra : dataCenter);
                    put(dashboard, rIdx, 5, te.getValue(), z ? dataMoneyZebra : dataMoney);
                    put(dashboard, rIdx, 6, "Recorded Run-Rate", z ? dataCenterZebra : dataCenter);
                    put(dashboard, rIdx, 7, "Nominal", z ? dataCenterZebra : dataCenter);
                } else {
                    put(dashboard, rIdx, 4, "", z ? dataCenterZebra : dataCenter);
                    put(dashboard, rIdx, 5, BigDecimal.ZERO, z ? dataMoneyZebra : dataMoney);
                    put(dashboard, rIdx, 6, "", z ? dataCenterZebra : dataCenter);
                    put(dashboard, rIdx, 7, "", z ? dataCenterZebra : dataCenter);
                }
            }
            int timeEndRow = timeStartRow + numTimeRows - 1;
            int tableEndRow = Math.max(cfEndRow, timeEndRow);
            int chartRow1 = tableEndRow + 2;
            int chartRow1Height = 16;
            int chartRow2 = chartRow1 + chartRow1Height + 1;
            int chartRow2Height = 16;

            // ═════════════════════════════════════════════════════════════════════════
            // EMBEDDED VISUAL VECTOR XDDF CHARTS (Rows below summary tables)
            // ═════════════════════════════════════════════════════════════════════════
            try {
                XSSFDrawing drawing = dashboard.createDrawingPatriarch();

                // Chart 1: Cash Flow Column Chart (Cols 0-3 / A-D)
                XSSFClientAnchor anchor1 = drawing.createAnchor(0, 0, 0, 0, 0, chartRow1, 4, chartRow1 + chartRow1Height);
                XSSFChart chart1 = drawing.createChart(anchor1);
                chart1.setTitleText("CASH FLOW DYNAMICS & LIQUIDITY (" + symbol + ")");
                chart1.setTitleOverlay(false);

                XDDFChartLegend legend1 = chart1.getOrAddLegend();
                legend1.setPosition(LegendPosition.TOP_RIGHT);
                legend1.setOverlay(false);

                XDDFCategoryAxis bAxis1 = chart1.createCategoryAxis(AxisPosition.BOTTOM);
                XDDFValueAxis lAxis1 = chart1.createValueAxis(AxisPosition.LEFT);
                lAxis1.setCrosses(AxisCrosses.AUTO_ZERO);

                XDDFBarChartData barChart = (XDDFBarChartData) chart1.createData(ChartTypes.BAR, bAxis1, lAxis1);
                barChart.setBarDirection(BarDirection.COL);

                XDDFDataSource<String> cfCategories =
                        XDDFDataSourcesFactory.fromStringCellRange(
                                dashboard, new CellRangeAddress(cfStartRow, cfEndRow, 0, 0));
                XDDFNumericalDataSource<Double> cfValues =
                        XDDFDataSourcesFactory.fromNumericCellRange(
                                dashboard, new CellRangeAddress(cfStartRow, cfEndRow, 1, 1));

                XDDFChartData.Series cfSeries = barChart.addSeries(cfCategories, cfValues);
                cfSeries.setTitle("Portfolio Dynamics (" + symbol + ")", null);
                chart1.plot(barChart);

                // Chart 2: Expenditure Allocation Donut Chart (Cols 4-7 / E-H)
                XSSFClientAnchor anchor2 = drawing.createAnchor(0, 0, 0, 0, 4, chartRow1, 8, chartRow1 + chartRow1Height);
                XSSFChart chart2 = drawing.createChart(anchor2);
                chart2.setTitleText("EXPENDITURE ALLOCATION & COST DRIVERS");
                chart2.setTitleOverlay(false);

                XDDFChartLegend legend2 = chart2.getOrAddLegend();
                legend2.setPosition(LegendPosition.RIGHT);
                legend2.setOverlay(false);

                XDDFDoughnutChartData donutChart = (XDDFDoughnutChartData)
                        chart2.createData(ChartTypes.DOUGHNUT, null, null);
                donutChart.setHoleSize(55);
                donutChart.setVaryColors(true);

                int catEndPlotRow = Math.max(13, catRow - 1);
                XDDFDataSource<String> catCategories =
                        XDDFDataSourcesFactory.fromStringCellRange(
                                dashboard, new CellRangeAddress(13, catEndPlotRow, 0, 0));
                XDDFNumericalDataSource<Double> catValues =
                        XDDFDataSourcesFactory.fromNumericCellRange(
                                dashboard, new CellRangeAddress(13, catEndPlotRow, 2, 2));

                XDDFChartData.Series donutSeries = donutChart.addSeries(catCategories, catValues);
                donutSeries.setTitle("Expenditure Breakdown", null);
                chart2.plot(donutChart);

                // Chart 3: Chronological Disbursement Velocity Line Chart (Cols 0-7 / A-H)
                XSSFClientAnchor anchor3 = drawing.createAnchor(0, 0, 0, 0, 0, chartRow2, 8, chartRow2 + chartRow2Height);
                XSSFChart chart3 = drawing.createChart(anchor3);
                chart3.setTitleText("CHRONOLOGICAL DISBURSEMENT VELOCITY & RUN-RATE (" + symbol + ")");
                chart3.setTitleOverlay(false);

                XDDFChartLegend legend3 = chart3.getOrAddLegend();
                legend3.setPosition(LegendPosition.TOP_RIGHT);
                legend3.setOverlay(false);

                XDDFCategoryAxis bAxis3 = chart3.createCategoryAxis(AxisPosition.BOTTOM);
                XDDFValueAxis lAxis3 = chart3.createValueAxis(AxisPosition.LEFT);
                lAxis3.setCrosses(AxisCrosses.AUTO_ZERO);

                XDDFLineChartData lineChart = (XDDFLineChartData) chart3.createData(ChartTypes.LINE, bAxis3, lAxis3);
                lineChart.setVaryColors(false);

                XDDFDataSource<String> timeCategories =
                        XDDFDataSourcesFactory.fromStringCellRange(
                                dashboard, new CellRangeAddress(timeStartRow, timeEndRow, 4, 4));
                XDDFNumericalDataSource<Double> timeValues =
                        XDDFDataSourcesFactory.fromNumericCellRange(
                                dashboard, new CellRangeAddress(timeStartRow, timeEndRow, 5, 5));

                XDDFChartData.Series lineSeries = lineChart.addSeries(timeCategories, timeValues);
                lineSeries.setTitle("Daily Outflow (" + symbol + ")", null);
                chart3.plot(lineChart);

            } catch (Exception chartEx) {
                log.warn("Executive Dashboard XDDF chart rendering note: {}", chartEx.getMessage(), chartEx);
            }

            // Section 4: What-If Sensitivity & Stress Test Matrix (Power BI Parameter Simulation)
            int sensStartRow = chartRow2 + chartRow2Height + 2;
            dashboard.createRow(sensStartRow).setHeightInPoints(10); // Spacer
            int sensHeadRow = sensStartRow + 1;
            dashboard.addMergedRegion(new CellRangeAddress(sensHeadRow, sensHeadRow, 0, 7));
            put(dashboard, sensHeadRow, 0, "4. WHAT-IF SCENARIO & FINANCIAL SENSITIVITY MATRIX (POWER BI WHAT-IF PARAMETERS)", tblHeader);
            for (int c = 1; c < 8; c++) put(dashboard, sensHeadRow, c, "", tblHeader);

            int sensSubRow = sensHeadRow + 1;
            put(dashboard, sensSubRow, 0, "SPEND CUT / INFLOW SHOCK", tblHeader);
            put(dashboard, sensSubRow, 1, "-10% REVENUE SHOCK", tblHeaderRight);
            put(dashboard, sensSubRow, 2, "BASELINE REVENUE (0%)", tblHeaderRight);
            put(dashboard, sensSubRow, 3, "+10% REVENUE EXPANSION", tblHeaderRight);
            put(dashboard, sensSubRow, 4, "+20% REVENUE EXPANSION", tblHeaderRight);
            put(dashboard, sensSubRow, 5, "SURPLUS / DEFICIT", tblHeaderCenter);
            put(dashboard, sensSubRow, 6, "LIQUIDITY RUNWAY", tblHeaderCenter);
            put(dashboard, sensSubRow, 7, "STRATEGIC POSTURE", tblHeaderCenter);

            String[] cutLabels = {
                    "Baseline Spend (0% Cut)",
                    "Moderate Spend Cut (-10%)",
                    "Aggressive Spend Cut (-20%)",
                    "Austerity Spend Cut (-30%)"
            };
            double[] cutFractions = {0.0, 0.10, 0.20, 0.30};
            String[] postures = {
                    "Status Quo",
                    "Defensive Cushion",
                    "Active Optimization",
                    "Aggressive Wealth Building"
            };

            for (int i = 0; i < 4; i++) {
                int rIdx = sensSubRow + 1 + i;
                boolean z = (i % 2 == 1);
                double cut = cutFractions[i];
                double spendFactor = 1.0 - cut;
                double adjSpend = spend.doubleValue() * spendFactor;
                double incVal = income.doubleValue();
                double revMinus10 = (incVal * 0.9) - adjSpend;
                double revBase = incVal - adjSpend;
                double revPlus10 = (incVal * 1.1) - adjSpend;
                double revPlus20 = (incVal * 1.2) - adjSpend;

                put(dashboard, rIdx, 0, cutLabels[i], z ? dataLeftZebra : dataLeft);
                put(dashboard, rIdx, 1, BigDecimal.valueOf(revMinus10).setScale(2, RoundingMode.HALF_UP), z ? dataMoneyZebra : dataMoney);
                put(dashboard, rIdx, 2, BigDecimal.valueOf(revBase).setScale(2, RoundingMode.HALF_UP), z ? dataMoneyZebra : dataMoney);
                put(dashboard, rIdx, 3, BigDecimal.valueOf(revPlus10).setScale(2, RoundingMode.HALF_UP), z ? dataMoneyZebra : dataMoney);
                put(dashboard, rIdx, 4, BigDecimal.valueOf(revPlus20).setScale(2, RoundingMode.HALF_UP), z ? dataMoneyZebra : dataMoney);
                put(dashboard, rIdx, 5, revBase >= 0 ? "SURPLUS" : "DEFICIT", z ? dataCenterZebra : dataCenter);
                put(dashboard, rIdx, 6, runwayMonths > 0 ? String.format(Locale.US, "%.1f Mo", runwayMonths / spendFactor) : "0.0 Mo", z ? dataCenterZebra : dataCenter);
                put(dashboard, rIdx, 7, postures[i], z ? dataCenterZebra : dataCenter);
            }

            for (int c = 0; c < 8; c++) dashboard.setColumnWidth(c, 22 * 256);
            dashboard.setForceFormulaRecalculation(true);

            // 2. INCOME LEDGER SHEET
            XSSFSheet incomeSheet = wb.createSheet("Income Ledger");
            setTab(incomeSheet, "059669");
            incomeSheet.setDisplayGridlines(true);
            incomeSheet.createFreezePane(0, 1);
            String[] ih = {"Date", "Source", "Description", "Amount (" + symbol + ")", "Kind", "Frequency"};
            Row ihRow = incomeSheet.createRow(0);
            ihRow.setHeightInPoints(24);
            for (int c = 0; c < ih.length; c++) {
                put(incomeSheet, 0, c, ih[c], c == 3 ? tblHeaderRight : tblHeader);
            }
            int row = 1;
            for (Income x : d.incomes) {
                Row r = incomeSheet.createRow(row);
                r.setHeightInPoints(20);
                boolean z = (row % 2 == 0);
                IncomeKind kind = IncomeRules.effectiveKind(x);
                String kindLabel = kind == IncomeKind.CUSTODY ? "CUSTODY (Excluded)" : kind.name();
                String freqRaw = safe(x.getFrequency());
                String freqLabel = !freqRaw.isBlank()
                        ? freqRaw
                        : (Boolean.TRUE.equals(x.getIsRecurring()) ? "RECURRING" : "ONE-TIME");
                put(incomeSheet, row, 0, safeDate(x.getIncomeDate()), z ? dataCenterZebra : dataCenter);
                put(incomeSheet, row, 1, safe(x.getSource()), z ? dataLeftZebra : dataLeft);
                put(incomeSheet, row, 2, safe(x.getDescription()), z ? dataLeftZebra : dataLeft);
                put(incomeSheet, row, 3, nz(x.getAmount()), z ? dataMoneyZebra : dataMoney);
                put(incomeSheet, row, 4, kindLabel, z ? dataCenterZebra : dataCenter);
                put(incomeSheet, row, 5, freqLabel, z ? dataCenterZebra : dataCenter);
                row++;
            }
            if (row > 1) {
                incomeSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, row - 1, 0, ih.length - 1));
                Row totRow = incomeSheet.createRow(row);
                totRow.setHeightInPoints(22);
                put(incomeSheet, row, 2, "TOTAL INFLOW (" + symbol + "):", totalLabelStyle);
                putFormula(incomeSheet, row, 3, "SUMIF(E2:E" + row + ",\"<>CUSTODY (Excluded)\",D2:D" + row + ")", totalMoneyStyle);
                try {
                    wb.getCreationHelper().createFormulaEvaluator().evaluateFormulaCell(totRow.getCell(3));
                } catch (Exception _) {
                    // Leave formula intact if POI cannot evaluate in this runtime.
                }
            }
            widths(incomeSheet, new int[]{16, 24, 42, 18, 22, 16});

            // 3. EXPENSE LEDGER SHEET
            XSSFSheet expenseSheet = wb.createSheet("Expense Ledger");
            setTab(expenseSheet, "E11D48");
            expenseSheet.setDisplayGridlines(true);
            expenseSheet.createFreezePane(0, 1);
            String[] eh = {"Date", "Category", "Description", "Amount (" + symbol + ")", "Recurring", "Z-Score Outlier Tag"};
            Row ehRow = expenseSheet.createRow(0);
            ehRow.setHeightInPoints(24);
            for (int c = 0; c < eh.length; c++) {
                put(expenseSheet, 0, c, eh[c], c == 3 ? tblHeaderRight : tblHeader);
            }
            row = 1;
            int totalExpCount = d.expenses.size();
            double meanExp = 0.0;
            double stdDevExp = 0.0;
            if (totalExpCount >= 3) {
                double sum = 0.0;
                for (Expense ex : d.expenses) {
                    sum += nz(ex.getAmount()).doubleValue();
                }
                meanExp = sum / totalExpCount;
                double sumSq = 0.0;
                for (Expense ex : d.expenses) {
                    double diff = nz(ex.getAmount()).doubleValue() - meanExp;
                    sumSq += diff * diff;
                }
                stdDevExp = Math.sqrt(sumSq / (totalExpCount - 1));
            }
            double outlierThreshold = meanExp + (2.0 * stdDevExp);

            for (Expense x : d.expenses) {
                Row r = expenseSheet.createRow(row);
                r.setHeightInPoints(20);
                boolean z = (row % 2 == 0);
                put(expenseSheet, row, 0, safeDate(x.getExpenseDate()), z ? dataCenterZebra : dataCenter);
                put(expenseSheet, row, 1, categoryName(x.getCategory()), z ? dataLeftZebra : dataLeft);
                put(expenseSheet, row, 2, safe(x.getDescription()), z ? dataLeftZebra : dataLeft);
                put(expenseSheet, row, 3, nz(x.getAmount()), z ? dataMoneyZebra : dataMoney);
                put(expenseSheet, row, 4, x.isRecurring() ? "Yes" : "No", z ? dataCenterZebra : dataCenter);
                if (totalExpCount >= 3 && stdDevExp > 0.0001 && nz(x.getAmount()).doubleValue() > outlierThreshold) {
                    put(expenseSheet, row, 5, "[STATISTICAL SURGE] (Z > 2.0)", z ? dataCenterZebra : dataCenter);
                } else {
                    put(expenseSheet, row, 5, "NOMINAL", z ? dataCenterZebra : dataCenter);
                }
                row++;
            }
            if (row > 1) {
                expenseSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, row - 1, 0, eh.length - 1));
                Row totRow = expenseSheet.createRow(row);
                totRow.setHeightInPoints(22);
                put(expenseSheet, row, 2, "TOTAL OUTFLOW (" + symbol + "):", totalLabelStyle);
                putFormula(expenseSheet, row, 3, "SUM(D2:D" + row + ")", totalMoneyStyle);
            }
            widths(expenseSheet, new int[]{16, 24, 46, 18, 14, 30});

            // 4. SAVINGS GOALS SHEET
            XSSFSheet savingsSheet = wb.createSheet("Savings Goals");
            setTab(savingsSheet, "7C3AED");
            savingsSheet.setDisplayGridlines(true);
            savingsSheet.createFreezePane(0, 1);
            String[] sh = {"Goal", "Target Amount (" + symbol + ")", "Current Saved (" + symbol + ")", "Progress", "Target Date", "Status", "Recurring", "Next Due"};
            Row shRow = savingsSheet.createRow(0);
            shRow.setHeightInPoints(24);
            for (int c = 0; c < sh.length; c++) {
                put(savingsSheet, 0, c, sh[c], (c == 1 || c == 2 || c == 3) ? tblHeaderRight : tblHeader);
            }
            row = 1;
            for (SavingsGoal x : d.savingsGoals) {
                Row r = savingsSheet.createRow(row);
                r.setHeightInPoints(20);
                boolean z = (row % 2 == 0);
                BigDecimal target = nz(x.getTargetAmount());
                BigDecimal saved = nz(x.getCurrentAmount());
                double pct = target.signum() > 0 ? saved.divide(target, 4, RoundingMode.HALF_UP).doubleValue() : 0d;
                put(savingsSheet, row, 0, safe(x.getName()), z ? dataLeftZebra : dataLeft);
                put(savingsSheet, row, 1, target, z ? dataMoneyZebra : dataMoney);
                put(savingsSheet, row, 2, saved, z ? dataMoneyZebra : dataMoney);
                put(savingsSheet, row, 3, pct, z ? dataPctZebra : dataPct);
                put(savingsSheet, row, 4, safeDate(x.getTargetDate()), z ? dataCenterZebra : dataCenter);
                put(savingsSheet, row, 5, safe(x.getStatus()), z ? dataCenterZebra : dataCenter);
                put(savingsSheet, row, 6, x.getIsRecurring() ? "Yes" : "No", z ? dataCenterZebra : dataCenter);
                put(savingsSheet, row, 7, safeDate(x.getNextDueDate()), z ? dataCenterZebra : dataCenter);
                row++;
            }
            if (row > 1) {
                savingsSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, row - 1, 0, sh.length - 1));
            }
            widths(savingsSheet, new int[]{28, 20, 20, 14, 16, 16, 12, 16});

            // 5. SUBSCRIPTIONS SHEET
            XSSFSheet subscriptionSheet = wb.createSheet("Subscriptions");
            setTab(subscriptionSheet, "D97706");
            subscriptionSheet.setDisplayGridlines(true);
            subscriptionSheet.createFreezePane(0, 1);
            String[] rh = {"Subscription", "Amount (" + symbol + ")", "Frequency", "Next Due", "Category"};
            Row rhRow = subscriptionSheet.createRow(0);
            rhRow.setHeightInPoints(24);
            for (int c = 0; c < rh.length; c++) {
                put(subscriptionSheet, 0, c, rh[c], c == 1 ? tblHeaderRight : tblHeader);
            }
            row = 1;
            for (RecurringExpense x : d.subscriptions) {
                Row r = subscriptionSheet.createRow(row);
                r.setHeightInPoints(20);
                boolean z = (row % 2 == 0);
                put(subscriptionSheet, row, 0, safe(x.getDescription()), z ? dataLeftZebra : dataLeft);
                put(subscriptionSheet, row, 1, nz(x.getAmount()), z ? dataMoneyZebra : dataMoney);
                put(subscriptionSheet, row, 2, safe(x.getFrequency()), z ? dataCenterZebra : dataCenter);
                put(subscriptionSheet, row, 3, safeDate(x.getNextDueDate()), z ? dataCenterZebra : dataCenter);
                put(subscriptionSheet, row, 4, categoryName(x.getCategory()), z ? dataLeftZebra : dataLeft);
                row++;
            }
            if (row > 1) {
                subscriptionSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, row - 1, 0, rh.length - 1));
            }
            widths(subscriptionSheet, new int[]{32, 18, 16, 16, 24});

            // 6. BUDGETS SHEET
            XSSFSheet budgetSheet = wb.createSheet("Budgets");
            setTab(budgetSheet, "0D9488");
            budgetSheet.setDisplayGridlines(true);
            budgetSheet.createFreezePane(0, 1);
            String[] bh = {"Category", "Limit (" + symbol + ")", "Period", "Start Date", "End Date", "Interval Days"};
            Row bhRow = budgetSheet.createRow(0);
            bhRow.setHeightInPoints(24);
            for (int c = 0; c < bh.length; c++) {
                put(budgetSheet, 0, c, bh[c], c == 1 ? tblHeaderRight : tblHeader);
            }
            row = 1;
            for (Budget x : d.budgets) {
                Row r = budgetSheet.createRow(row);
                r.setHeightInPoints(20);
                boolean z = (row % 2 == 0);
                put(budgetSheet, row, 0, categoryName(x.getCategory()), z ? dataLeftZebra : dataLeft);
                put(budgetSheet, row, 1, nz(x.getLimitAmount()), z ? dataMoneyZebra : dataMoney);
                put(budgetSheet, row, 2, safe(x.getPeriod()), z ? dataCenterZebra : dataCenter);
                put(budgetSheet, row, 3, safeDate(x.getStartDate()), z ? dataCenterZebra : dataCenter);
                put(budgetSheet, row, 4, safeDate(x.getEndDate()), z ? dataCenterZebra : dataCenter);
                put(budgetSheet, row, 5, x.getIntervalDays() == null ? "" : x.getIntervalDays(), z ? dataCenterZebra : dataCenter);
                row++;
            }
            if (row > 1) {
                budgetSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, row - 1, 0, bh.length - 1));
            }
            widths(budgetSheet, new int[]{24, 18, 16, 16, 16, 16});

            // 7. CASH FLOW SHEET
            XSSFSheet cash = wb.createSheet("Cash Flow");
            setTab(cash, "0284C7");
            cash.setDisplayGridlines(true);
            cash.createFreezePane(0, 1);
            String[] fh = {"Month", "Income (" + symbol + ")", "Spend (" + symbol + ")", "Net (" + symbol + ")"};
            Row fhRow = cash.createRow(0);
            fhRow.setHeightInPoints(24);
            for (int c = 0; c < fh.length; c++) {
                put(cash, 0, c, fh[c], c > 0 ? tblHeaderRight : tblHeader);
            }
            Map<String, BigDecimal> im = d.incomes.stream()
                    .filter(x -> x.getIncomeDate() != null && com.example.expensetracker.domain.income.mapper.IncomeRules.countsTowardIncome(x))
                    .collect(Collectors.groupingBy(x -> x.getIncomeDate().withDayOfMonth(1).toString(),
                            Collectors.mapping(x -> nz(x.getAmount()),
                                    Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));
            Map<String, BigDecimal> em = d.expenses.stream()
                    .filter(x -> x.getExpenseDate() != null)
                    .collect(Collectors.groupingBy(x -> x.getExpenseDate().withDayOfMonth(1).toString(),
                            Collectors.mapping(x -> nz(x.getAmount()),
                                    Collectors.reducing(BigDecimal.ZERO, BigDecimal::add))));
            row = 1;
            Set<String> months = new TreeSet<>();
            months.addAll(im.keySet());
            months.addAll(em.keySet());
            for (String m : months) {
                Row r = cash.createRow(row);
                r.setHeightInPoints(20);
                boolean z = (row % 2 == 0);
                BigDecimal i = im.getOrDefault(m, BigDecimal.ZERO);
                BigDecimal e = em.getOrDefault(m, BigDecimal.ZERO);
                put(cash, row, 0, m, z ? dataCenterZebra : dataCenter);
                put(cash, row, 1, i, z ? dataMoneyZebra : dataMoney);
                put(cash, row, 2, e, z ? dataMoneyZebra : dataMoney);
                put(cash, row, 3, i.subtract(e), z ? dataMoneyZebra : dataMoney);
                row++;
            }
            if (row > 1) {
                cash.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, row - 1, 0, fh.length - 1));
            }
            widths(cash, new int[]{20, 20, 20, 20});

            // 8. DIM_DATE (RELATIONAL STAR SCHEMA CALENDAR DIMENSION FOR POWER BI & TABLEAU)
            XSSFSheet dimDateSheet = wb.createSheet("Dim_Date");
            setTab(dimDateSheet, "475569");
            dimDateSheet.setDisplayGridlines(true);
            dimDateSheet.createFreezePane(0, 1);
            String[] ddh = {"DateKey", "FullDate", "Year", "Quarter", "Month", "MonthName", "DayOfWeek", "IsWeekend", "FiscalPeriod"};
            Row ddhRow = dimDateSheet.createRow(0);
            ddhRow.setHeightInPoints(24);
            for (int c = 0; c < ddh.length; c++) {
                put(dimDateSheet, 0, c, ddh[c], tblHeader);
            }
            Set<LocalDate> distinctDates = new TreeSet<>();
            d.expenses.forEach(x -> { if (x.getExpenseDate() != null) distinctDates.add(x.getExpenseDate()); });
            d.incomes.forEach(x -> { if (x.getIncomeDate() != null) distinctDates.add(x.getIncomeDate()); });
            if (distinctDates.isEmpty()) {
                distinctDates.add(LocalDate.now());
            }
            int dRow = 1;
            for (LocalDate dt : distinctDates) {
                Row r = dimDateSheet.createRow(dRow);
                r.setHeightInPoints(20);
                boolean z = (dRow % 2 == 0);
                int dateKey = dt.getYear() * 10000 + dt.getMonthValue() * 100 + dt.getDayOfMonth();
                int qtr = (dt.getMonthValue() - 1) / 3 + 1;
                boolean isWknd = dt.getDayOfWeek().getValue() >= 6;
                put(dimDateSheet, dRow, 0, dateKey, z ? dataCenterZebra : dataCenter);
                put(dimDateSheet, dRow, 1, dt.toString(), z ? dataCenterZebra : dataCenter);
                put(dimDateSheet, dRow, 2, dt.getYear(), z ? dataCenterZebra : dataCenter);
                put(dimDateSheet, dRow, 3, "Q" + qtr, z ? dataCenterZebra : dataCenter);
                put(dimDateSheet, dRow, 4, dt.getMonthValue(), z ? dataCenterZebra : dataCenter);
                put(dimDateSheet, dRow, 5, dt.getMonth().name(), z ? dataLeftZebra : dataLeft);
                put(dimDateSheet, dRow, 6, dt.getDayOfWeek().name(), z ? dataLeftZebra : dataLeft);
                put(dimDateSheet, dRow, 7, isWknd ? "Yes" : "No", z ? dataCenterZebra : dataCenter);
                put(dimDateSheet, dRow, 8, "FY" + dt.getYear() + "-P" + dt.getMonthValue(), z ? dataCenterZebra : dataCenter);
                dRow++;
            }
            dimDateSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, dRow - 1, 0, ddh.length - 1));
            widths(dimDateSheet, new int[]{14, 16, 12, 12, 12, 18, 18, 14, 16});

            // 9. DIM_CATEGORY (RELATIONAL STAR SCHEMA TAXONOMY DIMENSION)
            XSSFSheet dimCatSheet = wb.createSheet("Dim_Category");
            setTab(dimCatSheet, "64748B");
            dimCatSheet.setDisplayGridlines(true);
            dimCatSheet.createFreezePane(0, 1);
            String[] dch = {"CategoryKey", "CategoryName", "MacroClassification", "BudgetLimit (" + symbol + ")", "TargetBenchmark"};
            Row dchRow = dimCatSheet.createRow(0);
            dchRow.setHeightInPoints(24);
            for (int c = 0; c < dch.length; c++) {
                put(dimCatSheet, 0, c, dch[c], c == 3 ? tblHeaderRight : tblHeader);
            }
            Map<String, BigDecimal> catBudgetMap = new HashMap<>();
            d.budgets.forEach(b -> {
                String cName = categoryName(b.getCategory());
                catBudgetMap.put(cName, nz(b.getLimitAmount()));
            });
            Set<String> allCategoryNames = new TreeSet<>();
            d.expenses.forEach(x -> allCategoryNames.add(categoryName(x.getCategory())));
            allCategoryNames.addAll(catBudgetMap.keySet());
            if (allCategoryNames.isEmpty()) allCategoryNames.add("General Expenses");

            int cRow = 1;
            for (String cName : allCategoryNames) {
                Row r = dimCatSheet.createRow(cRow);
                r.setHeightInPoints(20);
                boolean z = (cRow % 2 == 0);
                String lower = cName.toLowerCase(Locale.ROOT);
                String macro;
                String target;
                if (lower.contains("grocer") || lower.contains("rent") || lower.contains("util") || lower.contains("bill") || lower.contains("health") || lower.contains("transport")) {
                    macro = "ESSENTIAL NEED (50%)";
                    target = "50% Income Ceiling";
                } else if (lower.contains("saving") || lower.contains("invest") || lower.contains("retire") || lower.contains("emergency")) {
                    macro = "CAPITAL RETENTION (20%)";
                    target = ">= 20% Income Floor";
                } else {
                    macro = "DISCRETIONARY WANT (30%)";
                    target = "30% Income Ceiling";
                }
                BigDecimal bLimit = catBudgetMap.getOrDefault(cName, BigDecimal.ZERO);
                put(dimCatSheet, cRow, 0, cRow, z ? dataCenterZebra : dataCenter);
                put(dimCatSheet, cRow, 1, cName, z ? dataLeftZebra : dataLeft);
                put(dimCatSheet, cRow, 2, macro, z ? dataLeftZebra : dataLeft);
                put(dimCatSheet, cRow, 3, bLimit, z ? dataMoneyZebra : dataMoney);
                put(dimCatSheet, cRow, 4, target, z ? dataCenterZebra : dataCenter);
                cRow++;
            }
            dimCatSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, cRow - 1, 0, dch.length - 1));
            widths(dimCatSheet, new int[]{16, 26, 28, 22, 24});
            // 10. LOANS & ADJUSTMENTS SHEET
            XSSFSheet loansSheet = wb.createSheet("Loans & Adjustments");
            setTab(loansSheet, "BE4B56");
            loansSheet.createFreezePane(0, 1);
            String[] lh = {"Date", "Counterparty", "Type", "Amount", "Due Date", "Status", "Notes"};
            loansSheet.createRow(0).setHeightInPoints(26);
            for (int i = 0; i < lh.length; i++) {
                put(loansSheet, 0, i, lh[i], i == 3 ? tblHeaderRight : (i == 0 || i == 2 || i == 4 || i == 5 ? tblHeaderCenter : tblHeader));
            }
            int lRow = 1;
            BigDecimal openLent = BigDecimal.ZERO;
            BigDecimal openBorrowed = BigDecimal.ZERO;
            for (LoanAdjustment ln : d.loans()) {
                boolean z = (lRow % 2 == 0);
                loansSheet.createRow(lRow).setHeightInPoints(22);
                BigDecimal amt = ln.getAmount() != null ? ln.getAmount() : BigDecimal.ZERO;
                String typeStr = ln.getType() != null ? ln.getType().name() : "LENT";
                boolean settled = ln.isSettled();
                if (!settled) {
                    if (ln.getType() == LoanType.BORROWED) openBorrowed = openBorrowed.add(amt);
                    else openLent = openLent.add(amt);
                }
                put(loansSheet, lRow, 0, safeDate(ln.getAdjustmentDate()), z ? dataCenterZebra : dataCenter);
                put(loansSheet, lRow, 1, safe(ln.getCounterparty()), z ? dataLeftZebra : dataLeft);
                put(loansSheet, lRow, 2, typeStr, z ? dataCenterZebra : dataCenter);
                put(loansSheet, lRow, 3, amt, z ? dataMoneyZebra : dataMoney);
                put(loansSheet, lRow, 4, safeDate(ln.getDueDate()), z ? dataCenterZebra : dataCenter);
                put(loansSheet, lRow, 5, settled ? "SETTLED" : "OPEN", z ? dataCenterZebra : dataCenter);
                put(loansSheet, lRow, 6, safe(ln.getNotes()), z ? dataLeftZebra : dataLeft);
                lRow++;
            }
            if (lRow == 1) {
                loansSheet.createRow(1).setHeightInPoints(22);
                put(loansSheet, 1, 0, "—", dataCenter);
                put(loansSheet, 1, 1, "No peer loans or adjustments recorded", dataLeft);
                put(loansSheet, 1, 2, "—", dataCenter);
                put(loansSheet, 1, 3, BigDecimal.ZERO, dataMoney);
                put(loansSheet, 1, 4, "—", dataCenter);
                put(loansSheet, 1, 5, "—", dataCenter);
                put(loansSheet, 1, 6, "", dataLeft);
                lRow = 2;
            }
            int lastLoanRow = lRow;
            loansSheet.createRow(lRow).setHeightInPoints(24);
            put(loansSheet, lRow, 2, "OPEN RECEIVABLES (LENT)", totalLabelStyle);
            putFormula(loansSheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"LENT\",F2:F" + lastLoanRow + ",\"OPEN\")", totalMoneyStyle);
            lRow++;
            loansSheet.createRow(lRow).setHeightInPoints(24);
            put(loansSheet, lRow, 2, "OPEN PAYABLES (BORROWED)", totalLabelStyle);
            putFormula(loansSheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"BORROWED\",F2:F" + lastLoanRow + ",\"OPEN\")", totalMoneyStyle);
            lRow++;
            loansSheet.createRow(lRow).setHeightInPoints(24);
            put(loansSheet, lRow, 2, "NET LOAN POSITION", totalLabelStyle);
            putFormula(loansSheet, lRow, 3, "D" + (lastLoanRow + 1) + "-D" + (lastLoanRow + 2), totalMoneyStyle);
            loansSheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, lastLoanRow - 1, 0, lh.length - 1));
            widths(loansSheet, new int[]{14, 24, 14, 18, 14, 14, 38});

            // 11. ADVANCED ANALYSIS SHEET (Executive Financial Ratios & Diagnostics)
            XSSFSheet advSheet = wb.createSheet("Advanced Analysis");
            setTab(advSheet, "D4AE6D");
            advSheet.setDisplayGridlines(false);
            for (int r = 0; r <= 1; r++) {
                Row advBannerRow = advSheet.createRow(r);
                advBannerRow.setHeightInPoints(r == 0 ? 26 : 18);
                for (int c = 0; c < 4; c++) put(advSheet, r, c, "", r == 0 ? hero : subHero);
            }
            advSheet.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(0, 0, 0, 3));
            advSheet.addMergedRegion(new org.apache.poi.ss.util.CellRangeAddress(1, 1, 0, 3));
            put(advSheet, 0, 0, "ADVANCED FINANCIAL INTELLIGENCE & DIAGNOSTICS", hero);
            put(advSheet, 1, 0, "Ratios, Burn-Rate, Budget Utilization, Savings Progress & Loan-Adjusted Liquidity  |  " + range.label(), subHero);

            advSheet.createRow(3).setHeightInPoints(26);
            String[] ah = {"Diagnostic Metric", "Value", "Benchmark / Signal", "Category"};
            for (int i = 0; i < ah.length; i++) put(advSheet, 3, i, ah[i], i == 1 ? tblHeaderRight : tblHeader);

            BigDecimal fixedSpend = d.expenses.stream().filter(Expense::isRecurring)
                    .map(x -> x.getAmount() != null ? x.getAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal totalBudgetCap = d.budgets.stream()
                    .map(b -> b.getLimitAmount() != null ? b.getLimitAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal goalSaved = d.savingsGoals.stream()
                    .map(g -> g.getCurrentAmount() != null ? g.getCurrentAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal goalTarget = d.savingsGoals.stream()
                    .map(g -> g.getTargetAmount() != null ? g.getTargetAmount() : BigDecimal.ZERO)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal netLoanPos = openLent.subtract(openBorrowed);
            BigDecimal adjLiquidity = net.add(netLoanPos);
            BigDecimal advDailyBurn = spend.divide(BigDecimal.valueOf(Math.max(1, LocalDate.now().getDayOfMonth())), 2, RoundingMode.HALF_UP);
            BigDecimal projected30d = advDailyBurn.multiply(BigDecimal.valueOf(30));
            double fixedRatio = spend.compareTo(BigDecimal.ZERO) > 0 ? fixedSpend.divide(spend, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
            double budgetUtil = totalBudgetCap.compareTo(BigDecimal.ZERO) > 0 ? spend.divide(totalBudgetCap, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
            double goalPct = goalTarget.compareTo(BigDecimal.ZERO) > 0 ? goalSaved.divide(goalTarget, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;

            Object[][] advRows = {
                {"Total Verified Inflow", income, "Primary cash inflow", "Cash Flow", "MONEY"},
                {"Total Net Outflow", spend, "Expenses net of reimbursements", "Cash Flow", "MONEY"},
                {"Net Cash Surplus / Deficit", net, net.signum() >= 0 ? "Positive retention" : "Overspending alert", "Cash Flow", "MONEY"},
                {"Capital Savings Rate", savingsRate, savingsRate >= 0.20 ? "Healthy (>= 20%)" : "Below 20% target", "Ratios", "PCT"},
                {"Fixed / Recurring Spend Share", fixedRatio, fixedRatio <= 0.50 ? "Within 50% Needs rule" : "High fixed burden", "Ratios", "PCT"},
                {"Daily Burn Rate", advDailyBurn, "Average daily outflow velocity", "Velocity", "MONEY"},
                {"30-Day Run-Rate Projection", projected30d, "Projected monthly spend at current pace", "Velocity", "MONEY"},
                {"Total Configured Budget Cap", totalBudgetCap, d.budgets.size() + " active category limits", "Budgets", "MONEY"},
                {"Overall Budget Utilization", budgetUtil, budgetUtil <= 0.85 ? "On track" : "Approaching / over cap", "Budgets", "PCT"},
                {"Savings Goals Funded Progress", goalPct, symbol + " " + ExecutiveReportData.fmt(goalSaved) + " / " + symbol + " " + ExecutiveReportData.fmt(goalTarget), "Goals", "PCT"},
                {"Open Peer Receivables (Lent)", openLent, "Unsettled amounts owed to you", "Loans", "MONEY"},
                {"Open Peer Payables (Borrowed)", openBorrowed, "Unsettled amounts you owe", "Loans", "MONEY"},
                {"Net Peer Loan Position", netLoanPos, netLoanPos.signum() >= 0 ? "Net lender" : "Net borrower", "Loans", "MONEY"},
                {"Loan-Adjusted Net Liquidity", adjLiquidity, "Net cash flow + unsettled loan balance", "Net Worth", "MONEY"},
            };
            for (int i = 0; i < advRows.length; i++) {
                int r = 4 + i;
                boolean z = (i % 2 == 1);
                advSheet.createRow(r).setHeightInPoints(23);
                put(advSheet, r, 0, String.valueOf(advRows[i][0]), z ? dataLeftZebra : dataLeft);
                if ("PCT".equals(advRows[i][4])) {
                    put(advSheet, r, 1, ((Number) advRows[i][1]).doubleValue(), z ? dataPctZebra : dataPct);
                } else {
                    put(advSheet, r, 1, (BigDecimal) advRows[i][1], z ? dataMoneyZebra : dataMoney);
                }
                put(advSheet, r, 2, String.valueOf(advRows[i][2]), z ? dataLeftZebra : dataLeft);
                put(advSheet, r, 3, String.valueOf(advRows[i][3]), z ? dataCenterZebra : dataCenter);
            }
            widths(advSheet, new int[]{34, 20, 38, 16});
            wb.setSheetOrder("Advanced Analysis", 1);

            try {
                org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator.evaluateAllFormulaCells(wb);
            } catch (Exception evalEx) {
                log.debug("Formula pre-evaluation skipped: {}", evalEx.getMessage());
            }
            wb.setSelectedTab(0);
            wb.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("Failed to generate executive Excel report: {}", ex.getMessage(), ex);
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create executive Excel report", ex);
        }
    }


    private static String cleanCurrency(String c) {
        if (c == null || c.isBlank()) return "INR";
        if (c.contains(",")) c = c.split(",")[0];
        return c.trim();
    }

    private static String safe(String value) {
        return value == null ? "" : value;
    }

    private static String categoryName(com.example.expensetracker.domain.expense.model.Category cat) {
        if (cat == null) {
            return "Uncategorized";
        }
        try {
            String name = cat.getName();
            return (name != null && !name.isBlank()) ? name : "Uncategorized";
        } catch (Exception _) {
            return "Uncategorized";
        }
    }

    private static String safeDate(LocalDate value) {
        return value == null ? "" : value.toString();
    }

    private static BigDecimal nz(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static String symbol(String c) {
        c = cleanCurrency(c);
        String upper = c.toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "INR" -> "Rs.";
            case "USD" -> "$";
            case "EUR" -> "€";
            case "GBP" -> "£";
            case "JPY" -> "¥";
            case "AED" -> "AED";
            default -> {
                try {
                    String sym = Currency.getInstance(upper).getSymbol(Locale.ROOT);
                    if (sym != null && !sym.isBlank() && !sym.equals(upper)) {
                        if ("$".equals(sym) || "€".equals(sym) || "£".equals(sym) || "¥".equals(sym)) {
                            yield sym;
                        }
                    }
                    yield upper;
                } catch (Exception _) {
                    yield upper;
                }
            }
        };
    }

    private static XSSFCellStyle style(XSSFWorkbook workbook, String bg, String fg, boolean bold, int size) {
        return style(workbook, bg, fg, bold, size, HorizontalAlignment.LEFT, false);
    }

    private static XSSFCellStyle style(XSSFWorkbook workbook, String bg, String fg, boolean bold, int size, HorizontalAlignment align, boolean border) {
        XSSFCellStyle style = workbook.createCellStyle();
        if (bg != null) {
            style.setFillForegroundColor(new org.apache.poi.xssf.usermodel.XSSFColor(Color.decode("#" + bg), null));
            style.setFillPattern(FillPatternType.SOLID_FOREGROUND);
        }
        org.apache.poi.xssf.usermodel.XSSFFont font = workbook.createFont();
        if (fg != null) {
            font.setColor(new org.apache.poi.xssf.usermodel.XSSFColor(Color.decode("#" + fg), null));
        }
        font.setBold(bold);
        font.setFontHeightInPoints((short) size);
        font.setFontName("Segoe UI");
        style.setFont(font);
        style.setVerticalAlignment(VerticalAlignment.CENTER);
        if (align != null) {
            style.setAlignment(align);
        }
        if (border) {
            style.setBorderTop(BorderStyle.THIN);
            style.setBorderBottom(BorderStyle.THIN);
            style.setBorderLeft(BorderStyle.THIN);
            style.setBorderRight(BorderStyle.THIN);
            org.apache.poi.xssf.usermodel.XSSFColor bc = new org.apache.poi.xssf.usermodel.XSSFColor(Color.decode("#E2E8F0"), null);
            style.setTopBorderColor(bc);
            style.setBottomBorderColor(bc);
            style.setLeftBorderColor(bc);
            style.setRightBorderColor(bc);
        }
        return style;
    }

    private static void setTab(XSSFSheet sheet, String hex) {
        sheet.setTabColor(new org.apache.poi.xssf.usermodel.XSSFColor(Color.decode("#" + hex), null));
    }

    private static void put(Sheet sheet, int row, int column, Object value, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) targetRow = sheet.createRow(row);
        Cell cell = targetRow.createCell(column);
        switch (value) {
            case BigDecimal decimal -> cell.setCellValue(decimal.doubleValue());
            case Number number -> cell.setCellValue(number.doubleValue());
            case String s -> cell.setCellValue(s);
            case null -> cell.setCellValue("");
            case Object obj -> cell.setCellValue(String.valueOf(obj));
        }
        cell.setCellStyle(style);
    }

    private static void putFormula(Sheet sheet, int row, int column, String formula, CellStyle style) {
        Row targetRow = sheet.getRow(row);
        if (targetRow == null) targetRow = sheet.createRow(row);
        Cell cell = targetRow.createCell(column);
        cell.setCellFormula(formula);
        cell.setCellStyle(style);
    }

    private static void widths(Sheet sheet, int[] widths) {
        for (int c = 0; c < widths.length; c++) sheet.setColumnWidth(c, widths[c] * 256);
    }

}
