package com.example.expensetracker.domain.user.security;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;

class UserSecurityTest {

    private UserRepository userRepository;
    private UserSecurity userSecurity;

    @BeforeEach
    void setUp() {
        userRepository = mock(UserRepository.class);
        userSecurity = new UserSecurity(userRepository);
        SecurityContextHolder.clearContext();
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    private void authenticateUser(Long userId, String email) {
        authenticateUser(userId, email, Role.ROLE_USER);
    }

    private void authenticateUser(Long userId, String email, Role role) {
        User user = new User();
        user.setId(userId);
        user.setEmail(email);
        user.setRole(role);
        CustomUserDetails cud = new CustomUserDetails(user);

        UsernamePasswordAuthenticationToken auth =
                new UsernamePasswordAuthenticationToken(cud, null, cud.getAuthorities());
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    private void givenTarget(Long userId, Role role) {
        User target = new User();
        target.setId(userId);
        target.setRole(role);
        when(userRepository.findById(userId)).thenReturn(Optional.of(target));
    }

    @Test
    @DisplayName("isCurrentUser returns true when authenticated principal owns the given userId")
    void isCurrentUser_matchingId_returnsTrue() {
        authenticateUser(42L, "user@example.com");
        assertTrue(userSecurity.isCurrentUser(42L));
    }

    @Test
    @DisplayName("isCurrentUser returns false when authenticated principal has different userId (IDOR)")
    void isCurrentUser_mismatchedId_returnsFalse() {
        authenticateUser(42L, "user@example.com");
        assertFalse(userSecurity.isCurrentUser(99L));
    }

    @Test
    @DisplayName("isCurrentUser returns false when userId is null")
    void isCurrentUser_nullUserId_returnsFalse() {
        authenticateUser(42L, "user@example.com");
        assertFalse(userSecurity.isCurrentUser(null));
    }

    @Test
    @DisplayName("isCurrentUser returns false when security context has no authentication")
    void isCurrentUser_noAuthentication_returnsFalse() {
        SecurityContextHolder.clearContext();
        assertFalse(userSecurity.isCurrentUser(42L));
    }

    @Test
    @DisplayName("isCurrentUser returns false when caller is anonymous")
    void isCurrentUser_anonymousUser_returnsFalse() {
        AnonymousAuthenticationToken anon = new AnonymousAuthenticationToken(
                "key", "anonymousUser", List.of(new SimpleGrantedAuthority("ROLE_ANONYMOUS"))
        );
        SecurityContextHolder.getContext().setAuthentication(anon);
        assertFalse(userSecurity.isCurrentUser(42L));
    }

    @Test
    @DisplayName("validateUserAccess succeeds silently when authenticated principal owns the resource")
    void validateUserAccess_matchingId_succeeds() {
        authenticateUser(42L, "user@example.com");
        assertDoesNotThrow(() -> userSecurity.validateUserAccess(42L));
    }

    @Test
    @DisplayName("validateUserAccess throws AccessDeniedException when caller targets another user's ID (IDOR)")
    void validateUserAccess_mismatchedId_throwsAccessDeniedException() {
        authenticateUser(42L, "user@example.com");
        AccessDeniedException ex = assertThrows(AccessDeniedException.class, () ->
                userSecurity.validateUserAccess(99L)
        );
        assertEquals("Access denied.", ex.getMessage());
    }

    @Test
    @DisplayName("validateUserAccess succeeds when ROLE_ADMIN targets a regular user")
    void validateUserAccess_adminRole_succeedsForRegularUser() {
        authenticateUser(1L, "admin@example.com", Role.ROLE_ADMIN);
        givenTarget(99L, Role.ROLE_USER);
        assertDoesNotThrow(() -> userSecurity.validateUserAccess(99L));
    }

    @Test
    @DisplayName("validateUserAccess denies ROLE_ADMIN targeting a peer admin")
    void validateUserAccess_adminRole_deniedForPeerAdmin() {
        authenticateUser(1L, "admin@example.com", Role.ROLE_ADMIN);
        givenTarget(99L, Role.ROLE_ADMIN);
        assertThrows(AccessDeniedException.class, () -> userSecurity.validateUserAccess(99L));
    }

    @Test
    @DisplayName("validateUserAccess denies ROLE_ADMIN when the target user does not exist (fail closed)")
    void validateUserAccess_adminRole_deniedForMissingTarget() {
        authenticateUser(1L, "admin@example.com", Role.ROLE_ADMIN);
        when(userRepository.findById(99L)).thenReturn(Optional.empty());
        assertThrows(AccessDeniedException.class, () -> userSecurity.validateUserAccess(99L));
    }

    @Test
    @DisplayName("validateUserAccess denies ROLE_ADMIN when no repository is available (fail closed)")
    void validateUserAccess_adminRole_deniedWithoutRepository() {
        UserSecurity noRepo = new UserSecurity();
        authenticateUser(1L, "admin@example.com", Role.ROLE_ADMIN);
        assertThrows(AccessDeniedException.class, () -> noRepo.validateUserAccess(99L));
    }

    @Test
    @DisplayName("validateUserAccess succeeds when caller is ROLE_SUPER_ADMIN targeting another user")
    void validateUserAccess_superAdminRole_succeedsForOtherUser() {
        authenticateUser(1L, "superadmin@example.com", Role.ROLE_SUPER_ADMIN);
        assertDoesNotThrow(() -> userSecurity.validateUserAccess(99L));
    }

    @Test
    @DisplayName("validateUserAccess throws AccessDeniedException when unauthenticated")
    void validateUserAccess_unauthenticated_throwsAccessDeniedException() {
        SecurityContextHolder.clearContext();
        assertThrows(AccessDeniedException.class, () -> userSecurity.validateUserAccess(42L));
    }
}
