package com.example.expensetracker.domain.report.service.monthly.html;

import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.appendBudgetSection;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.appendCategorySection;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.appendIncomeSection;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.appendSavingsSection;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.appendTopExpensesSection;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.escapeHtml;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.formatCurrencyAmount;
import static com.example.expensetracker.domain.report.service.monthly.html.MonthlyHtmlReportSections.formatPercent;

/**
 * Generator for responsive, high-fidelity HTML monthly financial intelligence reports.
 *
 * <p>Constructs luxury-themed email summaries and printable letterhead statements
 * detailing cash flow summary, category breakdown, budget utilization, income inflows,
 * and savings goal progress.</p>
 *
 * @author Yogeshwaran
 */
@Component
public class MonthlyHtmlReportGenerator {

    private static final DateTimeFormatter GENERATION_DATE_FMT =
            DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.US);
    private static final int INITIAL_HTML_CAPACITY = 28_672;

    private static final Map<String, String> CURRENCY_SYMBOLS = Map.of(
            "INR", "₹",
            "USD", "$",
            "EUR", "€",
            "GBP", "£",
            "JPY", "¥"
    );

    private final Clock clock;

    public MonthlyHtmlReportGenerator() {
        this(Clock.systemUTC());
    }

    @Autowired
    public MonthlyHtmlReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public MonthlyHtmlReportGenerator(Clock clock) {
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
    }

    /** Constructs or generates monthly report html. */
    public String buildMonthlyReportHtml(String userName, MonthlyReportDto report) {
        return buildMonthlyReportHtml(userName, report, 1L);
    }

    /**
     * Renders responsive HTML financial report including cash flow summary, category breakdown,
     * budget limits, income inflows, savings goals milestones, and high-fidelity print letterhead.
     */
    public String buildMonthlyReportHtml(String userName, MonthlyReportDto report, Long userId) {
        Objects.requireNonNull(report, "MonthlyReportDto must not be null");

        String rawCurr = report.currency() != null && !report.currency().isBlank()
                ? report.currency().trim() : "INR";
        String safeUserName = escapeHtml(userName != null && !userName.isBlank() ? userName.trim() : "User");
        String safePeriod = escapeHtml(report.period());
        String safeCurrency = escapeHtml(rawCurr);
        String currSymbol = resolveCurrencySymbol(rawCurr, safeCurrency);

        long effectiveUserId = userId != null ? userId : 1L;
        String refCode = String.format(Locale.ROOT, "ET-STMT-%04d%02d-%04d",
                report.year(), report.month(), Math.floorMod(effectiveUserId, 10_000L));
        String generationDate = LocalDate.now(clock).format(GENERATION_DATE_FMT);

        StringBuilder html = new StringBuilder(INITIAL_HTML_CAPACITY);
        html.append("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
                .append("<meta charset=\"utf-8\">\n")
                .append("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n")
                .append("<title>ExpenseTracker Pro - Monthly Financial Statement - ")
                .append(safePeriod)
                .append("</title>\n<style>\n")
                .append(MonthlyHtmlReportStyles.REPORT_STYLES)
                .append("</style>\n</head>\n<body>\n  <div class=\"email-container\">\n");

        appendPrintLetterhead(html, refCode, generationDate, safeUserName, safePeriod, safeCurrency, currSymbol);
        appendEmailHeader(html, safePeriod, safeUserName);

        html.append("    <div class=\"email-body\">\n");
        appendMetricsSummary(html, report, currSymbol);
        appendInsightsSection(html, safeList(report.insights()));
        appendIncomeSection(html, safeList(report.incomes()), currSymbol);
        appendSavingsSection(html, safeList(report.savingsGoals()), currSymbol);
        appendCategorySection(html, safeList(report.categoryBreakdown()), currSymbol);
        appendBudgetSection(html, safeList(report.budgetStatuses()), currSymbol);
        appendTopExpensesSection(html, safeList(report.topExpenses()), currSymbol);
        html.append("    </div>\n");

        appendFooters(html, safeUserName, safePeriod, generationDate);
        html.append("  </div>\n</body>\n</html>\n");
        return html.toString();
    }

    private void appendPrintLetterhead(StringBuilder html, String refCode, String generationDate,
            String safeUserName, String safePeriod, String safeCurrency, String currSymbol) {
        html.append("    <!-- PRINT ONLY LETTERHEAD -->\n")
                .append("    <div class=\"print-letterhead\">\n")
                .append("      <div class=\"print-letterhead-top\">\n")
                .append("        <div>\n")
                .append("          <div class=\"print-brand\">EXPENSETRACKER PRO</div>\n")
                .append("          <div class=\"print-brand-tag\">Executive Wealth &amp; Cash Flow Advisory</div>\n")
                .append("        </div>\n")
                .append("        <div class=\"print-meta\">\n")
                .append("          <div class=\"print-meta-badge\">OFFICIAL STATEMENT</div>\n")
                .append("          <div>Statement Ref: <strong>").append(refCode).append("</strong></div>\n")
                .append("          <div>Issued: ").append(generationDate).append("</div>\n")
                .append("        </div>\n")
                .append("      </div>\n")
                .append("      <div class=\"print-client-strip\">\n")
                .append("        <div>\n")
                .append("          <div class=\"print-client-label\">Account Holder</div>\n")
                .append("          <div class=\"print-client-value\">").append(safeUserName).append("</div>\n")
                .append("        </div>\n")
                .append("        <div>\n")
                .append("          <div class=\"print-client-label\">Reporting Period</div>\n")
                .append("          <div class=\"print-client-value\">").append(safePeriod).append("</div>\n")
                .append("        </div>\n")
                .append("        <div>\n")
                .append("          <div class=\"print-client-label\">Functional Currency</div>\n")
                .append("          <div class=\"print-client-value\">").append(safeCurrency).append(" (").append(currSymbol).append(")</div>\n")
                .append("        </div>\n")
                .append("      </div>\n")
                .append("    </div>\n");
    }

    private void appendEmailHeader(StringBuilder html, String safePeriod, String safeUserName) {
        html.append("    <div class=\"email-header\">\n")
                .append("      <div class=\"brand-badge\"><span style=\"color:#c79a3e; margin-right:4px;\">✦</span> OBSIDIAN &amp; LUXURY GOLD EXECUTIVE STATEMENT</div>\n")
                .append("      <h1 style=\"color: #ece7d8; font-size: 24px; margin: 16px 0 6px 0; font-weight: 800;\">Financial Statement</h1>\n")
                .append("      <p style=\"color: #a8a395; font-size: 14px; margin: 0;\">").append(safePeriod)
                .append(" · Prepared for ").append(safeUserName).append("</p>\n")
                .append("    </div>\n");
    }

    private void appendMetricsSummary(StringBuilder html, MonthlyReportDto report, String currSymbol) {
        html.append("      <!-- Net Cash Flow Hero -->\n")
                .append("      <div class=\"hero-card\">\n")
                .append("        <div style=\"color: #a8a395; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;\">Monthly Net Inflow / Outflow</div>\n")
                .append("        <div class=\"hero-val\">").append(currSymbol).append(formatCurrencyAmount(report.totalOutflow())).append("</div>\n")
                .append("        <div style=\"font-size: 13px; color: #a8a395; margin-top: 6px;\">Based on ").append(report.transactionCount()).append(" recorded transactions</div>\n")
                .append("      </div>\n");

        html.append("      <!-- 4-Box Key Metrics Grid -->\n")
                .append("      <div class=\"stat-grid\">\n");
        appendStatCell(html, "Total Income", "#10b981", "+ " + currSymbol + formatCurrencyAmount(report.totalIncome()));
        appendStatCell(html, "Savings Rate", "#ece7d8", formatPercent(report.savingsRate()) + "%");
        html.append("      </div>\n      <div class=\"stat-grid\">\n");
        appendStatCell(html, "Net Cash Flow", "#c79a3e", currSymbol + formatCurrencyAmount(report.netCashFlow()));
        appendStatCell(html, "Daily Burn Rate", "#ece7d8", currSymbol + formatCurrencyAmount(report.dailyAverage()) + "/day");
        html.append("      </div>\n      <div class=\"stat-grid\" style=\"margin-bottom: 24px;\">\n");
        appendStatCell(html, "Budget Health Score", "#c79a3e", report.budgetHealthScore() + " / 100");
        appendStatCell(html, "Peak Transaction", "#ef4444", "- " + currSymbol + formatCurrencyAmount(report.highestExpenseAmount()));
        html.append("      </div>\n");

        html.append("      <!-- Fixed Subscriptions / Commitments -->\n")
                .append("      <div style=\"background: rgba(199, 154, 62, 0.08); border: 1px solid rgba(199, 154, 62, 0.2); border-radius: 12px; padding: 14px; margin-bottom: 24px;\">\n")
                .append("        <div style=\"font-size: 12px; font-weight: 700; color: #c79a3e; text-transform: uppercase; letter-spacing: 0.5px;\">Recurring Subscriptions &amp; Commitments</div>\n")
                .append("        <div style=\"font-size: 18px; font-weight: 800; color: #ece7d8; margin-top: 2px;\">")
                .append(currSymbol).append(formatCurrencyAmount(report.recurringTotal()))
                .append(" <span style=\"font-size: 12px; font-weight: normal; color: #a8a395;\">scheduled this cycle</span></div>\n")
                .append("      </div>\n");
    }

    private void appendStatCell(StringBuilder html, String label, String valueColor, String valueText) {
        html.append("        <div class=\"stat-cell\"><div class=\"stat-box\">")
                .append("<div style=\"color: #a8a395; font-size: 11px; font-weight: 700; text-transform: uppercase;\">")
                .append(label)
                .append("</div><div style=\"color: ").append(valueColor)
                .append("; font-size: 18px; font-weight: 800; margin-top: 4px;\">")
                .append(valueText)
                .append("</div></div></div>\n");
    }

    private void appendInsightsSection(StringBuilder html, List<String> insights) {
        html.append("      <div class=\"section-title\">Automated Financial Insights</div>\n")
                .append("      <div style=\"margin-bottom: 24px;\">\n");
        boolean rendered = false;
        for (String insight : insights) {
            if (insight == null || insight.isBlank()) {
                continue;
            }
            rendered = true;
            html.append("        <div class=\"insight-item\" style=\"padding: 10px 14px; background: rgba(199, 154, 62, 0.06); ")
                    .append("border-left: 3px solid #c79a3e; border-radius: 0 8px 8px 0; margin-bottom: 8px; ")
                    .append("font-size: 13px; color: #ece7d8; line-height: 1.5;\">")
                    .append(escapeHtml(insight))
                    .append("</div>\n");
        }
        if (!rendered) {
            html.append("        <div style=\"color: #a8a395; font-size: 13px;\">No automated insights generated for this period.</div>\n");
        }
        html.append("      </div>\n");
    }

    private void appendFooters(StringBuilder html, String safeUserName, String safePeriod, String generationDate) {
        html.append("    <div class=\"email-footer\">\n")
                .append("      <p style=\"margin: 0 0 6px 0; font-weight: 700; color: #a8a395;\">ExpenseTracker Pro — Intelligent Wealth &amp; Cash Flow Manager</p>\n")
                .append("      <p style=\"margin: 0;\">This is an automated monthly financial briefing generated for your account. Keep track of your daily expenses in the app for real-time intelligence.</p>\n")
                .append("    </div>\n")
                .append("    <!-- PRINT ONLY FOOTER -->\n")
                .append("    <div class=\"print-footer\">\n")
                .append("      <div class=\"print-footer-row\">\n")
                .append("        <div class=\"print-footer-left\">ExpenseTracker Pro Statements · Confidential Document</div>\n")
                .append("        <div class=\"print-footer-right\">\n")
                .append("          <span>Personal &amp; Confidential Statement for ").append(safeUserName).append("</span>\n")
                .append("          <div class=\"print-footer-sub\">Period: ").append(safePeriod).append(" · Generated: ").append(generationDate).append("</div>\n")
                .append("        </div>\n")
                .append("      </div>\n")
                .append("      <div class=\"print-footer-disclaimer\">This monthly financial performance statement is automatically compiled from authenticated transaction records for personal wealth tracking, tax planning, and audit preservation. Confidential document.</div>\n")
                .append("    </div>\n");
    }

    private static String resolveCurrencySymbol(String rawCurr, String safeCurrency) {
        return CURRENCY_SYMBOLS.getOrDefault(rawCurr.toUpperCase(Locale.ROOT), safeCurrency);
    }

    private static <T> List<T> safeList(List<T> list) {
        return list != null ? list : List.of();
    }
}
