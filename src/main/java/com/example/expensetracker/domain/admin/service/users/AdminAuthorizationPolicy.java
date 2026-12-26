package com.example.expensetracker.domain.admin.service.users;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.Objects;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;

/**
 * Access control and authorization policy engine for administrative operations.
 * Enforces strict role-based access control (RBAC), hierarchy ranking invariants,
 * step-up PIN verification, and protection of the last remaining Super Administrator account.
 *
 * @author Yogeshwaran
 */
@Component
@RequiredArgsConstructor
public class AdminAuthorizationPolicy {

    private final StepUpPinVerifier stepUpPinVerifier;

    /** Validates step up pin. */
    public void verifyStepUpPin(User actor, String stepUpPin) {
        stepUpPinVerifier.verify(actor, stepUpPin);
    }

    /** Executes {@code rank} (rank). */
    public static int rank(Role role) {
        return role == null ? 0 : role.rank();
    }

    /**
     * Super admins manage everyone; anyone else only themselves or accounts ranked strictly below them.
     */
    public void requireCanManage(User actor, User target) {
        if (actor == null) {
            throw new ForbiddenException("Authenticated actor is required");
        }
        if (target == null) {
            throw new BadRequestException("Target user is required");
        }
        if (actor.isSuperAdmin() || Objects.equals(actor.getId(), target.getId())) {
            return;
        }
        if (rank(actor.getRole()) <= rank(target.getRole())) {
            String targetRoleLabel = (target.getRole() != null ? target.getRole().name() : "ROLE_USER")
                    .replace("ROLE_", "").toLowerCase(Locale.ROOT).replace('_', ' ');
            throw new ForbiddenException("You do not have permission to manage an account with the "
                    + targetRoleLabel + " role");
        }
    }

    /** Executes {@code requireSuperAdminForPrivilegedRole} (require super admin for privileged role). */
    public void requireSuperAdminForPrivilegedRole(User actor, Role role) {
        if (actor == null) {
            throw new ForbiddenException("Authenticated actor is required");
        }
        if (rank(role) >= rank(Role.ROLE_ADMIN) && !actor.isSuperAdmin()) {
            throw new ForbiddenException("Only a Super Administrator can create Administrator or Super Administrator accounts");
        }
    }

    /** Validates not last super admin. */
    public void checkNotLastSuperAdmin(long superAdminCount, String violationMessage) {
        if (superAdminCount <= 1) {
            throw new BadRequestException(violationMessage);
        }
    }
}
