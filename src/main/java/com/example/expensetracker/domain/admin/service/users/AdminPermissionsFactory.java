package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminPermissionsDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;

/**
 * Pure RBAC capability-matrix factory translating an authenticated {@link User}
 * into the 16-flag {@link AdminPermissionsDto} consumed by the admin UI and API.
 */
final class AdminPermissionsFactory {

    private AdminPermissionsFactory() {
    }

    static AdminPermissionsDto buildFor(User actor) {
        if (actor == null) {
            return new AdminPermissionsDto(
                    0L, "anonymous", "ROLE_USER",
                    false, false, false, false, false, false, false, false,
                    false, false, false, false, false, false, false, false
            );
        }

        Role r = actor.getRole() != null ? actor.getRole() : Role.ROLE_USER;
        boolean isSuper = r == Role.ROLE_SUPER_ADMIN;
        boolean isAdminOrSuper = r == Role.ROLE_ADMIN || isSuper;
        boolean isSupport = r == Role.ROLE_SUPPORT;

        return new AdminPermissionsDto(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                r.name(),
                isAdminOrSuper,               // canManageUsers (inspect, lock/unlock, revoke lower-tier sessions)
                isSuper,                      // canModifyRoles
                isAdminOrSuper || isSupport,  // canUnlockSecurityPin
                isSuper,                      // canBroadcastNotifications (SUPER_ADMIN only)
                isAdminOrSuper,               // canModerateMl (review feedback & test predictions)
                isSuper,                      // canTriggerFailover (HF backup & failover)
                isAdminOrSuper,               // canClearCache
                isSuper,                      // canExportAudit (CSV export reserved for SUPER_ADMIN)
                isSuper,                      // canProvisionUsers
                isSuper,                      // canEditUsers
                isSuper,                      // canDeleteUsers
                isSuper,                      // canExportDatabase
                isSuper,                      // canTriggerMlRetrain
                isSuper,                      // canViewPlatformData (cross-tenant expenses/incomes)
                isAdminOrSuper,               // canViewSystemLogs
                isAdminOrSuper                // canViewAuditLogs
        );
    }
}
