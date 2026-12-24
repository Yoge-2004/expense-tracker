package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.verify;

/**
 * Hierarchy, null-safety, privilege-escalation, and last-super-admin tests for {@link AdminAuthorizationPolicy}.
 */
@ExtendWith(MockitoExtension.class)
class AdminAuthorizationPolicyTest {

    @Mock StepUpPinVerifier stepUpPinVerifier;
    private AdminAuthorizationPolicy policy;

    @BeforeEach
    void setUp() {
        policy = new AdminAuthorizationPolicy(stepUpPinVerifier);
    }

    @Test
    void rankIsMonotonicallyOrderedAndHandlesNull() {
        assertEquals(0, AdminAuthorizationPolicy.rank(null));
        assertTrue(AdminAuthorizationPolicy.rank(Role.ROLE_USER) < AdminAuthorizationPolicy.rank(Role.ROLE_SUPPORT));
        assertTrue(AdminAuthorizationPolicy.rank(Role.ROLE_SUPPORT) < AdminAuthorizationPolicy.rank(Role.ROLE_ADMIN));
        assertTrue(AdminAuthorizationPolicy.rank(Role.ROLE_ADMIN) < AdminAuthorizationPolicy.rank(Role.ROLE_SUPER_ADMIN));
    }

    @Test
    void requireCanManageRejectsNullActorAndNullTarget() {
        User user = user(1L, Role.ROLE_USER);
        assertThrows(ForbiddenException.class, () -> policy.requireCanManage(null, user));
        assertThrows(BadRequestException.class, () -> policy.requireCanManage(user, null));
    }

    @Test
    void requireCanManageEnforcesStrictRoleHierarchyWithoutNullRoleNpe() {
        User superAdmin1 = user(1L, Role.ROLE_SUPER_ADMIN);
        User superAdmin2 = user(2L, Role.ROLE_SUPER_ADMIN);
        User admin1 = user(3L, Role.ROLE_ADMIN);
        User admin2 = user(4L, Role.ROLE_ADMIN);
        User support = user(5L, Role.ROLE_SUPPORT);
        User regular = user(6L, Role.ROLE_USER);
        User nullRoleActor = user(7L, null);
        User nullRoleTarget = user(8L, null);

        // Super admin manages peers and everyone below
        assertDoesNotThrow(() -> policy.requireCanManage(superAdmin1, superAdmin2));
        assertDoesNotThrow(() -> policy.requireCanManage(superAdmin1, admin1));

        // Self-management is permitted at any tier
        assertDoesNotThrow(() -> policy.requireCanManage(regular, regular));

        // Admin manages support and user, but NOT peer admin or super admin
        assertDoesNotThrow(() -> policy.requireCanManage(admin1, support));
        assertDoesNotThrow(() -> policy.requireCanManage(admin1, regular));
        assertThrows(ForbiddenException.class, () -> policy.requireCanManage(admin1, admin2));
        assertThrows(ForbiddenException.class, () -> policy.requireCanManage(admin1, superAdmin1));

        // Support manages user, but NOT peer support or admin
        assertDoesNotThrow(() -> policy.requireCanManage(support, regular));
        assertThrows(ForbiddenException.class, () -> policy.requireCanManage(support, admin1));

        // Regression guard: null roles on both actor and target must throw ForbiddenException, never NPE
        assertThrows(ForbiddenException.class, () -> policy.requireCanManage(nullRoleActor, nullRoleTarget));
    }

    @Test
    void requireSuperAdminForPrivilegedRoleBlocksPrivilegeEscalation() {
        User superAdmin = user(1L, Role.ROLE_SUPER_ADMIN);
        User admin = user(2L, Role.ROLE_ADMIN);

        assertThrows(ForbiddenException.class, () -> policy.requireSuperAdminForPrivilegedRole(null, Role.ROLE_USER));
        assertDoesNotThrow(() -> policy.requireSuperAdminForPrivilegedRole(admin, Role.ROLE_USER));
        assertDoesNotThrow(() -> policy.requireSuperAdminForPrivilegedRole(admin, Role.ROLE_SUPPORT));
        assertThrows(ForbiddenException.class, () -> policy.requireSuperAdminForPrivilegedRole(admin, Role.ROLE_ADMIN));
        assertThrows(ForbiddenException.class, () -> policy.requireSuperAdminForPrivilegedRole(admin, Role.ROLE_SUPER_ADMIN));

        assertDoesNotThrow(() -> policy.requireSuperAdminForPrivilegedRole(superAdmin, Role.ROLE_ADMIN));
        assertDoesNotThrow(() -> policy.requireSuperAdminForPrivilegedRole(superAdmin, Role.ROLE_SUPER_ADMIN));
    }

    @Test
    void checkNotLastSuperAdminGuardsZeroAndOne() {
        BadRequestException ex0 = assertThrows(BadRequestException.class,
                () -> policy.checkNotLastSuperAdmin(0L, "Last super admin"));
        assertEquals("Last super admin", ex0.getMessage());

        assertThrows(BadRequestException.class,
                () -> policy.checkNotLastSuperAdmin(1L, "Last super admin"));

        assertDoesNotThrow(() -> policy.checkNotLastSuperAdmin(2L, "Last super admin"));
    }

    @Test
    void verifyStepUpPinDelegatesDirectly() {
        User actor = user(1L, Role.ROLE_SUPER_ADMIN);
        policy.verifyStepUpPin(actor, "654321");
        verify(stepUpPinVerifier).verify(actor, "654321");
    }

    private static User user(Long id, Role role) {
        return User.builder().id(id).username("u" + id).email("u" + id + "@test.com").role(role).build();
    }
}
