package com.example.expensetracker.domain.user.service.auth;

import com.example.expensetracker.domain.user.dto.profile.DeleteAccountRequest;
import com.example.expensetracker.domain.user.model.User;

/**
 * Extension point (OCP) allowing additional re-authentication factors (such as WebAuthn/passkeys
 * or additional OIDC providers) to verify permanent account deletion without modifying
 * {@code UserController}.
 */
@FunctionalInterface
public interface AccountDeletionReauthVerifier {

    /**
     * Evaluates whether {@code request} proves fresh re-authentication for {@code user}.
     *
     * @param user    authenticated user requesting permanent deletion
     * @param request deletion confirmation credentials
     * @return {@code true} if re-authentication succeeded
     */
    boolean verify(User user, DeleteAccountRequest request);
}
