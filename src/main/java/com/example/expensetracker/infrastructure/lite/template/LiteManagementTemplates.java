package com.example.expensetracker.infrastructure.lite.template;

import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.user.model.User;

import java.util.List;

/**
 * HTML 4.01 Transitional templates for {@code /lite} management pages
 * (budgets, custom categories, and profile settings).
 */
final class LiteManagementTemplates {

    private LiteManagementTemplates() {
    }

    static String budgetsView(User user, List<Category> categories, List<BudgetStatusDto> statuses,
                              String msg, String err, String csrfToken) {
        String hiddenCsrf = LitePageShell.csrfInput(csrfToken);
        String catOptions = LitePageShell.categoryOptions(categories);
        StringBuilder rows = new StringBuilder();
        if (statuses.isEmpty()) {
            rows.append("<tr><td colspan=\"5\" class=\"empty-cell\">No budgets yet — set a category limit above to track spending.</td></tr>");
        } else {
            for (BudgetStatusDto b : statuses) {
                rows.append("""
                        <tr>
                          <td>%s</td>
                          <td class="num">%s</td>
                          <td class="num">%s</td>
                          <td class="num">%.1f%%</td>
                          <td>
                            <form method="post" action="/lite/budgets/%d/delete" style="margin:0;">
                              %s
                              <input type="submit" class="btn-quiet" value="Remove">
                            </form>
                          </td>
                        </tr>
                        """.formatted(
                        LitePageShell.esc(b.categoryName()),
                        b.spent() != null ? b.spent().toPlainString() : "0",
                        b.limit() != null ? b.limit().toPlainString() : "0",
                        b.percentage(),
                        b.budgetId(),
                        hiddenCsrf
                ));
            }
        }
        String body = """
                %s
                %s
                <div class="card">
                  <h3>Set category budget</h3>
                  <form method="post" action="/lite/budgets">
                    %s
                    <p>
                      <label>Category <select name="categoryId">%s</select></label>
                      <label>Limit <input type="text" name="limitAmount" size="10" value=""></label>
                      <label>Period <select name="period"><option value="MONTHLY">Monthly</option><option value="WEEKLY">Weekly</option><option value="YEARLY">Yearly</option></select></label>
                      <input type="submit" value="Save budget">
                    </p>
                  </form>
                </div>
                <h3>Active budgets (%d)</h3>
                <div class="tbl-wrap"><table class="tbl">
                  <tr><th>Category</th><th class="num">Spent</th><th class="num">Limit</th><th class="num">Used</th><th>Action</th></tr>
                  %s
                </table></div>
                """.formatted(
                LitePageShell.navBar(user, "budgets", csrfToken),
                LitePageShell.flash(msg, err),
                hiddenCsrf,
                catOptions,
                statuses.size(),
                rows
        );
        return LitePageShell.wrapPage("Budgets — ExpenseTracker Lite", body);
    }

    static String categoriesView(User user, List<Category> globalCats, List<Category> userCats,
                                 String msg, String err, String csrfToken) {
        String hiddenCsrf = LitePageShell.csrfInput(csrfToken);
        StringBuilder userRows = new StringBuilder();
        if (userCats.isEmpty()) {
            userRows.append("<tr><td colspan=\"2\" class=\"empty-cell\">No custom categories yet — add one above to organize expenses your way.</td></tr>");
        } else {
            for (Category c : userCats) {
                userRows.append("""
                        <tr>
                          <td>%s</td>
                          <td>
                            <form method="post" action="/lite/categories/%d/delete" style="margin:0;">
                              %s
                              <input type="submit" class="btn-quiet" value="Delete">
                            </form>
                          </td>
                        </tr>
                        """.formatted(LitePageShell.esc(c.getName()), c.getId(), hiddenCsrf));
            }
        }
        String globalList = globalCats.stream()
                .map(c -> LitePageShell.esc(c.getName()))
                .reduce((a, b) -> a + ", " + b)
                .orElse("None");
        String body = """
                %s
                %s
                <div class="card">
                  <h3>Create custom category</h3>
                  <form method="post" action="/lite/categories">
                    %s
                    <p>
                      <label>Category name <input type="text" name="name" size="24" value=""></label>
                      <input type="submit" value="Add category">
                    </p>
                  </form>
                </div>
                <h3>Your custom categories (%d)</h3>
                <div class="tbl-wrap"><table class="tbl">
                  <tr><th>Category name</th><th>Action</th></tr>
                  %s
                </table></div>
                <p class="muted"><b>System categories:</b> %s</p>
                """.formatted(
                LitePageShell.navBar(user, "categories", csrfToken),
                LitePageShell.flash(msg, err),
                hiddenCsrf,
                userCats.size(),
                userRows,
                globalList
        );
        return LitePageShell.wrapPage("Categories — ExpenseTracker Lite", body);
    }

    static String profileView(User user, String msg, String err, String csrfToken) {
        String cur = user.getCurrency() != null ? user.getCurrency() : "INR";
        String body = """
                %s
                %s
                <div class="card auth-card" style="margin-left:0;">
                  <h3>Profile settings</h3>
                  <p class="muted"><b>Email:</b> %s &middot; <b>Role:</b> %s</p>
                  <form method="post" action="/lite/profile">
                    %s
                    <p><label>Display name
                      <input type="text" name="name" size="28" value="%s"></label></p>
                    <p><label>Preferred currency (3-letter ISO)
                      <input type="text" name="currency" size="8" value="%s"></label></p>
                    <p><input type="submit" value="Save profile"></p>
                  </form>
                </div>
                """.formatted(
                LitePageShell.navBar(user, "profile", csrfToken),
                LitePageShell.flash(msg, err),
                LitePageShell.esc(user.getEmail()),
                LitePageShell.esc(user.getRole() != null ? user.getRole().name() : "USER"),
                LitePageShell.csrfInput(csrfToken),
                LitePageShell.esc(user.getName()),
                LitePageShell.esc(cur)
        );
        return LitePageShell.wrapPage("Profile — ExpenseTracker Lite", body);
    }
}
