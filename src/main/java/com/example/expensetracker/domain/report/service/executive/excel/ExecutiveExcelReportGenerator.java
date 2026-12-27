package com.example.expensetracker.domain.report.service.executive.excel;


import com.example.expensetracker.domain.report.service.executive.ExecutiveReportData;
import com.example.expensetracker.domain.report.service.executive.ExecutiveReportDateRange;
import com.example.expensetracker.domain.budget.model.Budget;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.model.RecurringExpense;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.loan.model.LoanAdjustment;
import com.example.expensetracker.domain.report.service.transfer.ReportExportStrategy;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Orchestrates multi-tab executive financial Excel workbooks with charts and star-schema tabs.
 * Delegates primary dashboard layout to {@link ExecutiveExcelDashboardBuilder} and cell/sanitization
 * utilities to {@link ExecutiveExcelCellUtils} (SRP, &lt;= 250 LOC).
 */
@Slf4j
@Component
public class ExecutiveExcelReportGenerator implements ReportExportStrategy {

    private static final MediaType XLSX =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    static final BigDecimal PCT_90 = new BigDecimal("0.9");
    static final BigDecimal PCT_110 = new BigDecimal("1.1");
    static final BigDecimal PCT_120 = new BigDecimal("1.2");

    private final Clock clock;

    public ExecutiveExcelReportGenerator() {
        this(Clock.systemUTC());
    }

    @Autowired
    public ExecutiveExcelReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public ExecutiveExcelReportGenerator(Clock clock) {
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
    }

    @Override
    public String format() {
        return "excel";
    }

