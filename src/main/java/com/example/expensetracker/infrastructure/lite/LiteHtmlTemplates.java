package com.example.expensetracker.infrastructure.lite;

import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.math.BigDecimal;
import java.util.List;

import com.example.expensetracker.domain.budget.dto.BudgetStatusDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.security.BrowserSessionCookieService;

/**
 * Single-responsibility HTML 4.01 Transitional template renderer for {@code /lite}
 * using Java Text Blocks (zero JavaScript, compatible with legacy &amp; feature browsers).
 */
@Component
public class LiteHtmlTemplates {

    public String wrapPage(String title, String body) {
        return """
                <!DOCTYPE html>
                <html lang="en">
                <head>
                  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
                  <meta name="viewport" content="width=device-width, initial-scale=1.0">
                  <title>%s</title>
                  <style type="text/css">
                    *, *:before, *:after { box-sizing: border-box; }
                    html, body { max-width: 100%%; overflow-x: hidden; }
                    body { font-family: Arial, Helvetica, sans-serif; font-size: 14px; background: #0f141c; color: #f3ede4; max-width: 960px; margin: 10px auto; padding: 0 10px 24px; line-height: 1.45; }
                    h2, h3 { color: #d4ae6d; margin: 12px 0 6px; }
                    a { color: #5fc7e8; }
                    p, .ok, .err, .card, .tbl td, .tbl th { overflow-wrap: anywhere; word-break: break-word; }
                    .nav { background: #18202c; border: 1px solid #2b3545; padding: 8px 10px; margin-bottom: 10px; border-radius: 6px; }
                    .nav a { display: inline-block; margin: 2px 10px 2px 0; text-decoration: none; font-weight: bold; }
                    .tbl-wrap { width: 100%%; overflow-x: auto; -webkit-overflow-scrolling: touch; margin-bottom: 10px; }
                    .tbl { width: 100%%; border-collapse: collapse; border-color: #2c3545; background: #161c26; margin-bottom: 10px; }
                    .tbl-wrap .tbl { margin-bottom: 0; }
                    .tbl th { background: #1f2736; color: #d4ae6d; text-align: left; }
                    .tbl td, .tbl th { border: 1px solid #2c3545; padding: 6px; }
                    input, select { max-width: 100%%; background: #1d2432; color: #f3ede4; border: 1px solid #3c485e; padding: 6px 8px; border-radius: 4px; }
                    input[type=submit] { background: #d4ae6d; color: #0f141c; font-weight: bold; cursor: pointer; }
                    .ok { background: #15352b; border: 1px solid #2e8b72; color: #9be8cf; padding: 8px 10px; border-radius: 4px; }
                    .err { background: #3b171f; border: 1px solid #d15b66; color: #f5b5bc; padding: 8px 10px; border-radius: 4px; }
                    .muted { color: #9aa4b4; font-size: 12px; }
                    .card { background: #161c26; border: 1px solid #2c3545; padding: 12px; margin-bottom: 10px; border-radius: 6px; }
                    .card form p { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; margin: 6px 0; }
                    @media (max-width: 640px) {
                      .nav table, .nav tbody, .nav tr, .nav td { display: block; width: 100%%; text-align: left !important; }
                      .nav td + td { margin-top: 6px; padding-top: 6px; border-top: 1px solid #2b3545; }
                      .tbl td, .tbl th { padding: 5px; font-size: 12.5px; }
                    }
                  </style>
                </head>
                <body>
                  <h2>ExpenseTracker PRO &middot; Lite</h2>
                  %s
                </body>
                </html>
                """.formatted(esc(title), body);
    }

    public String flash(String msg, String err) {
        StringBuilder sb = new StringBuilder();
        if (err != null && !err.isBlank()) {
            sb.append("<p class=\"err\">").append(esc(err)).append("</p>");
        }
        if (msg != null && !msg.isBlank()) {
            sb.append("<p class=\"ok\">").append(esc(msg)).append("</p>");
        }
        return sb.toString();
    }

    public String navBar(User user, String active, String csrfToken) {
        return """
                <div class="nav">
                  <table width="100%%" cellpadding="2" cellspacing="0" border="0">
                    <tr>
                      <td>
                        <a href="/lite/dashboard">%s</a>
                        <a href="/lite/budgets">%s</a>
                        <a href="/lite/categories">%s</a>
                        <a href="/lite/profile">%s</a>
                        <a href="/lite/export/csv">Export CSV</a>
                      </td>
                      <td align="right">
                        <b>%s</b> (%s)
                        <form method="post" action="/lite/logout" style="display:inline;margin:0;">
                          %s
                          <input type="submit" value="Sign Out">
                        </form>
                      </td>
                    </tr>
                  </table>
                </div>
                """.formatted(
                label("dashboard", active, "Dashboard"),
                label("budgets", active, "Budgets"),
                label("categories", active, "Categories"),
                label("profile", active, "Profile"),
                esc(user.getName()),
                esc(user.getCurrency() != null ? user.getCurrency() : "INR"),
                csrfInput(csrfToken)
        );
    }

