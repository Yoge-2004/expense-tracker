package com.example.expensetracker.domain.report.service.monthly;

import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import java.math.BigDecimal;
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
import org.springframework.web.util.HtmlUtils;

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
    private static final int MAX_TEXT_LENGTH = 500;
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

    private void appendIncomeSection(StringBuilder html, List<IncomeDto> incomes, String currSymbol) {
        html.append("      <div class=\"section-title\">Income &amp; Earnings Streams</div>\n")
                .append("      <table class=\"report-table report-income-table\" style=\"width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px;\">\n")
                .append("        <thead><tr style=\"color: #a8a395; text-align: left; border-bottom: 1px solid rgba(236,231,216,0.15); font-size: 11px; text-transform: uppercase;\">")
                .append("<th style=\"padding: 6px 12px;\">Date</th>")
                .append("<th style=\"padding: 6px 12px;\">Description</th>")
                .append("<th style=\"padding: 6px 12px;\">Source</th>")
                .append("<th style=\"padding: 6px 12px; text-align: right;\">Amount</th>")
                .append("</tr></thead>\n        <tbody>\n");

        boolean rendered = false;
        for (IncomeDto inc : incomes) {
            if (inc == null) {
                continue;
            }
            rendered = true;
            boolean isCustody = "CUSTODY".equalsIgnoreCase(inc.kind());
            String color = isCustody ? "#a8a395" : "#10b981";
            String desc = inc.description() != null && !inc.description().isBlank() ? inc.description() : "Income Inflow";
            String source = inc.source() != null && !inc.source().isBlank() ? inc.source() : "General";

            html.append("          <tr class=\"report-row report-income-row\">")
                    .append("<td class=\"report-cell report-date\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); font-size: 13px; color: #a8a395;\">")
                    .append(inc.incomeDate() != null ? inc.incomeDate() : "—")
                    .append("</td><td class=\"report-cell report-desc\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); font-size: 13px; font-weight: 600; color: #ece7d8;\">")
                    .append(escapeHtml(desc))
                    .append("</td><td class=\"report-cell report-source\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); font-size: 12px; color: ")
                    .append(color).append(";\">").append(escapeHtml(source));
            if (isCustody) {
                html.append(" <span style=\"display:inline-block;padding:1px 6px;border-radius:4px;background:rgba(245,158,11,0.16);color:#f59e0b;font-size:10px;font-weight:700;vertical-align:middle;\">SAFEKEEPING</span>");
            }
            html.append("</td><td class=\"report-cell report-amount report-income-amount\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); text-align: right; font-weight: 700; color: ")
                    .append(color).append(";\">+ ").append(currSymbol).append(' ').append(formatCurrencyAmount(inc.amount()))
                    .append("</td></tr>\n");
        }
        if (!rendered) {
            html.append("          <tr><td colspan=\"4\" style=\"padding: 12px; color: #a8a395;\">No income recorded this month.</td></tr>\n");
        }
        html.append("        </tbody>\n      </table>\n");
    }

    private void appendSavingsSection(StringBuilder html, List<SavingsGoalDto> goals, String currSymbol) {
        html.append("      <div class=\"section-title\">Savings Goals &amp; Capital Accumulation</div>\n")
                .append("      <div style=\"margin-bottom: 24px;\">\n");
        boolean rendered = false;
        for (SavingsGoalDto g : goals) {
            if (g == null) {
                continue;
            }
            rendered = true;
            double pct = Double.isFinite(g.progressPercentage()) ? g.progressPercentage() : 0.0;
            boolean completed = "COMPLETED".equalsIgnoreCase(g.status()) || pct >= 100.0;
            String badgeColor = completed ? "#10b981" : "#3b82f6";
            String badgeText = completed ? "Achieved" : formatPercent(pct) + "%";
            String barWidth = clampBarWidth(pct);

            html.append("        <div class=\"report-card savings-card\" style=\"background: #10120e; border: 1px solid rgba(236,231,216,0.1); border-radius: 12px; padding: 16px; margin-bottom: 12px;\">\n")
                    .append("          <div class=\"card-head\" style=\"display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;\">")
                    .append("<span class=\"card-title\" style=\"font-size: 14px; font-weight: 700; color: #ece7d8;\">").append(escapeHtml(g.name())).append("</span>")
                    .append("<span class=\"savings-badge\" style=\"font-size: 12px; font-weight: 700; color: ").append(badgeColor)
                    .append("; background: rgba(255,255,255,0.05); padding: 3px 8px; border-radius: 6px;\">").append(badgeText).append("</span></div>\n")
                    .append("          <div class=\"progress-track\" style=\"background: rgba(255,255,255,0.08); height: 6px; border-radius: 999px; overflow: hidden; margin-bottom: 8px;\">")
                    .append("<div class=\"progress-fill\" style=\"background: ").append(badgeColor)
                    .append("; width: ").append(barWidth).append("%; height: 100%; border-radius: 999px;\"></div></div>\n")
                    .append("          <div class=\"card-foot\" style=\"display: flex; justify-content: space-between; font-size: 12px; color: #a8a395;\">")
                    .append("<span>Saved: <strong class=\"card-amt\">").append(currSymbol).append(' ').append(formatCurrencyAmount(g.currentAmount())).append("</strong></span>")
                    .append("<span>Target: <strong class=\"card-amt\">").append(currSymbol).append(' ').append(formatCurrencyAmount(g.targetAmount())).append("</strong>");
            if (g.targetDate() != null) {
                html.append(" · Due ").append(g.targetDate());
            }
            html.append("</span></div>\n        </div>\n");
        }
        if (!rendered) {
            html.append("        <div style=\"color: #a8a395; font-size: 13px;\">No active savings goals configured. Start a savings goal in your dashboard!</div>\n");
        }
        html.append("      </div>\n");
    }

    private void appendCategorySection(StringBuilder html, List<MonthlyReportDto.CategoryReportDto> categories, String currSymbol) {
        html.append("      <div class=\"section-title\">Category Outflows</div>\n")
                .append("      <table class=\"report-table report-cat-table\" style=\"width: 100%; border-collapse: collapse; margin-bottom: 24px;\">\n")
                .append("        <thead><tr style=\"color: #a8a395; text-align: left; border-bottom: 1px solid rgba(236,231,216,0.15); font-size: 11px; text-transform: uppercase;\">")
                .append("<th style=\"padding: 8px 12px;\">Category</th>")
                .append("<th style=\"padding: 8px 12px; text-align: right;\">Spent</th>")
                .append("<th style=\"padding: 8px 12px; text-align: right;\">Share</th>")
                .append("</tr></thead>\n        <tbody>\n");

        boolean rendered = false;
        for (MonthlyReportDto.CategoryReportDto c : categories) {
            if (c == null) {
                continue;
            }
            rendered = true;
            html.append("          <tr class=\"report-row report-cat-row\">")
                    .append("<td class=\"report-cell report-cat-name\" style=\"padding: 12px 14px; border-bottom: 1px solid rgba(236,231,216,0.08); font-weight: 600; color: #ece7d8;\">")
                    .append(escapeHtml(c.categoryName()))
                    .append("</td><td class=\"report-cell report-amount report-cat-amount\" style=\"padding: 12px 14px; border-bottom: 1px solid rgba(236,231,216,0.08); text-align: right; font-weight: 700; color: #c79a3e;\">")
                    .append(currSymbol).append(' ').append(formatCurrencyAmount(c.totalAmount()))
                    .append("</td><td class=\"report-cell report-share-cell\" style=\"padding: 12px 14px; border-bottom: 1px solid rgba(236,231,216,0.08); text-align: right;\">")
                    .append("<span class=\"report-share-badge\" style=\"display: inline-block; background: rgba(199, 154, 62, 0.12); color: #c79a3e; padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: 12px;\">")
                    .append(formatPercent(c.percentage())).append("%</span></td></tr>\n");
        }
        if (!rendered) {
            html.append("          <tr><td colspan=\"3\" style=\"padding: 12px; color: #a8a395;\">No spending recorded this month.</td></tr>\n");
        }
        html.append("        </tbody>\n      </table>\n");
    }

    private void appendBudgetSection(StringBuilder html, List<MonthlyReportDto.BudgetReportDto> budgets, String currSymbol) {
        html.append("      <div class=\"section-title\">Category Budget Adherence</div>\n")
                .append("      <div style=\"margin-bottom: 24px;\">\n");
        boolean rendered = false;
        for (MonthlyReportDto.BudgetReportDto b : budgets) {
            if (b == null) {
                continue;
            }
            rendered = true;
            double usage = Double.isFinite(b.usagePercentage()) ? b.usagePercentage() : 0.0;
            String badgeColor = usage > 100.0 ? "#ef4444" : (usage > 80.0 ? "#f59e0b" : "#10b981");
            String badgeText = usage > 100.0 ? "Exceeded" : (usage > 80.0 ? "Near Limit" : "On Track");
            String barWidth = clampBarWidth(usage);

            html.append("        <div class=\"report-card budget-card\" style=\"background: #10120e; border: 1px solid rgba(236,231,216,0.1); border-radius: 12px; padding: 16px; margin-bottom: 12px;\">\n")
                    .append("          <div class=\"card-head\" style=\"display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;\">")
                    .append("<span class=\"card-title\" style=\"font-size: 14px; font-weight: 700; color: #ece7d8;\">").append(escapeHtml(b.categoryName())).append("</span>")
                    .append("<span class=\"budget-badge\" style=\"font-size: 12px; font-weight: 700; color: ").append(badgeColor)
                    .append("; background: rgba(255,255,255,0.05); padding: 3px 8px; border-radius: 6px;\">")
                    .append(badgeText).append(" (").append(formatPercent(usage)).append("%)</span></div>\n")
                    .append("          <div class=\"progress-track\" style=\"background: rgba(255,255,255,0.08); height: 6px; border-radius: 999px; overflow: hidden; margin-bottom: 8px;\">")
                    .append("<div class=\"progress-fill\" style=\"background: ").append(badgeColor)
                    .append("; width: ").append(barWidth).append("%; height: 100%; border-radius: 999px;\"></div></div>\n")
                    .append("          <div class=\"card-foot\" style=\"display: flex; justify-content: space-between; font-size: 12px; color: #a8a395;\">")
                    .append("<span>Spent: <strong class=\"card-amt\">").append(currSymbol).append(' ').append(formatCurrencyAmount(b.spentAmount())).append("</strong></span>")
                    .append("<span>Limit: <strong class=\"card-amt\">").append(currSymbol).append(' ').append(formatCurrencyAmount(b.limitAmount())).append("</strong></span></div>\n")
                    .append("        </div>\n");
        }
        if (!rendered) {
            html.append("        <div style=\"color: #a8a395; font-size: 13px;\">No category budgets configured for this period.</div>\n");
        }
        html.append("      </div>\n");
    }

    private void appendTopExpensesSection(StringBuilder html, List<ExpenseDto> topExpenses, String currSymbol) {
        StringBuilder rows = new StringBuilder();
        for (ExpenseDto exp : topExpenses) {
            if (exp == null) {
                continue;
            }
            String desc = exp.description() != null && !exp.description().isBlank() ? exp.description() : "General Expense";
            String cat = exp.categoryName() != null && !exp.categoryName().isBlank() ? exp.categoryName() : "General";
            rows.append("          <tr class=\"report-row report-expense-row\">")
                    .append("<td class=\"report-cell report-date\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); font-size: 13px; color: #a8a395;\">")
                    .append(exp.expenseDate() != null ? exp.expenseDate() : "—")
                    .append("</td><td class=\"report-cell report-desc\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); font-size: 13px; font-weight: 600; color: #ece7d8;\">")
                    .append(escapeHtml(desc))
                    .append("</td><td class=\"report-cell report-cat\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); font-size: 12px; color: #c79a3e;\">")
                    .append(escapeHtml(cat))
                    .append("</td><td class=\"report-cell report-amount report-expense-amount\" style=\"padding: 10px 12px; border-bottom: 1px solid rgba(236,231,216,0.06); text-align: right; font-weight: 700; color: #ef4444;\">- ")
                    .append(currSymbol).append(' ').append(formatCurrencyAmount(exp.amount()))
                    .append("</td></tr>\n");
        }
        if (rows.isEmpty()) {
            return;
        }
        html.append("      <div class=\"section-title\">Largest Outflow Transactions</div>\n")
                .append("      <table class=\"report-table report-expense-table\" style=\"width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px;\">\n")
                .append("        <thead><tr style=\"color: #a8a395; text-align: left; border-bottom: 1px solid rgba(236,231,216,0.15); font-size: 11px; text-transform: uppercase;\">")
                .append("<th style=\"padding: 6px 12px;\">Date</th>")
                .append("<th style=\"padding: 6px 12px;\">Description</th>")
                .append("<th style=\"padding: 6px 12px;\">Category</th>")
                .append("<th style=\"padding: 6px 12px; text-align: right;\">Amount</th>")
                .append("</tr></thead>\n        <tbody>\n")
                .append(rows)
                .append("        </tbody>\n      </table>\n");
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

    private static String escapeHtml(String text) {
        if (text == null) {
            return "";
        }
        StringBuilder cleaned = new StringBuilder(Math.min(text.length(), MAX_TEXT_LENGTH + 3));
        for (int i = 0; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (ch == '\r' || ch == '\n' || ch == '\t') {
                cleaned.append(' ');
            } else if (ch < 0x20 || ch == 0x7F || isBidiControl(ch)) {
                continue;
            } else {
                cleaned.append(ch);
            }
            if (cleaned.length() >= MAX_TEXT_LENGTH) {
                cleaned.append("...");
                break;
            }
        }
        return HtmlUtils.htmlEscape(cleaned.toString());
    }

    private static boolean isBidiControl(char ch) {
        return (ch >= '\u202A' && ch <= '\u202E')
                || (ch >= '\u2066' && ch <= '\u2069')
                || ch == '\u200E'
                || ch == '\u200F';
    }

    private static String formatCurrencyAmount(BigDecimal amount) {
        if (amount == null) {
            return "0.00";
        }
        return String.format(Locale.US, "%,.2f", amount);
    }

    private static String formatPercent(double value) {
        if (!Double.isFinite(value)) {
            return "0.0";
        }
        return String.format(Locale.US, "%.1f", value);
    }

    private static String clampBarWidth(double value) {
        if (!Double.isFinite(value) || value <= 0.0) {
            return "0.0";
        }
        return String.format(Locale.US, "%.1f", Math.min(value, 100.0));
    }

    private static <T> List<T> safeList(List<T> list) {
        return list != null ? list : List.of();
    }
}
