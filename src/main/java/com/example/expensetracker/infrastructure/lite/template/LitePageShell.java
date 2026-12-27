package com.example.expensetracker.infrastructure.lite.template;

import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import org.springframework.web.util.HtmlUtils;

import java.util.List;

/**
 * Shared HTML 4.01 Transitional document chrome, responsive dark/light CSS,
 * flash banners, navigation bar, and escaping helpers for {@code /lite} templates.
 */
final class LitePageShell {

    private LitePageShell() {
    }

    static String wrapPage(String title, String body) {
        return """
                <!DOCTYPE html>
                <html lang="en">
                <head>
                  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
                  <meta name="viewport" content="width=device-width, initial-scale=1.0">
                  <meta name="color-scheme" content="dark light">
                  <title>%s</title>
                  <style type="text/css">
                    *, *:before, *:after { box-sizing: border-box; }
                    html, body { max-width: 100%%; overflow-x: hidden; }
                    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; font-size: 15px; background: #0f1619; color: #f3eee4; max-width: 920px; margin: 0 auto; padding: 14px 12px 36px; line-height: 1.5; }
                    .brand { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 6px; padding-bottom: 10px; margin-bottom: 14px; border-bottom: 1px solid #26353c; }
                    .brand h1 { font-size: 20px; font-weight: 700; letter-spacing: -0.01em; color: #f3eee4; margin: 0; }
                    .brand span { font-size: 12.5px; color: #a8b8be; }
                    h2, h3 { color: #f3eee4; font-size: 17px; font-weight: 600; margin: 18px 0 8px; letter-spacing: -0.01em; }
                    a { color: #6ec5d6; text-decoration: none; }
                    a:hover { text-decoration: underline; }
                    :focus-visible { outline: 2px solid #d4ae6d; outline-offset: 2px; }
                    p, .ok, .err, .card, .tbl td { overflow-wrap: anywhere; word-break: break-word; }
                    .nav { background: #161f24; border: 1px solid #26353c; padding: 8px 10px; margin-bottom: 14px; border-radius: 10px; }
                    .nav-links { display: inline; }
                    .nav a { display: inline-block; padding: 6px 10px; margin: 2px 4px 2px 0; border-radius: 7px; font-size: 13.5px; font-weight: 600; color: #c6d0d4; }
                    .nav a:hover { background: #202d34; text-decoration: none; color: #f3eee4; }
                    .nav a.active { background: #24363e; color: #f3eee4; border: 1px solid #4b9aab; }
                    .num { font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; }
                    .date-col { font-variant-numeric: tabular-nums; white-space: nowrap; }
                    .inflow { color: #8ec07a; }
                    .outflow { color: #e6927a; }
                    .summary-grid { width: 100%%; display: table; table-layout: fixed; border-collapse: separate; border-spacing: 6px 0; margin: 0 0 14px; }
                    .summary-cell { display: table-cell; background: #161f24; border: 1px solid #26353c; border-radius: 10px; padding: 12px 14px; vertical-align: top; }
                    .summary-label { display: block; font-size: 12.5px; color: #a8b8be; margin-bottom: 4px; }
                    .summary-val { display: block; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; color: #f3eee4; }
                    .summary-val.inflow { color: #8ec07a; }
                    .summary-val.outflow { color: #e6927a; }
                    .tbl-wrap { width: 100%%; overflow-x: auto; -webkit-overflow-scrolling: touch; margin-bottom: 14px; border: 1px solid #26353c; border-radius: 10px; background: #161f24; }
                    .tbl { width: 100%%; border-collapse: collapse; border: 0; background: transparent; margin: 0; }
                    .tbl th { background: #1c272d; color: #a8b8be; font-size: 12.5px; font-weight: 600; text-align: left; padding: 9px 10px; border-bottom: 1px solid #26353c; white-space: nowrap; }
                    .tbl th.num { text-align: right; }
                    .tbl td { padding: 9px 10px; border-bottom: 1px solid #202d34; font-size: 13.5px; vertical-align: middle; }
                    .tbl tr:last-child td { border-bottom: 0; }
                    .empty-cell { color: #a8b8be; padding: 16px 12px; }
                    input, select { max-width: 100%%; min-height: 38px; background: #0f1619; color: #f3eee4; border: 1px solid #354750; padding: 7px 10px; border-radius: 7px; font-size: 14px; }
                    input[type=submit] { background: #d4ae6d; color: #0f1619; border-color: #d4ae6d; font-weight: 700; cursor: pointer; padding: 7px 14px; }
                    input[type=submit]:hover { background: #e0be82; }
                    input.btn-quiet { background: #1f2b31; color: #e6927a; border-color: #3a4a52; font-weight: 600; min-height: 32px; padding: 4px 10px; font-size: 12.5px; }
                    input.btn-quiet:hover { background: #2c2023; border-color: #b85c44; }
                    input.btn-nav { background: #1f2b31; color: #f3eee4; border-color: #354750; min-height: 34px; padding: 5px 11px; font-size: 13px; }
                    .ok { background: #142c24; border: 1px solid #3a7f63; color: #a6e3c7; padding: 10px 12px; border-radius: 8px; margin: 0 0 12px; }
                    .err { background: #33191d; border: 1px solid #b85c44; color: #f5bfb5; padding: 10px 12px; border-radius: 8px; margin: 0 0 12px; }
                    .muted { color: #a8b8be; font-size: 13px; }
                    .card { background: #161f24; border: 1px solid #26353c; padding: 16px; margin-bottom: 14px; border-radius: 10px; }
                    .card h3 { margin-top: 0; }
                    .card form p { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: flex-end; margin: 8px 0; }
                    .card label { font-size: 13px; color: #c6d0d4; display: inline-block; }
                    .card label input, .card label select { display: block; margin-top: 4px; }
                    .auth-card { max-width: 420px; margin: 20px auto; }
                    .auth-card input[type=text], .auth-card input[type=password], .auth-card select, .auth-card input[type=submit] { width: 100%%; }
                    .auth-card label { display: block; width: 100%%; }
                    hr { border: 0; border-top: 1px solid #26353c; margin: 18px 0; }
                    @media (prefers-color-scheme: light) {
                      body { background: #f3efe6; color: #1b2427; }
                      .brand { border-bottom-color: #d6cec0; }
                      .brand h1, h2, h3, .summary-val { color: #1b2427; }
                      .brand span, .muted, .summary-label, .tbl th, .empty-cell { color: #4d5c60; }
                      a { color: #1e6070; }
                      .nav, .summary-cell, .tbl-wrap, .card { background: #fcfaf5; border-color: #d6cec0; }
                      .nav a { color: #364549; }
                      .nav a:hover { background: #eae3d5; color: #1b2427; }
                      .nav a.active { background: #e3f0f2; color: #1b2427; border-color: #2a6f7f; }
                      .tbl th { background: #eee8db; border-bottom-color: #d6cec0; }
                      .tbl td { border-bottom-color: #e6dfd2; }
                      .card label { color: #364549; }
                      input, select { background: #ffffff; color: #1b2427; border-color: #b8c2c4; }
                      input[type=submit] { background: #2a6f7f; color: #fcfaf5; border-color: #2a6f7f; }
                      input[type=submit]:hover { background: #215966; }
                      input.btn-quiet { background: #fcfaf5; color: #a33e2d; border-color: #d4b5ae; }
                      input.btn-nav { background: #eee8db; color: #1b2427; border-color: #c8bfb0; }
                      .inflow, .summary-val.inflow { color: #385f28; }
                      .outflow, .summary-val.outflow { color: #a33e2d; }
                      .ok { background: #e5f3ec; border-color: #3a7f63; color: #1c4d3a; }
                      .err { background: #fceae7; border-color: #b85c44; color: #7a2619; }
                      hr { border-top-color: #d6cec0; }
                    }
                    @media (max-width: 640px) {
                      body { padding: 10px 8px 28px; }
                      .nav table, .nav tbody, .nav tr, .nav td { display: block; width: 100%%; text-align: left !important; }
                      .nav td + td { margin-top: 8px; padding-top: 8px; border-top: 1px solid #26353c; }
                      .summary-grid, .summary-cell { display: block; width: 100%%; margin: 0 0 8px; }
                      .tbl td, .tbl th { padding: 7px 6px; font-size: 13px; }
                    }
                    @media (max-width: 640px) and (prefers-color-scheme: light) {
                      .nav td + td { border-top-color: #d6cec0; }
                    }
                    @media (max-width: 320px) {
                      .nav a { padding: 5px 7px; font-size: 12.5px; }
                      .card { padding: 12px; }
                      input[type=text], input[type=password], select { width: 100%%; }
                    }
                  </style>
                </head>
                <body>
                  <div class="brand">
                    <h1>ExpenseTracker Lite</h1>
                    <span>Fast ledger &middot; No JavaScript required</span>
                  </div>
                  %s
                </body>
                </html>
                """.formatted(esc(title), body);
    }

