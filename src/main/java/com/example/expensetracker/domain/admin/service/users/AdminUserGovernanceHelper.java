package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;

import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.Objects;

/**
 * Handles administrative governance actions (account status, RBAC role updates, PIN lockout
 * resets, and session revocations) for {@link AdminUserServiceImpl}.
 */
@Slf4j
final class AdminUserGovernanceHelper {

    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    private final AdminAuditService auditService;
    private final AdminMetricsService metricsService;
    private final AdminAuthorizationPolicy authorizationPolicy;
    private final Clock clock;

    AdminUserGovernanceHelper(UserRepository userRepository,
                              ExpenseRepository expenseRepository,
                              AdminAuditService auditService,
                              AdminMetricsService metricsService,
                              AdminAuthorizationPolicy authorizationPolicy,
                              Clock clock) {
        this.userRepository = userRepository;
        this.expenseRepository = expenseRepository;
        this.auditService = auditService;
        this.metricsService = metricsService;
        this.authorizationPolicy = authorizationPolicy;
        this.clock = clock;
    }

    AdminUserDto updateUserStatus(Long targetUserId, AdminUserStatusUpdateRequest request,
                                  User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(request, "request must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        authorizationPolicy.requireCanManage(actor, target);

        boolean locking = Boolean.TRUE.equals(request.accountLocked());
        boolean disabling = Boolean.FALSE.equals(request.enabled());

        if (Objects.equals(actor.getId(), targetUserId) && (locking || disabling)) {
            throw new BadRequestException("You cannot lock or disable your own administrative account");
        }
        if (locking || disabling) {
            requireNotLastActiveSuperAdmin(target, "Cannot lock or disable the last remaining Super Administrator account");
        }

        if (request.accountLocked() != null) {
            target.setAccountLocked(request.accountLocked());
        }
        if (request.enabled() != null) {
            target.setEnabled(request.enabled());
        }
        if (locking || disabling) {
            target.setTokensValidAfter(Instant.now(clock));
        }

        User saved = userRepository.save(target);

        String statusChangeSummary = String.format(
                Locale.ROOT,
                "Status update (locked=%s, enabled=%s) by admin. Reason: %s",
                saved.isAccountLocked(),
                saved.isEnabled(),
                AdminUserInputValidator.sanitizeAuditReason(request.reason())
        );
        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "UPDATE_USER_STATUS",
                "USER",
                String.valueOf(targetUserId),
                statusChangeSummary,
                ipAddress,
                userAgent
        );
        metricsService.refreshMetrics();

        log.info("User id={} status updated: accountLocked={}, enabled={} by admin={}",
                targetUserId, saved.isAccountLocked(), saved.isEnabled(), LoggingUtils.maskEmail(actor.getEmail()));

        return AdminUserInputValidator.toAdminUserDto(saved, expenseRepository.countByUser(saved));
    }

    AdminUserDto updateUserRole(Long targetUserId, AdminUserRoleUpdateRequest request,
                                User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(request, "request must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        if (!actor.isSuperAdmin()) {
            throw new ForbiddenException("Only a Super Administrator is authorized to modify user roles");
        }
        if (request.role() == null) {
            throw new BadRequestException("Target role is required");
        }

        authorizationPolicy.verifyStepUpPin(actor, request.stepUpPin());

        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        if (request.role() != Role.ROLE_SUPER_ADMIN) {
            requireNotLastActiveSuperAdmin(target, "Cannot demote the last remaining Super Administrator account");
        }

        Role oldRole = target.getRole();
        target.setRole(request.role());
        if (request.role() != oldRole) {
            target.setTokensValidAfter(Instant.now(clock));
        }
        User saved = userRepository.save(target);

        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "UPDATE_USER_ROLE",
                "USER",
                String.valueOf(targetUserId),
                String.format(Locale.ROOT, "Role changed from %s to %s. Reason: %s",
                        oldRole, request.role(), AdminUserInputValidator.sanitizeAuditReason(request.reason())),
                ipAddress,
                userAgent
        );
        metricsService.refreshMetrics();

        log.info("User id={} role changed from {} to {} by admin={}",
                targetUserId, oldRole, request.role(), LoggingUtils.maskEmail(actor.getEmail()));

        return AdminUserInputValidator.toAdminUserDto(saved, expenseRepository.countByUser(saved));
    }

    void resetPinLockout(Long targetUserId, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        if (Objects.equals(actor.getId(), targetUserId)) {
            throw new BadRequestException("You cannot reset your own PIN lockout; ask another administrator");
        }
        if (!actor.isSuperAdmin()
                && AdminAuthorizationPolicy.rank(actor.getRole()) <= AdminAuthorizationPolicy.rank(target.getRole())) {
            throw new ForbiddenException("You can only reset the PIN lockout of accounts below your own role");
        }

        target.setFailedPinAttempts(0);
        target.setPinLockedUntil(null);
        userRepository.save(target);

        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "RESET_PIN_LOCKOUT",
                "USER",
                String.valueOf(targetUserId),
                "Reset failed PIN counter and unlocked PIN lockout for user: " + LoggingUtils.sanitize(target.getEmail()),
                ipAddress,
                userAgent
        );
        log.info("Security PIN lockout reset for userId={} by admin={}",
                targetUserId, LoggingUtils.maskEmail(actor.getEmail()));
    }

    void revokeUserSessions(Long targetUserId, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        authorizationPolicy.requireCanManage(actor, target);

        target.setTokensValidAfter(Instant.now(clock));
        userRepository.save(target);

        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "REVOKE_SESSIONS",
                "USER",
                String.valueOf(targetUserId),
                "Administrative token invalidation triggered for user: " + LoggingUtils.sanitize(target.getEmail()),
                ipAddress,
                userAgent
        );
        log.info("Sessions administratively revoked for user id={} by admin={}",
                targetUserId, LoggingUtils.maskEmail(actor.getEmail()));
    }

    void requireNotLastActiveSuperAdmin(User target, String violationMessage) {
        if (target.getRole() == Role.ROLE_SUPER_ADMIN && target.isEnabled() && !target.isAccountLocked()) {
            long activeSuperAdmins = userRepository.countByRoleAndEnabledTrueAndAccountLockedFalse(Role.ROLE_SUPER_ADMIN);
            authorizationPolicy.checkNotLastSuperAdmin(activeSuperAdmins, violationMessage);
        }
    }
}