    @Override
    public MediaType mediaType() {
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

    /** Generates the multi-tab executive Excel workbook for the requested period and currency. */
    public byte[] generate(ExecutiveReportData d, ExecutiveReportDateRange range, String currency) {
        Objects.requireNonNull(d, "ExecutiveReportData must not be null");
        Objects.requireNonNull(range, "ExecutiveReportDateRange must not be null");

        String symbol = ExecutiveExcelCellUtils.symbol(currency);
        LocalDate today = LocalDate.now(clock);
        ReportSnapshot snap = ReportSnapshot.from(d, range, symbol, today);
        log.debug("Generating executive Excel workbook: period={}, expenses={}, incomes={}, currency={}",
                LoggingUtils.sanitize(range.label()), snap.expenses().size(), snap.incomes().size(), symbol);

        try (XSSFWorkbook wb = new XSSFWorkbook();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            POIXMLProperties.CoreProperties props = wb.getProperties().getCoreProperties();
            props.setTitle("ExpenseTracker Executive Financial Dashboard");
            props.setCreator("ExpenseTracker");
            props.setSubjectProperty("Executive Financial Dashboard - " + safe(range.label()));

            ExecutiveExcelWorkbookStyles styles = new ExecutiveExcelWorkbookStyles(wb, symbol, snap.net(), snap.savingsRate());

            ExecutiveExcelDashboardBuilder.buildDashboardSheet(wb, styles, snap, symbol, range, today);
            ExecutiveExcelSheetWriters.buildIncomeLedgerSheet(wb, styles, snap.incomes(), symbol);
            ExecutiveExcelSheetWriters.buildExpenseLedgerSheet(wb, styles, snap.expenses(), symbol);
            ExecutiveExcelSheetWriters.buildSavingsGoalsSheet(wb, styles, snap.savingsGoals(), symbol);
            ExecutiveExcelSheetWriters.buildSubscriptionsSheet(wb, styles, snap.subscriptions(), symbol);
            ExecutiveExcelSheetWriters.buildBudgetsSheet(wb, styles, snap.budgets(), symbol);
            ExecutiveExcelSheetWriters.buildCashFlowSheet(wb, styles, snap.incomes(), snap.expenses(), symbol);
            ExecutiveExcelSheetWriters.buildDimDateSheet(wb, styles, snap.incomes(), snap.expenses(), today);
            ExecutiveExcelSheetWriters.buildDimCategorySheet(wb, styles, snap.expenses(), snap.budgets(), symbol);
            LoanSummary loanSummary = ExecutiveExcelDashboardSections.buildLoansSheet(wb, styles, snap.loans());
            ExecutiveExcelDashboardSections.buildAdvancedAnalysisSheet(wb, styles, snap, loanSummary, symbol, range, today);

            wb.setSheetOrder("Advanced Analysis", 1);

            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(wb);
            } catch (Exception evalEx) {
                log.debug("Formula pre-evaluation skipped: {}", LoggingUtils.sanitize(evalEx.getMessage()));
            }
            wb.setSelectedTab(0);
            wb.write(out);
            return out.toByteArray();
        } catch (Exception ex) {
            log.error("Failed to generate executive Excel report: {}", LoggingUtils.sanitize(ex.getMessage()), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to create executive Excel report", ex);
        }
    }

    static XSSFSheet createStandardSheet(XSSFWorkbook wb, ExecutiveExcelWorkbookStyles styles, String name, String tabHex) {
        return ExecutiveExcelCellUtils.createStandardSheet(wb, styles, name, tabHex);
    }

    static void writeHeaderRow(XSSFSheet sheet, String[] headers, ExecutiveExcelWorkbookStyles styles, int rightAlignedCol) {
        ExecutiveExcelCellUtils.writeHeaderRow(sheet, headers, styles, rightAlignedCol);
    }

    static String safe(String value) {
        return ExecutiveExcelCellUtils.safe(value);
    }

    static String categoryName(Category cat) {
        return ExecutiveExcelCellUtils.categoryName(cat);
    }

    static String safeDate(LocalDate value) {
        return ExecutiveExcelCellUtils.safeDate(value);
    }

    static BigDecimal nz(BigDecimal value) {
        return ExecutiveExcelCellUtils.nz(value);
    }

    static void put(Sheet sheet, int row, int column, Object value, CellStyle style) {
        ExecutiveExcelCellUtils.put(sheet, row, column, value, style);
    }

    static void putFormula(Sheet sheet, int row, int column, String formula, CellStyle style) {
        ExecutiveExcelCellUtils.putFormula(sheet, row, column, formula, style);
    }

    static void widths(Sheet sheet, int[] widths) {
        ExecutiveExcelCellUtils.widths(sheet, widths);
    }

    record TableBounds(int cfStartRow, int cfEndRow, int timeStartRow, int timeEndRow, int tableEndRow) {}

    record LoanSummary(BigDecimal openLent, BigDecimal openBorrowed) {}

    record ReportSnapshot(
            List<Expense> expenses,
            List<Income> incomes,
            List<SavingsGoal> savingsGoals,
            List<RecurringExpense> subscriptions,
            List<Budget> budgets,
            List<LoanAdjustment> loans,
            List<String> insights,
            BigDecimal spend,
            BigDecimal income,
            BigDecimal net,
            BigDecimal totalSaved,
            BigDecimal dailyBurn,
            double savingsRate,
            double runwayMonths,
            int resilienceScore
    ) {
        static ReportSnapshot from(ExecutiveReportData d, ExecutiveReportDateRange range, String symbol, LocalDate today) {
            List<Expense> expenses = ExecutiveExcelCellUtils.safeList(d.expenses);
            List<Income> incomes = ExecutiveExcelCellUtils.safeList(d.incomes);
            List<SavingsGoal> savingsGoals = ExecutiveExcelCellUtils.safeList(d.savingsGoals);
            List<RecurringExpense> subscriptions = ExecutiveExcelCellUtils.safeList(d.subscriptions);
            List<Budget> budgets = ExecutiveExcelCellUtils.safeList(d.budgets);
            List<LoanAdjustment> loans = ExecutiveExcelCellUtils.safeList(d.loans());

            BigDecimal spend = nz(d.spend());
            BigDecimal income = nz(d.income());
            BigDecimal net = income.subtract(spend);
            double savingsRate = income.signum() > 0
                    ? Math.max(0.0, net.divide(income, 4, RoundingMode.HALF_UP).doubleValue()) : 0.0;

            int resilienceScore = 65;
            if (savingsRate >= 0.20) {
                resilienceScore += 20;
            } else if (savingsRate >= 0.10) {
                resilienceScore += 10;
            } else if (net.signum() < 0) {
                resilienceScore -= 20;
            }
            if (budgets.stream().allMatch(b -> b.getLimitAmount() != null && b.getLimitAmount().signum() > 0)) {
                resilienceScore += 10;
            }
            resilienceScore = Math.clamp(resilienceScore, 15, 99);

            int activeDays = expenses.isEmpty() ? 1 : 30;
            BigDecimal dailyBurn = spend.divide(BigDecimal.valueOf(activeDays), 2, RoundingMode.HALF_UP);
            BigDecimal totalSaved = savingsGoals.stream().map(g -> nz(g.getCurrentAmount())).reduce(BigDecimal.ZERO, BigDecimal::add);
            double runwayMonths = (spend.signum() > 0 && totalSaved.signum() > 0)
                    ? totalSaved.divide(spend, 1, RoundingMode.HALF_UP).doubleValue() : 0.0;

            List<String> insights = ExecutiveExcelCellUtils.safeList(d.insights(spend, income, symbol));
            return new ReportSnapshot(expenses, incomes, savingsGoals, subscriptions, budgets, loans, insights,
                    spend, income, net, totalSaved, dailyBurn, savingsRate, runwayMonths, resilienceScore);
        }
    }
}