    public String loginView(String msg, String err) {
        String body = """
                %s
                <div class="card">
                  <h3>Sign In</h3>
                  <form method="post" action="/lite/login">
                    <p><label>Email or Username:<br>
                      <input type="text" name="identifier" size="28" value=""></label></p>
                    <p><label>Password (min 8 chars):<br>
                      <input type="password" name="password" size="28" value=""></label></p>
                    <p><input type="submit" value="Sign In to Vault"></p>
                  </form>
                  <p>
                    <a href="/lite/register">Create New Account</a> &middot;
                    <a href="/lite/forgot-password">Forgot Password?</a>
                  </p>
                </div>
                <p class="muted">Zero-JS Lite Mode &middot; Works on any browser.<br>
                  <a href="/index.html">Switch to Full Spatial App</a></p>
                """.formatted(flash(msg, err));
        return wrapPage("Sign In — ExpenseTracker Lite", body);
    }

    public String registerView(String msg, String err) {
        return registerView(msg, err, false);
    }

    public String registerView(String msg, String err, boolean emailVerificationEnabled) {
        String otpField = emailVerificationEnabled
                ? "<p><label>Email Verification Code (6-digit OTP):<br>"
                        + "<input type=\"text\" name=\"otp\" size=\"16\" value=\"\"></label></p>"
                : "";
        String body = """
                %s
                <div class="card">
                  <h3>Create Account</h3>
                  <form method="post" action="/lite/register">
                    <p><label>Full Name:<br>
                      <input type="text" name="name" size="28" value=""></label></p>
                    <p><label>Username (3-30 chars):<br>
                      <input type="text" name="username" size="28" value=""></label></p>
                    <p><label>Email Address:<br>
                      <input type="text" name="email" size="28" value=""></label></p>
                    <p><label>Password (min 8 chars):<br>
                      <input type="password" name="password" size="28" value=""></label></p>
                    %s
                    <p><label>Currency:<br>
                      <select name="currency">
                        <option value="INR">INR (&#8377;)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (&euro;)</option>
                        <option value="GBP">GBP (&pound;)</option>
                      </select></label></p>
                    <p><input type="submit" value="Create Vault Account"></p>
                  </form>
                  <p><a href="/lite/login">&larr; Back to Sign In</a></p>
                </div>
                """.formatted(flash(msg, err), otpField);
        return wrapPage("Sign Up — ExpenseTracker Lite", body);
    }

    public String forgotPasswordView(String msg, String err) {
        String body = """
                %s
                <div class="card">
                  <h3>Reset Password</h3>
                  <form method="post" action="/lite/forgot-password">
                    <p><label>Account Email:<br>
                      <input type="text" name="email" size="28" value=""></label></p>
                    <p><label>Email OTP or 6-Digit Security PIN:<br>
                      <input type="text" name="code" size="16" value=""></label></p>
                    <p><label>New Password (min 8 chars):<br>
                      <input type="password" name="newPassword" size="28" value=""></label></p>
                    <p><input type="submit" value="Reset Password"></p>
                  </form>
                  <p><a href="/lite/login">&larr; Back to Sign In</a></p>
                </div>
                """.formatted(flash(msg, err));
        return wrapPage("Reset Password — ExpenseTracker Lite", body);
    }