    static String flash(String msg, String err) {
        StringBuilder sb = new StringBuilder();
        if (err != null && !err.isBlank()) {
            sb.append("<p class=\"err\">").append(esc(err)).append("</p>");
        }
        if (msg != null && !msg.isBlank()) {
            sb.append("<p class=\"ok\">").append(esc(msg)).append("</p>");
        }
        return sb.toString();
    }

    static String navBar(User user, String active, String csrfToken) {
        return """
                <div class="nav">
                  <table width="100%%" cellpadding="2" cellspacing="0" border="0">
                    <tr>
                      <td>
                        %s
                        %s
                        %s
                        %s
                        <a href="/lite/export/csv">Export CSV</a>
                      </td>
                      <td align="right">
                        <b>%s</b> <span class="muted">(%s)</span>
                        <form method="post" action="/lite/logout" style="display:inline;margin:0 0 0 6px;">
                          %s
                          <input type="submit" class="btn-nav" value="Sign out">
                        </form>
                      </td>
                    </tr>
                  </table>
                </div>
                """.formatted(
                navLink("dashboard", active, "/lite/dashboard", "Dashboard"),
                navLink("budgets", active, "/lite/budgets", "Budgets"),
                navLink("categories", active, "/lite/categories", "Categories"),
                navLink("profile", active, "/lite/profile", "Profile"),
                esc(user.getName()),
                esc(user.getCurrency() != null ? user.getCurrency() : "INR"),
                csrfInput(csrfToken)
        );
    }

    static String categoryOptions(List<Category> categories) {
        StringBuilder catOptions = new StringBuilder();
        for (Category c : categories) {
            catOptions.append("<option value=\"").append(c.getId()).append("\">")
                    .append(esc(c.getName())).append("</option>");
        }
        return catOptions.toString();
    }

    static String csrfInput(String csrfToken) {
        return "<input type=\"hidden\" name=\"" + BrowserSessionCookieService.CSRF_FORM_PARAM
                + "\" value=\"" + esc(csrfToken) + "\">";
    }

    private static String navLink(String key, String active, String href, String text) {
        if (key.equals(active)) {
            return "<a href=\"" + href + "\" class=\"active\" aria-current=\"page\">" + esc(text) + "</a>";
        }
        return "<a href=\"" + href + "\">" + esc(text) + "</a>";
    }

    static String esc(String s) {
        return s == null ? "" : HtmlUtils.htmlEscape(s);
    }
}
