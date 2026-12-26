package com.example.expensetracker.domain.admin.dto.user;

import io.swagger.v3.oas.annotations.media.Schema;


/**
 * Granular privileges matrix returned to the administrative console to
 * dynamically unlock/lock frontend capabilities according to the operator's exact RBAC tier.
 *
 * @author Yogeshwaran
 */
@Schema(description = "RBAC privilege matrix and operator capabilities")
public record AdminPermissionsDto(
        Long userId,
        String username,
        String role,
        boolean canManageUsers,
        boolean canModifyRoles,
        boolean canUnlockSecurityPin,
        boolean canBroadcastNotifications,
        boolean canModerateMl,
        boolean canTriggerFailover,
        boolean canClearCache,
        boolean canExportAudit,
        boolean canProvisionUsers,
        boolean canEditUsers,
        boolean canDeleteUsers,
        boolean canExportDatabase,
        boolean canTriggerMlRetrain,
        boolean canViewPlatformData,
        boolean canViewSystemLogs,
        boolean canViewAuditLogs
) {
    /**
     * Legacy 11-argument constructor preserved for test compatibility; derives extra flags from {@code role}.
     */
    public AdminPermissionsDto(
            Long userId,
            String username,
            String role,
            boolean canManageUsers,
            boolean canModifyRoles,
            boolean canUnlockSecurityPin,
            boolean canBroadcastNotifications,
            boolean canModerateMl,
            boolean canTriggerFailover,
            boolean canClearCache,
            boolean canExportAudit
    ) {
        this(
                userId,
                username,
                role,
                canManageUsers,
                canModifyRoles,
                canUnlockSecurityPin,
                canBroadcastNotifications,
                canModerateMl,
                canTriggerFailover,
                canClearCache,
                canExportAudit,
                "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_ADMIN".equals(role) || "ROLE_SUPER_ADMIN".equals(role),
                "ROLE_ADMIN".equals(role) || "ROLE_SUPER_ADMIN".equals(role)
        );
    }
}
