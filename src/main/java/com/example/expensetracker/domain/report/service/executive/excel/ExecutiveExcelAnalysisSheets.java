package com.example.expensetracker.domain.report.service.executive.excel;


import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.loan.model.LoanType;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Package-private writers for the executive workbook's Loans &amp; Adjustments and Advanced Analysis tabs
 * (SRP extraction from {@link ExecutiveExcelDashboardSections}).
 */
final class ExecutiveExcelAnalysisSheets {

    private ExecutiveExcelAnalysisSheets() {}

    static ExecutiveExcelReportGenerator.LoanSummary buildLoansSheet(
            XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, List<LoanAdjustment> loans) {
        XSSFSheet sheet = ExecutiveExcelReportGenerator.createStandardSheet(wb, styles, "Loans & Adjustments", "BE4B56");
        String[] lh = {"Date", "Counterparty", "Type", "Amount", "Due Date", "Status", "Notes"};
        sheet.createRow(0).setHeightInPoints(26);
        for (int i = 0; i < lh.length; i++) {
            XSSFCellStyle hdr = i == 3 ? styles.tblHeaderRight
                    : (i == 0 || i == 2 || i == 4 || i == 5 ? styles.tblHeaderCenter : styles.tblHeader);
            ExecutiveExcelReportGenerator.put(sheet, 0, i, lh[i], hdr);
        }
        int lRow = 1;
        BigDecimal openLent = BigDecimal.ZERO;
        BigDecimal openBorrowed = BigDecimal.ZERO;
        for (LoanAdjustment ln : loans) {
            boolean z = (lRow % 2 == 0);
            sheet.createRow(lRow).setHeightInPoints(22);
            BigDecimal amt = ExecutiveExcelReportGenerator.nz(ln.getAmount());
            String typeStr = ln.getType() != null ? ln.getType().name() : "LENT";
            boolean settled = ln.isSettled();
            if (!settled) {
                if (ln.getType() == LoanType.BORROWED) {
                    openBorrowed = openBorrowed.add(amt);
                } else {
                    openLent = openLent.add(amt);
                }
            }
            ExecutiveExcelReportGenerator.put(sheet, lRow, 0, ExecutiveExcelReportGenerator.safeDate(ln.getAdjustmentDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 1, ExecutiveExcelReportGenerator.safe(ln.getCounterparty()), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 2, typeStr, z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 3, amt, z ? styles.dataMoneyZebra : styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 4, ExecutiveExcelReportGenerator.safeDate(ln.getDueDate()), z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 5, settled ? "SETTLED" : "OPEN", z ? styles.dataCenterZebra : styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, lRow, 6, ExecutiveExcelReportGenerator.safe(ln.getNotes()), z ? styles.dataLeftZebra : styles.dataLeft);
            lRow++;
        }
        if (lRow == 1) {
            sheet.createRow(1).setHeightInPoints(22);
            ExecutiveExcelReportGenerator.put(sheet, 1, 0, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 1, "No peer loans or adjustments recorded", styles.dataLeft);
            ExecutiveExcelReportGenerator.put(sheet, 1, 2, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 3, BigDecimal.ZERO, styles.dataMoney);
            ExecutiveExcelReportGenerator.put(sheet, 1, 4, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 5, "—", styles.dataCenter);
            ExecutiveExcelReportGenerator.put(sheet, 1, 6, "", styles.dataLeft);
            lRow = 2;
        }
        int lastLoanRow = lRow;
        sheet.createRow(lRow).setHeightInPoints(24);
        ExecutiveExcelReportGenerator.put(sheet, lRow, 2, "OPEN RECEIVABLES (LENT)", styles.totalLabel);
        ExecutiveExcelReportGenerator.putFormula(sheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"LENT\",F2:F" + lastLoanRow + ",\"OPEN\")", styles.totalMoney);
        lRow++;
        sheet.createRow(lRow).setHeightInPoints(24);
        ExecutiveExcelReportGenerator.put(sheet, lRow, 2, "OPEN PAYABLES (BORROWED)", styles.totalLabel);
        ExecutiveExcelReportGenerator.putFormula(sheet, lRow, 3, "SUMIFS(D2:D" + lastLoanRow + ",C2:C" + lastLoanRow + ",\"BORROWED\",F2:F" + lastLoanRow + ",\"OPEN\")", styles.totalMoney);
        lRow++;
        sheet.createRow(lRow).setHeightInPoints(24);
        ExecutiveExcelReportGenerator.put(sheet, lRow, 2, "NET LOAN POSITION", styles.totalLabel);
        ExecutiveExcelReportGenerator.putFormula(sheet, lRow, 3, "D" + (lastLoanRow + 1) + "-D" + (lastLoanRow + 2), styles.totalMoney);
        sheet.setAutoFilter(new CellRangeAddress(0, lastLoanRow - 1, 0, lh.length - 1));
        ExecutiveExcelReportGenerator.widths(sheet, new int[]{14, 24, 14, 18, 14, 14, 38});
        return new ExecutiveExcelReportGenerator.LoanSummary(openLent, openBorrowed);
    }

    static void buildAdvancedAnalysisSheet(
            XSSFWorkbook wb,
            ExecutiveExcelWorkbookStyles styles,
            ExecutiveExcelReportGenerator.ReportSnapshot snap,
            ExecutiveExcelReportGenerator.LoanSummary loans,
            String symbol,
            ExecutiveReportDateRange range,
            LocalDate today) {
        XSSFSheet advSheet = wb.createSheet("Advanced Analysis");
        styles.setTab(advSheet, "D4AE6D");
        advSheet.setDisplayGridlines(false);
        for (int r = 0; r <= 1; r++) {
            advSheet.createRow(r).setHeightInPoints(r == 0 ? 26 : 18);
            for (int c = 0; c < 4; c++) {
                ExecutiveExcelReportGenerator.put(advSheet, r, c, "", r == 0 ? styles.hero : styles.subHero);
            }
        }
        advSheet.addMergedRegion(new CellRangeAddress(0, 0, 0, 3));
        advSheet.addMergedRegion(new CellRangeAddress(1, 1, 0, 3));
        ExecutiveExcelReportGenerator.put(advSheet, 0, 0, "ADVANCED FINANCIAL INTELLIGENCE & DIAGNOSTICS", styles.hero);
        ExecutiveExcelReportGenerator.put(advSheet, 1, 0,
                "Ratios, Burn-Rate, Budget Utilization, Savings Progress & Loan-Adjusted Liquidity  |  "
                        + ExecutiveExcelReportGenerator.safe(range.label()),
                styles.subHero);

        advSheet.createRow(3).setHeightInPoints(26);
        String[] ah = {"Diagnostic Metric", "Value", "Benchmark / Signal", "Category"};
        for (int i = 0; i < ah.length; i++) {
            ExecutiveExcelReportGenerator.put(advSheet, 3, i, ah[i], i == 1 ? styles.tblHeaderRight : styles.tblHeader);
        }

        BigDecimal fixedSpend = snap.expenses().stream().filter(Expense::isRecurring)
                .map(x -> ExecutiveExcelReportGenerator.nz(x.getAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal totalBudgetCap = snap.budgets().stream()
                .map(b -> ExecutiveExcelReportGenerator.nz(b.getLimitAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal goalSaved = snap.totalSaved();
        BigDecimal goalTarget = snap.savingsGoals().stream()
                .map(g -> ExecutiveExcelReportGenerator.nz(g.getTargetAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal netLoanPos = loans.openLent().subtract(loans.openBorrowed());
        BigDecimal adjLiquidity = snap.net().add(netLoanPos);
        BigDecimal advDailyBurn = snap.spend().divide(BigDecimal.valueOf(today.getDayOfMonth()), 2, RoundingMode.HALF_UP);
        BigDecimal projected30d = advDailyBurn.multiply(BigDecimal.valueOf(30));
        double fixedRatio = snap.spend().signum() > 0 ? fixedSpend.divide(snap.spend(), 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
        double budgetUtil = totalBudgetCap.signum() > 0 ? snap.spend().divide(totalBudgetCap, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;
        double goalPct = goalTarget.signum() > 0 ? goalSaved.divide(goalTarget, 4, RoundingMode.HALF_UP).doubleValue() : 0.0;

        Object[][] advRows = {
                {"Total Verified Inflow", snap.income(), "Primary cash inflow", "Cash Flow", "MONEY"},
                {"Total Net Outflow", snap.spend(), "Expenses net of reimbursements", "Cash Flow", "MONEY"},
                {"Net Cash Surplus / Deficit", snap.net(), snap.net().signum() >= 0 ? "Positive retention" : "Overspending alert", "Cash Flow", "MONEY"},
                {"Capital Savings Rate", snap.savingsRate(), snap.savingsRate() >= 0.20 ? "Healthy (>= 20%)" : "Below 20% target", "Ratios", "PCT"},
                {"Fixed / Recurring Spend Share", fixedRatio, fixedRatio <= 0.50 ? "Within 50% Needs rule" : "High fixed burden", "Ratios", "PCT"},
                {"Daily Burn Rate", advDailyBurn, "Average daily outflow velocity", "Velocity", "MONEY"},
                {"30-Day Run-Rate Projection", projected30d, "Projected monthly spend at current pace", "Velocity", "MONEY"},
                {"Total Configured Budget Cap", totalBudgetCap, snap.budgets().size() + " active category limits", "Budgets", "MONEY"},
                {"Overall Budget Utilization", budgetUtil, budgetUtil <= 0.85 ? "On track" : "Approaching / over cap", "Budgets", "PCT"},
                {"Savings Goals Funded Progress", goalPct, symbol + " " + ExecutiveReportData.fmt(goalSaved) + " / " + symbol + " " + ExecutiveReportData.fmt(goalTarget), "Goals", "PCT"},
                {"Open Peer Receivables (Lent)", loans.openLent(), "Unsettled amounts owed to you", "Loans", "MONEY"},
                {"Open Peer Payables (Borrowed)", loans.openBorrowed(), "Unsettled amounts you owe", "Loans", "MONEY"},
                {"Net Peer Loan Position", netLoanPos, netLoanPos.signum() >= 0 ? "Net lender" : "Net borrower", "Loans", "MONEY"},
                {"Loan-Adjusted Net Liquidity", adjLiquidity, "Net cash flow + unsettled loan balance", "Net Worth", "MONEY"},
        };
        for (int i = 0; i < advRows.length; i++) {
            int r = 4 + i;
            boolean z = (i % 2 == 1);
            advSheet.createRow(r).setHeightInPoints(23);
            ExecutiveExcelReportGenerator.put(advSheet, r, 0, String.valueOf(advRows[i][0]), z ? styles.dataLeftZebra : styles.dataLeft);
            if ("PCT".equals(advRows[i][4])) {
                ExecutiveExcelReportGenerator.put(advSheet, r, 1, ((Number) advRows[i][1]).doubleValue(), z ? styles.dataPctZebra : styles.dataPct);
            } else {
                ExecutiveExcelReportGenerator.put(advSheet, r, 1, (BigDecimal) advRows[i][1], z ? styles.dataMoneyZebra : styles.dataMoney);
            }
            ExecutiveExcelReportGenerator.put(advSheet, r, 2, String.valueOf(advRows[i][2]), z ? styles.dataLeftZebra : styles.dataLeft);
            ExecutiveExcelReportGenerator.put(advSheet, r, 3, String.valueOf(advRows[i][3]), z ? styles.dataCenterZebra : styles.dataCenter);
        }
        ExecutiveExcelReportGenerator.widths(advSheet, new int[]{34, 20, 38, 16});
    }
}
