package com.example.expensetracker.domain.user.api.auth;

import com.example.expensetracker.common.web.HttpResponseSupport;
import com.example.expensetracker.domain.user.dto.auth.AuthResponse;
import com.example.expensetracker.domain.user.dto.auth.OAuthRequest;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.CustomUserDetails;
import com.example.expensetracker.domain.user.service.auth.UserRegistrationService;
import com.example.expensetracker.domain.user.service.profile.account.UserAccountManagementService;
import com.example.expensetracker.domain.user.service.profile.UserProfileService;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.security.bruteforce.LoginAttemptGuard;
import com.example.expensetracker.infrastructure.security.jwt.JwtService;
import com.example.expensetracker.infrastructure.security.oauth.GoogleIdTokenVerifier;
import com.example.expensetracker.infrastructure.security.oauth.GoogleOAuthProperties;
import com.example.expensetracker.infrastructure.security.web.BrowserSessionCookieService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;

/**
 * Shared authentication helper encapsulating OAuth user provisioning, lockout clearing,
 * authenticated principal resolution, account-status assertions, and no-store HTTP headers.
 */
@Slf4j
final class AuthFlowSupport {

    private static final int MAX_DETERMINISTIC_SUFFIX_ATTEMPTS = 8;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Base64.Encoder BASE64_URL = Base64.getUrlEncoder().withoutPadding();
    private static final String DISABLED_OR_LOCKED_MESSAGE =
            "Account is disabled or locked. Please contact support.";

    private AuthFlowSupport() {
    }

    static User resolveAuthenticatedUser(
            Authentication auth, String identifier, UserProfileService userProfileService) {
        if (auth.getPrincipal() instanceof CustomUserDetails cud && cud.getUser() != null) {
            return cud.getUser();
        }
        return userProfileService.findByIdentifier(identifier)
                .or(() -> userProfileService.findByEmail(identifier))
                .or(() -> userProfileService.findByIdentifier(auth.getName()))
                .or(() -> userProfileService.findByEmail(auth.getName()))
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
    }

    static User resolveOrProvisionOAuthUser(
            UserProfileService profileService,
            UserRegistrationService registrationService,
            GoogleIdTokenVerifier.VerifiedIdentity identity,
            OAuthRequest request) {
        return profileService.findByEmail(identity.email()).map(existingUser -> {
            assertAccountActive(existingUser, "Google OAuth login");
            if (identity.picture() != null && !identity.picture().isBlank()
                    && !identity.picture().equals(existingUser.getProfilePictureUrl())) {
                profileService.updateProfilePicture(existingUser.getId(), identity.picture());
                existingUser.setProfilePictureUrl(identity.picture());
            }
            return existingUser;
        }).orElseGet(() -> registerOAuthUser(registrationService, identity, request));
    }

    static User ensureAdminRole(User user, String adminEmail, UserAccountManagementService accountService) {
        if (user == null || user.getEmail() == null || adminEmail == null || adminEmail.isBlank()) {
            return user;
        }
        if (!user.getEmail().equalsIgnoreCase(adminEmail.trim())) {
            return user;
        }
        return accountService.ensureAdminRole(user, adminEmail);
    }

    static void assertAccountActive(User user, String context) {
        if (!user.isEnabled() || user.isAccountLocked()) {
            log.warn("{} rejected for disabled/locked account userId={}", context, user.getId());
            throw new BadCredentialsException(DISABLED_OR_LOCKED_MESSAGE);
        }
    }

    static void clearLockoutKeys(
            LoginAttemptGuard guard,
            String identifier,
            String canonicalLockKey,
            User user,
            HttpServletRequest request) {
        guard.recordSuccess(identifier, request);
        if (canonicalLockKey != null && !canonicalLockKey.equalsIgnoreCase(identifier)) {
            guard.recordSuccess(canonicalLockKey, request);
        }
        if (user != null) {
            String email = user.getEmail();
            if (email != null && !email.isBlank()
                    && !email.equalsIgnoreCase(identifier)
                    && !email.equalsIgnoreCase(canonicalLockKey)) {
                guard.recordSuccess(email, request);
            }
            String username = user.getUsername();
            if (username != null && !username.isBlank()
                    && !username.equalsIgnoreCase(identifier)
                    && !username.equalsIgnoreCase(canonicalLockKey)) {
                guard.recordSuccess(username, request);
            }
        }
    }

