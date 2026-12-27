package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminUserCreateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserUpdateRequest;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.notification.repository.DeviceTokenRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.service.profile.account.UserAccountManagementService;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Objects;

/**
 * Handles administrative user provisioning, profile/credential updates, and permanent account
 * deletion for {@link AdminUserServiceImpl}, preserving RBAC boundaries and audit logging.
 */
@Slf4j
final class AdminUserProvisioningHelper {

    private final UserRepository userRepository;
    private final UserAccountManagementService userService;
    private final ExpenseRepository expenseRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final AdminAuditService auditService;
    private final AdminMetricsService metricsService;
    private final PasswordEncoder passwordEncoder;
    private final AdminAuthorizationPolicy authorizationPolicy;
    private final AdminUserGovernanceHelper governanceHelper;
    private final Clock clock;

    AdminUserProvisioningHelper(UserRepository userRepository,
                                UserAccountManagementService userService,
                                ExpenseRepository expenseRepository,
                                DeviceTokenRepository deviceTokenRepository,
                                AdminAuditService auditService,
                                AdminMetricsService metricsService,
                                PasswordEncoder passwordEncoder,
                                AdminAuthorizationPolicy authorizationPolicy,
                                AdminUserGovernanceHelper governanceHelper,
                                Clock clock) {
        this.userRepository = userRepository;
        this.userService = userService;
        this.expenseRepository = expenseRepository;
        this.deviceTokenRepository = deviceTokenRepository;
        this.auditService = auditService;
        this.metricsService = metricsService;
        this.passwordEncoder = passwordEncoder;
        this.authorizationPolicy = authorizationPolicy;
        this.governanceHelper = governanceHelper;
        this.clock = clock;
    }

    AdminUserDto createUser(AdminUserCreateRequest request, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(request, "request must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        authorizationPolicy.verifyStepUpPin(actor, request.stepUpPin());

        Role newRole = request.role() != null ? request.role() : Role.ROLE_USER;
        authorizationPolicy.requireSuperAdminForPrivilegedRole(actor, newRole);

        String name = AdminUserInputValidator.requireNonBlank(request.name(), "Name");
        String username = AdminUserInputValidator.requireNonBlank(request.username(), "Username");
        String email = AdminUserInputValidator.requireValidEmail(request.email());

        AdminUserInputValidator.validatePassword(request.password(), "Password");
        AdminUserInputValidator.validateOptionalPin(request.initialPin());

        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new BadRequestException("User with this email already exists");
        }
        if (userRepository.existsByUsernameIgnoreCase(username)) {
            throw new BadRequestException("User with this username already exists");
        }

        User user = User.builder()
                .name(name)
                .username(username)
                .email(email)
                .password(passwordEncoder.encode(request.password()))
                .role(newRole)
                .enabled(true)
                .accountLocked(false)
                .failedPinAttempts(0)
                .createdAt(LocalDateTime.now(clock))
                .build();

        if (request.initialPin() != null && !request.initialPin().isBlank()) {
            user.setSecurityPinHash(passwordEncoder.encode(request.initialPin()));
        }

        User saved = userRepository.save(user);
        recordAuditAndRefresh(actor, "CREATE_USER", saved.getId(),
                String.format(Locale.ROOT, "Provisioned user '%s' (%s) with role %s",
                        LoggingUtils.sanitize(saved.getUsername()), LoggingUtils.sanitize(saved.getEmail()), saved.getRole()),
                ipAddress, userAgent);

        log.info("Admin actor={} successfully created new user id={}, email={}, role={}",
                LoggingUtils.maskEmail(actor.getEmail()), saved.getId(), LoggingUtils.maskEmail(saved.getEmail()), saved.getRole());

        return AdminUserInputValidator.toAdminUserDto(saved, 0L);
    }