    public String dashboardView(User user, String cur, BigDecimal net, BigDecimal totalIn, BigDecimal totalOut,
                                String today, List<Category> categories, List<Expense> expenses,
                                List<IncomeDto> incomes, String msg, String err, String csrfToken) {
        String hiddenCsrf = csrfInput(csrfToken);
        StringBuilder catOptions = new StringBuilder();
        for (Category c : categories) {
            catOptions.append("<option value=\"").append(c.getId()).append("\">")
                    .append(esc(c.getName())).append("</option>");
        }

        StringBuilder expRows = new StringBuilder();
        if (expenses.isEmpty()) {
            expRows.append("<tr><td colspan=\"5\">No expenses recorded yet.</td></tr>");
        } else {
            for (Expense e : expenses.stream().limit(25).toList()) {
                String catName = e.getCategory() != null ? e.getCategory().getName() : "Uncategorized";
                expRows.append("""
                        <tr>
                          <td>%s</td>
                          <td>%s</td>
                          <td>%s</td>
                          <td>%s</td>
                          <td>
                            <form method="post" action="/lite/expenses/%d/delete" style="margin:0;">
                              %s
                              <input type="submit" value="X">
                            </form>
                          </td>
                        </tr>
                        """.formatted(
                        e.getExpenseDate() != null ? esc(e.getExpenseDate().toString()) : "-",
                        esc(catName),
                        esc(e.getDescription() != null ? e.getDescription() : "Expense"),
                        e.getAmount() != null ? e.getAmount().toPlainString() : "0",
                        e.getId(),
                        hiddenCsrf
                ));
            }
        }

        StringBuilder incRows = new StringBuilder();
        if (incomes.isEmpty()) {
            incRows.append("<tr><td colspan=\"4\">No incomes recorded yet.</td></tr>");
        } else {
            for (IncomeDto i : incomes.stream().limit(15).toList()) {
                boolean isCustody = "CUSTODY".equalsIgnoreCase(i.kind());
                String sourceLabel = esc(i.source() != null ? i.source() : "Income")
                        + (isCustody ? " <span class=\"muted\">[SAFEKEEPING &middot; EXCLUDED]</span>" : "");
                incRows.append("""
                        <tr>
                          <td>%s</td>
                          <td>%s</td>
                          <td>%s</td>
                          <td>
                            <form method="post" action="/lite/incomes/%d/delete" style="margin:0;">
                              %s
                              <input type="submit" value="X">
                            </form>
                          </td>
                        </tr>
                        """.formatted(
                        i.incomeDate() != null ? esc(i.incomeDate().toString()) : "-",
                        sourceLabel,
                        i.amount() != null ? i.amount().toPlainString() : "0",
                        i.id(),
                        hiddenCsrf
                ));
            }
        }

        String body = """
                %s
                %s
                <div class="tbl-wrap"><table width="100%%" cellpadding="6" cellspacing="0" border="1" class="tbl">
                  <tr><th>Net Balance</th><th>Total Inflow</th><th>Total Outflow</th></tr>
                  <tr>
                    <td><b>%s %s</b></td>
                    <td>%s %s</td>
                    <td>%s %s</td>
                  </tr>
                </table></div>

                <div class="card">
                  <h3>+ Record Expense</h3>
                  <form method="post" action="/lite/expenses">
                    %s
                    <p>Amount: <input type="text" name="amount" size="10" value="">
                       Date: <input type="text" name="date" size="10" value="%s"></p>
                    <p>Note: <input type="text" name="description" size="24" value=""></p>
                    <p>Category: <select name="categoryId">%s</select>
                       <input type="submit" value="Save Expense"></p>
                  </form>
                </div>

                <div class="card">
                  <h3>+ Record Income</h3>
                  <form method="post" action="/lite/incomes">
                    %s
                    <p>Amount: <input type="text" name="amount" size="10" value="">
                       Date: <input type="text" name="date" size="10" value="%s"></p>
                    <p>Source: <input type="text" name="source" size="22" value="">
                       <input type="submit" value="Save Income"></p>
                  </form>
                </div>

                <h3>Recent Expenses (%d)</h3>
                <div class="tbl-wrap"><table width="100%%" cellpadding="4" cellspacing="0" border="1" class="tbl">
                  <tr><th>Date</th><th>Category</th><th>Item</th><th>Amt</th><th>Del</th></tr>
                  %s
                </table></div>

                <h3>Recent Incomes (%d)</h3>
                <div class="tbl-wrap"><table width="100%%" cellpadding="4" cellspacing="0" border="1" class="tbl">
                  <tr><th>Date</th><th>Source</th><th>Amt</th><th>Del</th></tr>
                  %s
                </table></div>
                <hr>
                <p class="muted"><a href="/dashboard.html">Open Full Spatial App</a></p>
                """.formatted(
                navBar(user, "dashboard", csrfToken),
                flash(msg, err),
                esc(cur), net.toPlainString(),
                esc(cur), totalIn.toPlainString(),
                esc(cur), totalOut.toPlainString(),
                hiddenCsrf,
                esc(today), catOptions,
                hiddenCsrf,
                esc(today),
                expenses.size(), expRows,
                incomes.size(), incRows
        );
        return wrapPage("Dashboard — ExpenseTracker Lite", body);
    }

