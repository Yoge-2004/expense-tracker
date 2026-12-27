package com.example.expensetracker.infrastructure.lite.web;


import com.example.expensetracker.infrastructure.lite.template.LiteHtmlTemplates;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.domain.user.service.recovery.PasswordResetService;
import com.example.expensetracker.infrastructure.exception.RateLimitExceededException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptGuard;
import com.example.expensetracker.infrastructure.security.ratelimit.RateLimited;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Objects;

/**
 * Thin SOLID controller for Zero-JS HTML 4.01 Transitional authentication and session
 * entrypoints ({@code /lite}, {@code /lite/login}, {@code /lite/register},
 * {@code /lite/forgot-password}, {@code /lite/logout}).
 *
 * <p>Authenticated ledger views and account-management views are handled by
 * {@link LiteLedgerController} and {@link LiteManagementController}.</p>
 */
@Slf4j
@Controller
@RequestMapping("/lite")
public class LiteWebController {

    private final AuthenticationManager authenticationManager;
    private final LiteSessionHelper sessionHelper;
    private final LiteHtmlTemplates templates;
    private final UserProfileService userProfileService;
    private final UserRegistrationService userRegistrationService;
    private final PasswordResetService passwordResetService;
    private final LoginAttemptGuard loginAttemptGuard;

    @Value("${app.auth.email-verification-enabled:false}")
    private boolean emailVerificationEnabled;

    @Autowired
    public LiteWebController(AuthenticationManager authenticationManager,
                             LiteSessionHelper sessionHelper,
                             LiteHtmlTemplates templates,
                             UserProfileService userProfileService,
                             UserRegistrationService userRegistrationService,
                             PasswordResetService passwordResetService,
                             LoginAttemptGuard loginAttemptGuard) {
        this.authenticationManager = Objects.requireNonNull(authenticationManager, "authenticationManager must not be null");
        this.sessionHelper = Objects.requireNonNull(sessionHelper, "sessionHelper must not be null");
        this.templates = Objects.requireNonNull(templates, "templates must not be null");
        this.userProfileService = Objects.requireNonNull(userProfileService, "userProfileService must not be null");
        this.userRegistrationService = Objects.requireNonNull(userRegistrationService, "userRegistrationService must not be null");
        this.passwordResetService = Objects.requireNonNull(passwordResetService, "passwordResetService must not be null");
        this.loginAttemptGuard = Objects.requireNonNull(loginAttemptGuard, "loginAttemptGuard must not be null");
    }

    /** Handles HTTP GET requests to root. */
    @GetMapping({"", "/"})
    public String root(HttpServletRequest req) {
        return sessionHelper.resolveUser(req).isPresent() ? "redirect:/lite/dashboard" : "redirect:/lite/login";
    }

