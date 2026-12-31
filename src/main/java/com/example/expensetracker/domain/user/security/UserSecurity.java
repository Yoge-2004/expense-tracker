package com.example.expensetracker.domain.user.security;

import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import java.util.Objects;

import org.springframework.beans.factory.annotation.Autowired;

import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;

/**
 * Enforces Object-Level Authorization (IDOR / BOLA prevention).
 * Verifies that the authenticated user owns the resource they are attempting
 * to read, modify, export, or delete, while honoring administrative clearance
 * with hierarchy protection (ROLE_ADMIN cannot tamper with peer ROLE_ADMIN or ROLE_SUPER_ADMIN).
 *
 * <p>The administrative path fails closed: if the target account cannot be resolved
 * (no repository available, or the user does not exist) a non-super-admin is denied.</p>
 *
 * @author Yogeshwaran
 * @version 1.3
 */
@Slf4j
@Component("userSecurity")
public class UserSecurity {

    private final UserRepository userRepository;

    public UserSecurity() {
        this.userRepository = null;
    }

    @Autowired
    public UserSecurity(@Autowired(required = false) UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    /** Checks whether the currently authenticated principal owns {@code userId}. */
    public boolean isCurrentUser(Long userId) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return isCurrentUser(auth, userId);
    }

    /** Checks whether {@code authentication} represents {@code userId}. */
    public boolean isCurrentUser(Authentication authentication, Long userId) {
        if (userId == null || authentication == null || !authentication.isAuthenticated()) {
            return false;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof CustomUserDetails cud) {
            User u = cud.getUser();
            return u != null && Objects.equals(u.getId(), userId);
        }
        return false;
    }

    /** Checks whether the current principal owns {@code userId} or holds administrative clearance. */
    public boolean isCurrentUserOrAdmin(Long userId) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return isCurrentUserOrAdmin(auth, userId);
    }

    /** Checks whether {@code authentication} represents {@code userId} or an administrator authorized for the target. */
    public boolean isCurrentUserOrAdmin(Authentication authentication, Long userId) {
        if (userId == null || authentication == null || !authentication.isAuthenticated()) {
            return false;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof CustomUserDetails cud) {
            User u = cud.getUser();
            if (u == null) return false;
            if (Objects.equals(u.getId(), userId)) return true;
            if (u.isSuperAdmin()) return true;
            if (!u.isAdmin()) return false;
            if (userRepository == null) {
                log.warn("Denying admin access to userId={}: target hierarchy cannot be verified", userId);
                return false;
            }
            int actorRank = u.getRole() != null ? u.getRole().rank() : Role.ROLE_USER.rank();
            return userRepository.findById(userId)
                    .map(target -> {
                        int targetRank = target.getRole() != null ? target.getRole().rank() : Role.ROLE_USER.rank();
                        return actorRank > targetRank;
                    })
                    .orElse(false);
        }
        return false;
    }

    /**
     * Validates that the currently authenticated user matches the target userId,
     * or holds administrative clearance over the target.
     *
     * @param userId target account owner ID
     * @throws AccessDeniedException if the caller neither owns the resource nor is an authorized administrator
     */
    public void validateUserAccess(Long userId) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (!isCurrentUserOrAdmin(auth, userId)) {
            log.warn("Access denied: authenticated principal does not own userId={} and lacks administrative clearance", userId);
            throw new AccessDeniedException("Access denied.");
        }
    }
}