    AdminUserDto updateUser(Long targetUserId, AdminUserUpdateRequest request, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(request, "request must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        authorizationPolicy.verifyStepUpPin(actor, request.stepUpPin());

        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        authorizationPolicy.requireCanManage(actor, target);
        if (request.role() != null && request.role() != target.getRole() && !actor.isSuperAdmin()) {
            throw new ForbiddenException("Only a Super Administrator can change a user's role");
        }

        boolean locking = Boolean.TRUE.equals(request.accountLocked());
        if (Objects.equals(actor.getId(), targetUserId) && locking) {
            throw new BadRequestException("You cannot lock your own administrative account");
        }

        String name = AdminUserInputValidator.requireNonBlank(request.name(), "Name");
        String username = AdminUserInputValidator.requireNonBlank(request.username(), "Username");
        String email = AdminUserInputValidator.requireValidEmail(request.email());
        boolean emailChanged = !email.equalsIgnoreCase(target.getEmail());

        if (emailChanged && userRepository.existsByEmailIgnoreCase(email)) {
            throw new BadRequestException("User with this email already exists");
        }
        if (!username.equalsIgnoreCase(target.getUsername()) && userRepository.existsByUsernameIgnoreCase(username)) {
            throw new BadRequestException("User with this username already exists");
        }

        boolean roleChanged = request.role() != null && request.role() != target.getRole();
        boolean isDemotingSuperAdmin = target.getRole() == Role.ROLE_SUPER_ADMIN
                && request.role() != null && request.role() != Role.ROLE_SUPER_ADMIN;
        if (isDemotingSuperAdmin || locking) {
            governanceHelper.requireNotLastActiveSuperAdmin(target, "Cannot demote or lock the last remaining Super Admin account");
        }

        boolean passwordChanged = request.newPassword() != null && !request.newPassword().isBlank();
        if (passwordChanged) {
            AdminUserInputValidator.validatePassword(request.newPassword(), "New password");
        }
        AdminUserInputValidator.validateOptionalPin(request.newPin());

        target.setName(name);
        target.setUsername(username);
        target.setEmail(email);
        if (request.role() != null) {
            target.setRole(request.role());
        }
        if (request.accountLocked() != null) {
            target.setAccountLocked(request.accountLocked());
        }
        if (passwordChanged) {
            target.setPassword(passwordEncoder.encode(request.newPassword()));
        }
        if (passwordChanged || emailChanged || roleChanged || locking) {
            target.setTokensValidAfter(Instant.now(clock));
        }
        if (request.newPin() != null && !request.newPin().isBlank()) {
            target.setSecurityPinHash(passwordEncoder.encode(request.newPin()));
            target.setFailedPinAttempts(0);
            target.setPinLockedUntil(null);
        }

        User saved = userRepository.save(target);
        recordAuditAndRefresh(actor, "UPDATE_USER", saved.getId(),
                String.format(Locale.ROOT, "Updated profile, role=%s, locked=%s for user '%s'",
                        saved.getRole(), saved.isAccountLocked(), LoggingUtils.sanitize(saved.getEmail())),
                ipAddress, userAgent);

        log.info("Admin actor={} updated user id={}, email={}",
                LoggingUtils.maskEmail(actor.getEmail()), saved.getId(), LoggingUtils.maskEmail(saved.getEmail()));

        return AdminUserInputValidator.toAdminUserDto(saved, expenseRepository.countByUser(saved));
    }

    void deleteUser(Long targetUserId, String stepUpPin, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        authorizationPolicy.verifyStepUpPin(actor, stepUpPin);

        if (Objects.equals(actor.getId(), targetUserId)) {
            throw new BadRequestException("You cannot delete your own active administrator account");
        }

        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        authorizationPolicy.requireCanManage(actor, target);
        governanceHelper.requireNotLastActiveSuperAdmin(target, "Cannot delete the last remaining Super Admin account");

        String targetEmail = target.getEmail();
        Role targetRole = target.getRole();

        deviceTokenRepository.deleteByUser(target);
        userService.deleteUser(targetUserId);

        recordAuditAndRefresh(actor, "DELETE_USER", targetUserId,
                String.format(Locale.ROOT, "Permanently deleted user account '%s' (former role: %s)",
                        LoggingUtils.sanitize(targetEmail), targetRole),
                ipAddress, userAgent);

        log.warn("Admin actor={} permanently deleted user id={}, email={}",
                LoggingUtils.maskEmail(actor.getEmail()), targetUserId, LoggingUtils.maskEmail(targetEmail));
    }

    private void recordAuditAndRefresh(User actor, String action, Long targetId, String summary,
                                       String ipAddress, String userAgent) {
        auditService.recordAction(
                actor.getId(), AdminUserInputValidator.actorLabel(actor),
                action, "USER", String.valueOf(targetId), summary, ipAddress, userAgent);
        metricsService.refreshMetrics();
    }
}
