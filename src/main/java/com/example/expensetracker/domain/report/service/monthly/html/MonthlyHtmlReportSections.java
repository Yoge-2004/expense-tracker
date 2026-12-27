package com.example.expensetracker.domain.report.service.monthly.html;

import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.goal.dto.SavingsGoalDto;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.report.dto.MonthlyReportDto;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import org.springframework.web.util.HtmlUtils;

/**
 * HTML section renderers and sanitization/formatting helpers for {@link MonthlyHtmlReportGenerator}.
 */
final class MonthlyHtmlReportSections {

    private static final int MAX_TEXT_LENGTH = 500;

    private MonthlyHtmlReportSections() {
    }

    static void appendIncomeSection(StringBuilder html, List<IncomeDto> incomes, String currSymbol) {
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

    static void appendSavingsSection(StringBuilder html, List<SavingsGoalDto> goals, String currSymbol) {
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

    static void appendCategorySection(StringBuilder html, List<MonthlyReportDto.CategoryReportDto> categories, String currSymbol) {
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

    static void appendBudgetSection(StringBuilder html, List<MonthlyReportDto.BudgetReportDto> budgets, String currSymbol) {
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

    static void appendTopExpensesSection(StringBuilder html, List<ExpenseDto> topExpenses, String currSymbol) {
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

    static String escapeHtml(String text) {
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

    static String formatCurrencyAmount(BigDecimal amount) {
        return amount == null ? "0.00" : String.format(Locale.US, "%,.2f", amount);
    }

    static String formatPercent(double value) {
        return !Double.isFinite(value) ? "0.0" : String.format(Locale.US, "%.1f", value);
    }

    static String clampBarWidth(double value) {
        if (!Double.isFinite(value) || value <= 0.0) {
            return "0.0";
        }
        return String.format(Locale.US, "%.1f", Math.min(value, 100.0));
    }
}
