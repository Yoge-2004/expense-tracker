package com.example.expensetracker.infrastructure.lite.template;

/**
 * HTML 4.01 Transitional templates for {@code /lite} authentication views
 * (sign-in, registration, and password recovery).
 */
final class LiteAuthTemplates {

    private LiteAuthTemplates() {
    }

    static String loginView(String msg, String err) {
        String body = """
                %s
                <div class="card auth-card">
                  <h3>Sign in</h3>
                  <form method="post" action="/lite/login">
                    <p><label>Email or username
                      <input type="text" name="identifier" size="28" value=""></label></p>
                    <p><label>Password (min 8 characters)
                      <input type="password" name="password" size="28" value=""></label></p>
                    <p><input type="submit" value="Sign in"></p>
                  </form>
                  <p class="muted">
                    <a href="/lite/register">Create account</a> &middot;
                    <a href="/lite/forgot-password">Forgot password?</a>
                  </p>
                </div>
                <p class="muted" style="text-align:center;">No JavaScript required &middot; Works on any browser.<br>
                  <a href="/index.html">Open full web app</a></p>
                """.formatted(LitePageShell.flash(msg, err));
        return LitePageShell.wrapPage("Sign In — ExpenseTracker Lite", body);
    }

    static String registerView(String msg, String err, boolean emailVerificationEnabled) {
        String otpField = emailVerificationEnabled
                ? "<p><label>Email verification code (6-digit OTP)"
                        + "<input type=\"text\" name=\"otp\" size=\"16\" value=\"\"></label></p>"
                : "";
        String body = """
                %s
                <div class="card auth-card">
                  <h3>Create account</h3>
                  <form method="post" action="/lite/register">
                    <p><label>Full name
                      <input type="text" name="name" size="28" value=""></label></p>
                    <p><label>Username (3–30 characters)
                      <input type="text" name="username" size="28" value=""></label></p>
                    <p><label>Email address
                      <input type="text" name="email" size="28" value=""></label></p>
                    <p><label>Password (min 8 characters)
                      <input type="password" name="password" size="28" value=""></label></p>
                    %s
                    <p><label>Currency
                      <select name="currency">
                        <option value="INR">INR (&#8377;)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (&euro;)</option>
                        <option value="GBP">GBP (&pound;)</option>
                      </select></label></p>
                    <p><input type="submit" value="Create account"></p>
                  </form>
                  <p class="muted"><a href="/lite/login">Back to sign in</a></p>
                </div>
                """.formatted(LitePageShell.flash(msg, err), otpField);
        return LitePageShell.wrapPage("Sign Up — ExpenseTracker Lite", body);
    }

    static String forgotPasswordView(String msg, String err) {
        String body = """
                %s
                <div class="card auth-card">
                  <h3>Reset password</h3>
                  <form method="post" action="/lite/forgot-password">
                    <p><label>Account email
                      <input type="text" name="email" size="28" value=""></label></p>
                    <p><label>Email OTP or 6-digit security PIN
                      <input type="text" name="code" size="16" value=""></label></p>
                    <p><label>New password (min 8 characters)
                      <input type="password" name="newPassword" size="28" value=""></label></p>
                    <p><input type="submit" value="Reset password"></p>
                  </form>
                  <p class="muted"><a href="/lite/login">Back to sign in</a></p>
                </div>
                """.formatted(LitePageShell.flash(msg, err));
        return LitePageShell.wrapPage("Reset Password — ExpenseTracker Lite", body);
    }
}