    public String budgetsView(User user, List<Category> categories, List<BudgetStatusDto> statuses,
                              String msg, String err, String csrfToken) {
        String hiddenCsrf = csrfInput(csrfToken);
        StringBuilder catOptions = new StringBuilder();
        for (Category c : categories) {
            catOptions.append("<option value=\"").append(c.getId()).append("\">")
                    .append(esc(c.getName())).append("</option>");
        }
        StringBuilder rows = new StringBuilder();
        if (statuses.isEmpty()) {
            rows.append("<tr><td colspan=\"5\">No budgets configured yet.</td></tr>");
        } else {
            for (BudgetStatusDto b : statuses) {
                rows.append("""
                        <tr>
                          <td>%s</td>
                          <td>%s</td>
                          <td>%s</td>
                          <td>%.1f%%</td>
                          <td>
                            <form method="post" action="/lite/budgets/%d/delete" style="margin:0;">
                              %s
                              <input type="submit" value="Remove">
                            </form>
                          </td>
                        </tr>
                        """.formatted(
                        esc(b.categoryName()),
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
                  <h3>+ Set Category Budget</h3>
                  <form method="post" action="/lite/budgets">
                    %s
                    <p>Category: <select name="categoryId">%s</select>
                       Limit: <input type="text" name="limitAmount" size="10" value="">
                       Period: <select name="period"><option value="MONTHLY">MONTHLY</option><option value="WEEKLY">WEEKLY</option><option value="YEARLY">YEARLY</option></select>
                       <input type="submit" value="Save Budget"></p>
                  </form>
                </div>
                <h3>Active Budgets (%d)</h3>
                <div class="tbl-wrap"><table width="100%%" cellpadding="4" cellspacing="0" border="1" class="tbl">
                  <tr><th>Category</th><th>Spent</th><th>Limit</th><th>Used</th><th>Act</th></tr>
                  %s
                </table></div>
                """.formatted(navBar(user, "budgets", csrfToken), flash(msg, err), hiddenCsrf, catOptions, statuses.size(), rows);
        return wrapPage("Budgets — ExpenseTracker Lite", body);
    }

    public String categoriesView(User user, List<Category> globalCats, List<Category> userCats,
                                 String msg, String err, String csrfToken) {
        String hiddenCsrf = csrfInput(csrfToken);
        StringBuilder userRows = new StringBuilder();
        if (userCats.isEmpty()) {
            userRows.append("<tr><td colspan=\"2\">No custom categories yet.</td></tr>");
        } else {
            for (Category c : userCats) {
                userRows.append("""
                        <tr>
                          <td>%s</td>
                          <td>
                            <form method="post" action="/lite/categories/%d/delete" style="margin:0;">
                              %s
                              <input type="submit" value="Delete">
                            </form>
                          </td>
                        </tr>
                        """.formatted(esc(c.getName()), c.getId(), hiddenCsrf));
            }
        }
        String globalList = globalCats.stream().map(c -> esc(c.getName())).reduce((a, b) -> a + ", " + b).orElse("None");
        String body = """
                %s
                %s
                <div class="card">
                  <h3>+ Create Custom Category</h3>
                  <form method="post" action="/lite/categories">
                    %s
                    <p>Name: <input type="text" name="name" size="24" value="">
                       <input type="submit" value="Add Category"></p>
                  </form>
                </div>
                <h3>Your Custom Categories (%d)</h3>
                <div class="tbl-wrap"><table width="100%%" cellpadding="4" cellspacing="0" border="1" class="tbl">
                  <tr><th>Category Name</th><th>Action</th></tr>
                  %s
                </table></div>
                <p class="muted"><b>System Categories:</b> %s</p>
                """.formatted(navBar(user, "categories", csrfToken), flash(msg, err), hiddenCsrf, userCats.size(), userRows, globalList);
        return wrapPage("Categories — ExpenseTracker Lite", body);
    }

    public String profileView(User user, String msg, String err, String csrfToken) {
        String cur = user.getCurrency() != null ? user.getCurrency() : "INR";
        String body = """
                %s
                %s
                <div class="card">
                  <h3>Profile Settings</h3>
                  <p><b>Email:</b> %s &middot; <b>Role:</b> %s</p>
                  <form method="post" action="/lite/profile">
                    %s
                    <p><label>Display Name:<br>
                      <input type="text" name="name" size="28" value="%s"></label></p>
                    <p><label>Preferred Currency (3-letter ISO):<br>
                      <input type="text" name="currency" size="8" value="%s"></label></p>
                    <p><input type="submit" value="Save Profile"></p>
                  </form>
                </div>
                """.formatted(
                navBar(user, "profile", csrfToken),
                flash(msg, err),
                esc(user.getEmail()),
                esc(user.getRole() != null ? user.getRole().name() : "USER"),
                csrfInput(csrfToken),
                esc(user.getName()),
                esc(cur)
        );
        return wrapPage("Profile — ExpenseTracker Lite", body);
    }

    private static String csrfInput(String csrfToken) {
        return "<input type=\"hidden\" name=\"" + BrowserSessionCookieService.CSRF_FORM_PARAM
                + "\" value=\"" + esc(csrfToken) + "\">";
    }

    private static String label(String key, String active, String text) {
        return key.equals(active) ? "[" + text + "]" : text;
    }

    public static String esc(String s) {
        return s == null ? "" : HtmlUtils.htmlEscape(s);
    }
}