    static ResponseEntity<AuthResponse> issueAuthResponse(
            JwtService jwtService,
            BrowserSessionCookieService cookieService,
            User user,
            Boolean rememberMeFlag,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {
        String token = jwtService.generateToken(user.getId(), user.getEmail());
        boolean rememberMe = !Boolean.FALSE.equals(rememberMeFlag);
        boolean browserSession = rememberMe
                ? cookieService.issueIfBrowser(httpRequest, httpResponse, token)
                : cookieService.issueIfBrowser(httpRequest, httpResponse, token, false);
        return HttpResponseSupport.noStoreOk(new AuthResponse(
                browserSession ? null : token,
                user.getId(), user.getName(), user.getUsername(), user.getEmail(),
                user.getCurrency(), user.hasSecurityPin(), user.getProfilePictureUrl(),
                user.getRole().name()));
    }

    static User registerOAuthUser(
            UserRegistrationService registrationService,
            GoogleIdTokenVerifier.VerifiedIdentity identity,
            OAuthRequest request) {
        User newUser = new User();
        newUser.setName(identity.name());
        newUser.setEmail(identity.email());
        newUser.setPassword(generateRandomSecretPassword());
        newUser.setProfilePictureUrl(identity.picture());

        String reqCurrency = request.currency();
        newUser.setCurrency((reqCurrency != null && reqCurrency.trim().matches("^[A-Za-z]{3}$"))
                ? reqCurrency.trim().toUpperCase(Locale.ROOT)
                : "INR");

        String targetUsername = null;
        if (request.username() != null && request.username().trim().matches("^[a-zA-Z0-9._]{3,30}$")) {
            String candidate = request.username().trim();
            if (!registrationService.userExistsByUsername(candidate)) {
                targetUsername = candidate;
            }
        }
        newUser.setUsername(targetUsername != null
                ? targetUsername
                : generateUniqueOAuthUsername(registrationService, identity.email(), identity.name()));

        log.info("Auto-registering new user via Google OAuth: email={}, username={}, currency={}",
                LoggingUtils.maskEmail(newUser.getEmail()), newUser.getUsername(), newUser.getCurrency());
        return registrationService.registerUser(newUser);
    }

    static String resolvePrimaryGoogleClientId(
            ObjectProvider<GoogleOAuthProperties> propertiesProvider, String configuredClientId) {
        GoogleOAuthProperties props = propertiesProvider != null ? propertiesProvider.getIfAvailable() : null;
        if (props != null && !props.primaryClientId().isEmpty()) {
            return props.primaryClientId();
        }
        if (configuredClientId == null || configuredClientId.isBlank()) {
            return "";
        }
        for (String part : configuredClientId.split(",")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) return trimmed;
        }
        return "";
    }

    static <T> ResponseEntity<T> noStoreStatus(HttpStatus status, T body) {
        return ResponseEntity.status(status)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.PRAGMA, "no-cache")
                .body(body);
    }

    private static String generateRandomSecretPassword() {
        byte[] bytes = new byte[24];
        SECURE_RANDOM.nextBytes(bytes);
        return BASE64_URL.encodeToString(bytes);
    }

    private static String generateUniqueOAuthUsername(
            UserRegistrationService registrationService, String email, String name) {
        String base = "";
        if (email != null && email.contains("@")) {
            base = email.substring(0, email.indexOf('@')).replaceAll("[^a-zA-Z0-9._]", "_");
        } else if (name != null && !name.isBlank()) {
            base = name.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-zA-Z0-9._]", "_");
        }
        if (base.isEmpty() || base.chars().noneMatch(c -> (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))) {
            base = "user";
        } else if (base.length() < 3) {
            base = base + "user";
        }
        if (base.length() > 20) base = base.substring(0, 20);
        if (!registrationService.userExistsByUsername(base)) return base;
        for (int suffix = 1; suffix <= MAX_DETERMINISTIC_SUFFIX_ATTEMPTS; suffix++) {
            String candidate = base + suffix;
            if (!registrationService.userExistsByUsername(candidate)) return candidate;
        }
        String randomSuffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String prefix = base.length() > 21 ? base.substring(0, 21) : base;
        return prefix + "_" + randomSuffix;
    }
}