    @GetMapping(value = "/login", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String loginPage(@RequestParam(required = false) String err,
                            @RequestParam(required = false) String msg) {
        return templates.loginView(msg, err);
    }

    @PostMapping("/login")
    @RateLimited(key = "lite-auth-login", message = "Too many login attempts. Please try again in %d seconds.")
    public String doLogin(@RequestParam(defaultValue = "") String identifier,
                          @RequestParam(defaultValue = "") String password,
                          HttpServletRequest req,
                          HttpServletResponse res) {
        String id = identifier.trim();
        if (id.length() < 3 || password.length() < 8) {
            return "redirect:/lite/login?err=" + LiteWebSupport.enc("Enter valid email/username and 8+ char password");
        }
        String canonicalLockKey = null;
        try {
            loginAttemptGuard.checkAllowed(id, req);
            if (!id.contains("@")) {
                canonicalLockKey = userProfileService.findByIdentifier(id)
                        .map(User::getEmail)
                        .filter(e -> !e.isBlank())
                        .orElse(null);
                if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                    loginAttemptGuard.checkAllowed(canonicalLockKey, req);
                }
            }
            Authentication auth = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(id, password));
            loginAttemptGuard.recordSuccess(id, req);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                loginAttemptGuard.recordSuccess(canonicalLockKey, req);
            }
            User user = auth.getPrincipal() instanceof CustomUserDetails cud
                    ? cud.getUser()
                    : userProfileService.findByIdentifier(id)
                            .or(() -> userProfileService.findByEmail(id))
                            .orElseThrow(() -> new BadCredentialsException("Account not found"));
            sessionHelper.issueCookie(user, req, res);
            return "redirect:/lite/dashboard";
        } catch (RateLimitExceededException ex) {
            return "redirect:/lite/login?err=" + LiteWebSupport.enc(ex.getMessage());
        } catch (BadCredentialsException ex) {
            loginAttemptGuard.recordFailure(id, req);
            if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(id)) {
                loginAttemptGuard.recordFailure(canonicalLockKey, req);
            }
            log.debug("Lite login failed (bad credentials) for {}: {}", LoggingUtils.maskEmail(id), LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/login?err=" + LiteWebSupport.enc("Invalid credentials");
        } catch (Exception ex) {
            log.debug("Lite login failed (unexpected error) for {}: {}", LoggingUtils.maskEmail(id), LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/login?err=" + LiteWebSupport.enc("Invalid credentials");
        }
    }

    @GetMapping(value = "/register", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String registerPage(@RequestParam(required = false) String err,
                               @RequestParam(required = false) String msg) {
        return templates.registerView(msg, err, emailVerificationEnabled);
    }

    @PostMapping("/register")
    @RateLimited(key = "lite-auth-register", message = "Too many registration attempts. Please try again in %d seconds.")
    public String doRegister(@RequestParam(defaultValue = "") String name,
                             @RequestParam(defaultValue = "") String username,
                             @RequestParam(defaultValue = "") String email,
                             @RequestParam(defaultValue = "") String password,
                             @RequestParam(defaultValue = "") String otp,
                             @RequestParam(defaultValue = "INR") String currency,
                             HttpServletRequest req,
                             HttpServletResponse res) {
        String cleanName = name.trim();
        String cleanUser = username.trim();
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        if (cleanName.length() < 2 || cleanUser.length() < 3 || !cleanEmail.contains("@") || password.length() < 8) {
            return "redirect:/lite/register?err=" + LiteWebSupport.enc("Fill all fields (password min 8 chars)");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > LiteWebSupport.MAX_PASSWORD_BYTES) {
            return "redirect:/lite/register?err=" + LiteWebSupport.enc("Password must not exceed 72 UTF-8 bytes");
        }
        try {
            boolean hasOtp = otp != null && !otp.isBlank();
            if (emailVerificationEnabled || hasOtp) {
                passwordResetService.verifySignupOtp(cleanEmail, otp != null ? otp.trim() : "");
            }
            User u = new User();
            u.setName(cleanName);
            u.setUsername(cleanUser);
            u.setEmail(cleanEmail);
            u.setPassword(password);
            u.setCurrency(LiteWebSupport.normalizeCurrency(currency));
            User created = userRegistrationService.registerUser(u);
            sessionHelper.issueCookie(created, req, res);
            return "redirect:/lite/dashboard?msg=" + LiteWebSupport.enc("Account created");
        } catch (Exception ex) {
            log.debug("Lite registration failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/register?err=" + LiteWebSupport.enc(
                    LiteWebSupport.safeErr(ex, "Could not create account. Verify inputs and try again."));
        }
    }

    @GetMapping(value = "/forgot-password", produces = MediaType.TEXT_HTML_VALUE)
    @ResponseBody
    public String forgotPasswordPage(@RequestParam(required = false) String err,
                                     @RequestParam(required = false) String msg) {
        return templates.forgotPasswordView(msg, err);
    }

    @PostMapping("/forgot-password")
    @RateLimited(key = "lite-auth-reset-password", maxRequests = 5, windowSeconds = 600, message = "Too many password reset attempts. Please try again in %d seconds.")
    public String doResetPassword(@RequestParam(defaultValue = "") String email,
                                  @RequestParam(defaultValue = "") String code,
                                  @RequestParam(defaultValue = "") String newPassword) {
        String cleanEmail = email.trim().toLowerCase(Locale.ROOT);
        String cleanCode = code.trim();
        if (!cleanEmail.contains("@") || cleanCode.length() < 4 || newPassword.length() < 8) {
            return "redirect:/lite/forgot-password?err=" + LiteWebSupport.enc("Enter valid email, OTP/PIN, and 8+ char password");
        }
        if (newPassword.getBytes(StandardCharsets.UTF_8).length > LiteWebSupport.MAX_PASSWORD_BYTES) {
            return "redirect:/lite/forgot-password?err=" + LiteWebSupport.enc("Password must not exceed 72 UTF-8 bytes");
        }
        try {
            passwordResetService.resetPassword(cleanEmail, cleanCode, newPassword);
            return "redirect:/lite/login?msg=" + LiteWebSupport.enc("Password updated — sign in now");
        } catch (Exception ex) {
            log.debug("Lite password reset failed: {}", LoggingUtils.sanitize(ex.getMessage()));
            return "redirect:/lite/forgot-password?err=" + LiteWebSupport.enc(
                    LiteWebSupport.safeErr(ex, "Could not reset password. Check verification code."));
        }
    }

    /** Handles HTTP POST {@code /logout} to do logout. */
    @PostMapping("/logout")
    public String doLogout(HttpServletRequest req, HttpServletResponse res) {
        sessionHelper.clearCookie(req, res);
        return "redirect:/lite/login?msg=Signed+out";
    }

    static String csvCell(String raw) {
        return LiteWebSupport.csvCell(raw);
    }
}
