package com.example.expensetracker.infrastructure.lite.template;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.model.User;

import java.math.BigDecimal;
import java.util.List;

/**
 * HTML 4.01 Transitional template renderer for the {@code /lite/dashboard} view.
 */
final class LiteDashboardTemplates {

    private LiteDashboardTemplates() {
    }

    static String dashboardView(User user, String cur, BigDecimal net, BigDecimal totalIn, BigDecimal totalOut,
                                String today, List<Category> categories, List<Expense> expenses,
                                List<IncomeDto> incomes, String msg, String err, String csrfToken) {
        String hiddenCsrf = LitePageShell.csrfInput(csrfToken);
        String catOptions = LitePageShell.categoryOptions(categories);
        String expRows = buildExpenseRows(expenses, hiddenCsrf);
        String incRows = buildIncomeRows(incomes, hiddenCsrf);

        String body = """
                %s
                %s
                <div class="summary-grid">
                  <div class="summary-cell">
                    <span class="summary-label">Net balance</span>
                    <span class="summary-val">%s %s</span>
                  </div>
                  <div class="summary-cell">
                    <span class="summary-label">Total inflow</span>
                    <span class="summary-val inflow">%s %s</span>
                  </div>
                  <div class="summary-cell">
                    <span class="summary-label">Total outflow</span>
                    <span class="summary-val outflow">%s %s</span>
                  </div>
                </div>

                <div class="card">
                  <h3>Record expense</h3>
                  <form method="post" action="/lite/expenses">
                    %s
                    <p>
                      <label>Amount <input type="text" name="amount" size="10" value=""></label>
                      <label>Date <input type="text" name="date" size="11" value="%s"></label>
                      <label>Note <input type="text" name="description" size="22" value=""></label>
                      <label>Category <select name="categoryId">%s</select></label>
                      <input type="submit" value="Save expense">
                    </p>
                  </form>
                </div>

                <div class="card">
                  <h3>Record income</h3>
                  <form method="post" action="/lite/incomes">
                    %s
                    <p>
                      <label>Amount <input type="text" name="amount" size="10" value=""></label>
                      <label>Date <input type="text" name="date" size="11" value="%s"></label>
                      <label>Source <input type="text" name="source" size="22" value=""></label>
                      <input type="submit" value="Save income">
                    </p>
                  </form>
                </div>

                <h3>Recent expenses (%d)</h3>
                <div class="tbl-wrap"><table class="tbl">
                  <tr><th>Date</th><th>Category</th><th>Item</th><th class="num">Amount</th><th>Action</th></tr>
                  %s
                </table></div>

                <h3>Recent incomes (%d)</h3>
                <div class="tbl-wrap"><table class="tbl">
                  <tr><th>Date</th><th>Source</th><th class="num">Amount</th><th>Action</th></tr>
                  %s
                </table></div>
                <hr>
                <p class="muted"><a href="/dashboard.html">Open full web app</a></p>
                """.formatted(
                LitePageShell.navBar(user, "dashboard", csrfToken),
                LitePageShell.flash(msg, err),
                LitePageShell.esc(cur), net.toPlainString(),
                LitePageShell.esc(cur), totalIn.toPlainString(),
                LitePageShell.esc(cur), totalOut.toPlainString(),
                hiddenCsrf,
                LitePageShell.esc(today), catOptions,
                hiddenCsrf,
                LitePageShell.esc(today),
                expenses.size(), expRows,
                incomes.size(), incRows
        );
        return LitePageShell.wrapPage("Dashboard — ExpenseTracker Lite", body);
    }

    private static String buildExpenseRows(List<Expense> expenses, String hiddenCsrf) {
        if (expenses.isEmpty()) {
            return "<tr><td colspan=\"5\" class=\"empty-cell\">No expenses yet — use the form above to record your first one.</td></tr>";
        }
        StringBuilder expRows = new StringBuilder();
        for (Expense e : expenses.stream().limit(25).toList()) {
            String catName = e.getCategory() != null ? e.getCategory().getName() : "Uncategorized";
            expRows.append("""
                    <tr>
                      <td class="date-col">%s</td>
                      <td>%s</td>
                      <td>%s</td>
                      <td class="num outflow">%s</td>
                      <td>
                        <form method="post" action="/lite/expenses/%d/delete" style="margin:0;">
                          %s
                          <input type="submit" class="btn-quiet" value="Delete">
                        </form>
                      </td>
                    </tr>
                    """.formatted(
                    e.getExpenseDate() != null ? LitePageShell.esc(e.getExpenseDate().toString()) : "-",
                    LitePageShell.esc(catName),
                    LitePageShell.esc(e.getDescription() != null ? e.getDescription() : "Expense"),
                    e.getAmount() != null ? e.getAmount().toPlainString() : "0",
                    e.getId(),
                    hiddenCsrf
            ));
        }
        return expRows.toString();
    }

    private static String buildIncomeRows(List<IncomeDto> incomes, String hiddenCsrf) {
        if (incomes.isEmpty()) {
            return "<tr><td colspan=\"4\" class=\"empty-cell\">No incomes yet — use the form above to record your first one.</td></tr>";
        }
        StringBuilder incRows = new StringBuilder();
        for (IncomeDto i : incomes.stream().limit(15).toList()) {
            boolean isCustody = "CUSTODY".equalsIgnoreCase(i.kind());
            String sourceLabel = LitePageShell.esc(i.source() != null ? i.source() : "Income")
                    + (isCustody ? " <span class=\"muted\">[Safekeeping &middot; Excluded]</span>" : "");
            incRows.append("""
                    <tr>
                      <td class="date-col">%s</td>
                      <td>%s</td>
                      <td class="num inflow">%s</td>
                      <td>
                        <form method="post" action="/lite/incomes/%d/delete" style="margin:0;">
                          %s
                          <input type="submit" class="btn-quiet" value="Delete">
                        </form>
                      </td>
                    </tr>
                    """.formatted(
                    i.incomeDate() != null ? LitePageShell.esc(i.incomeDate().toString()) : "-",
                    sourceLabel,
                    i.amount() != null ? i.amount().toPlainString() : "0",
                    i.id(),
                    hiddenCsrf
            ));
        }
        return incRows.toString();
    }
}
