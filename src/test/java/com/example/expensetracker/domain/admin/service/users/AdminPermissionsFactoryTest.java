package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminPermissionsDto;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Exhaustive 16-flag RBAC matrix verification for {@link AdminPermissionsFactory}.
 */
class AdminPermissionsFactoryTest {

    @Test
    void nullActorGetsAnonymousZeroPrivilegeMatrix() {
        AdminPermissionsDto dto = AdminPermissionsFactory.buildFor(null);
        assertEquals(0L, dto.userId());
        assertEquals("anonymous", dto.username());
        assertEquals("ROLE_USER", dto.role());
        assertAllFlags(dto, false, false, false, false, false, false, false, false,
                false, false, false, false, false, false, false, false);
    }

    @Test
    void nullRoleDefaultsToRoleUserWithZeroPrivilegesAndEmailFallback() {
        User user = User.builder().id(99L).username(null).email("fallback@test.com").role(null).build();
        AdminPermissionsDto dto = AdminPermissionsFactory.buildFor(user);
        assertEquals(99L, dto.userId());
        assertEquals("fallback@test.com", dto.username());
        assertEquals("ROLE_USER", dto.role());
        assertAllFlags(dto, false, false, false, false, false, false, false, false,
                false, false, false, false, false, false, false, false);
    }

    @Test
    void regularUserHasZeroAdminCapabilities() {
        User user = User.builder().id(10L).username("regular").email("u@test.com").role(Role.ROLE_USER).build();
        AdminPermissionsDto dto = AdminPermissionsFactory.buildFor(user);
        assertEquals("ROLE_USER", dto.role());
        assertAllFlags(dto, false, false, false, false, false, false, false, false,
                false, false, false, false, false, false, false, false);
    }

    @Test
    void supportRoleGetsOnlyPinUnlockCapability() {
        User support = User.builder().id(20L).username("support1").email("s@test.com").role(Role.ROLE_SUPPORT).build();
        AdminPermissionsDto dto = AdminPermissionsFactory.buildFor(support);
        assertEquals("ROLE_SUPPORT", dto.role());
        assertAllFlags(dto,
                false, // canManageUsers
                false, // canModifyRoles
                true,  // canUnlockSecurityPin
                false, // canBroadcastNotifications
                false, // canModerateMl
                false, // canTriggerFailover
                false, // canClearCache
                false, // canExportAudit
                false, // canProvisionUsers
                false, // canEditUsers
                false, // canDeleteUsers
                false, // canExportDatabase
                false, // canTriggerMlRetrain
                false, // canViewPlatformData
                false, // canViewSystemLogs
                false  // canViewAuditLogs
        );
    }

    @Test
    void standardAdminGetsExactSixOperationalCapabilities() {
        User admin = User.builder().id(30L).username("admin1").email("a@test.com").role(Role.ROLE_ADMIN).build();
        AdminPermissionsDto dto = AdminPermissionsFactory.buildFor(admin);
        assertEquals("ROLE_ADMIN", dto.role());
        assertAllFlags(dto,
                true,  // canManageUsers
                false, // canModifyRoles
                true,  // canUnlockSecurityPin
                false, // canBroadcastNotifications
                true,  // canModerateMl
                false, // canTriggerFailover
                true,  // canClearCache
                false, // canExportAudit
                false, // canProvisionUsers
                false, // canEditUsers
                false, // canDeleteUsers
                false, // canExportDatabase
                false, // canTriggerMlRetrain
                false, // canViewPlatformData
                true,  // canViewSystemLogs
                true   // canViewAuditLogs
        );
    }

    @Test
    void superAdminGetsAllSixteenCapabilities() {
        User superAdmin = User.builder().id(1L).username("root").email("root@test.com").role(Role.ROLE_SUPER_ADMIN).build();
        AdminPermissionsDto dto = AdminPermissionsFactory.buildFor(superAdmin);
        assertEquals("ROLE_SUPER_ADMIN", dto.role());
        assertAllFlags(dto, true, true, true, true, true, true, true, true,
                true, true, true, true, true, true, true, true);
    }

    private static void assertAllFlags(
            AdminPermissionsDto dto,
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
        assertAll(
                () -> assertEquals(canManageUsers, dto.canManageUsers(), "canManageUsers"),
                () -> assertEquals(canModifyRoles, dto.canModifyRoles(), "canModifyRoles"),
                () -> assertEquals(canUnlockSecurityPin, dto.canUnlockSecurityPin(), "canUnlockSecurityPin"),
                () -> assertEquals(canBroadcastNotifications, dto.canBroadcastNotifications(), "canBroadcastNotifications"),
                () -> assertEquals(canModerateMl, dto.canModerateMl(), "canModerateMl"),
                () -> assertEquals(canTriggerFailover, dto.canTriggerFailover(), "canTriggerFailover"),
                () -> assertEquals(canClearCache, dto.canClearCache(), "canClearCache"),
                () -> assertEquals(canExportAudit, dto.canExportAudit(), "canExportAudit"),
                () -> assertEquals(canProvisionUsers, dto.canProvisionUsers(), "canProvisionUsers"),
                () -> assertEquals(canEditUsers, dto.canEditUsers(), "canEditUsers"),
                () -> assertEquals(canDeleteUsers, dto.canDeleteUsers(), "canDeleteUsers"),
                () -> assertEquals(canExportDatabase, dto.canExportDatabase(), "canExportDatabase"),
                () -> assertEquals(canTriggerMlRetrain, dto.canTriggerMlRetrain(), "canTriggerMlRetrain"),
                () -> assertEquals(canViewPlatformData, dto.canViewPlatformData(), "canViewPlatformData"),
                () -> assertEquals(canViewSystemLogs, dto.canViewSystemLogs(), "canViewSystemLogs"),
                () -> assertEquals(canViewAuditLogs, dto.canViewAuditLogs(), "canViewAuditLogs")
        );
    }
}
