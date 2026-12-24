package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.AdminPermissionsDto;
import com.example.expensetracker.domain.admin.dto.AdminUserCreateRequest;
import com.example.expensetracker.domain.admin.dto.AdminUserDetailDto;
import com.example.expensetracker.domain.admin.dto.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.dto.AdminUserUpdateRequest;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.notification.repository.DeviceTokenRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.domain.user.service.profile.UserAccountManagementService;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Implementation of {@link AdminUserService} with strict RBAC boundary checks,
 * non-escalation invariants, full CRUD capability, and immutable audit logging.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminUserServiceImpl implements AdminUserService {

    private final UserRepository userRepository;
    private final UserAccountManagementService userService;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final AdminAuditService auditService;
    private final AdminMetricsService metricsService;
    private final PasswordEncoder passwordEncoder;
    private final AdminAuthorizationPolicy authorizationPolicy;
    private final Clock clock;

    @Autowired
    public AdminUserServiceImpl(UserRepository userRepository,
                                UserAccountManagementService userService,
                                ExpenseRepository expenseRepository,
                                IncomeRepository incomeRepository,
                                DeviceTokenRepository deviceTokenRepository,
                                AdminAuditService auditService,
                                AdminMetricsService metricsService,
                                PasswordEncoder passwordEncoder,
                                AdminAuthorizationPolicy authorizationPolicy,
                                ObjectProvider<Clock> clockProvider) {
        this(userRepository, userService, expenseRepository, incomeRepository, deviceTokenRepository,
                auditService, metricsService, passwordEncoder, authorizationPolicy,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public AdminUserServiceImpl(UserRepository userRepository,
                                UserAccountManagementService userService,
                                ExpenseRepository expenseRepository,
                                IncomeRepository incomeRepository,
                                DeviceTokenRepository deviceTokenRepository,
                                AdminAuditService auditService,
                                AdminMetricsService metricsService,
                                PasswordEncoder passwordEncoder,
                                AdminAuthorizationPolicy authorizationPolicy,
                                Clock clock) {
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository must not be null");
        this.userService = Objects.requireNonNull(userService, "userService must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository must not be null");
        this.deviceTokenRepository = Objects.requireNonNull(deviceTokenRepository, "deviceTokenRepository must not be null");
        this.auditService = Objects.requireNonNull(auditService, "auditService must not be null");
        this.metricsService = Objects.requireNonNull(metricsService, "metricsService must not be null");
        this.passwordEncoder = Objects.requireNonNull(passwordEncoder, "passwordEncoder must not be null");
        this.authorizationPolicy = Objects.requireNonNull(authorizationPolicy, "authorizationPolicy must not be null");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Deprecated(forRemoval = false)
    public AdminUserServiceImpl(UserRepository userRepository,
                                UserAccountManagementService userService,
                                ExpenseRepository expenseRepository,
                                IncomeRepository incomeRepository,
                                DeviceTokenRepository deviceTokenRepository,
                                AdminAuditService auditService,
                                AdminMetricsService metricsService,
                                PasswordEncoder passwordEncoder,
                                StepUpPinVerifier stepUpPinVerifier,
                                AdminAuthorizationPolicy authorizationPolicy) {
        this(userRepository, userService, expenseRepository, incomeRepository, deviceTokenRepository,
                auditService, metricsService, passwordEncoder, authorizationPolicy, Clock.systemUTC());
    }

    @Deprecated(forRemoval = false)
    public AdminUserServiceImpl(UserRepository userRepository,
                                UserAccountManagementService userService,
                                ExpenseRepository expenseRepository,
                                IncomeRepository incomeRepository,
                                DeviceTokenRepository deviceTokenRepository,
                                AdminAuditService auditService,
                                AdminMetricsService metricsService,
                                PasswordEncoder passwordEncoder,
                                StepUpPinVerifier stepUpPinVerifier) {
        this(userRepository, userService, expenseRepository, incomeRepository, deviceTokenRepository,
                auditService, metricsService, passwordEncoder,
                new AdminAuthorizationPolicy(stepUpPinVerifier), Clock.systemUTC());
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AdminUserDto> getUsers(String query, Role role, Pageable pageable) {
        String cleanQuery = (query != null && !query.isBlank()) ? query.trim() : null;
        Page<User> page = userRepository.searchUsers(cleanQuery, role, pageable);
        Map<Long, Long> expenseCounts = expenseCountsFor(page.getContent());

        return page.map(u -> AdminUserInputValidator.toAdminUserDto(u, expenseCounts.getOrDefault(u.getId(), 0L)));
    }

    /** One grouped query for the whole page instead of one count per user. */
    private Map<Long, Long> expenseCountsFor(List<User> users) {
        if (users.isEmpty()) {
            return Map.of();
        }
        Map<Long, Long> counts = new HashMap<>(Math.max(16, users.size() * 2));
        for (Object[] row : expenseRepository.countByUserIds(users.stream().map(User::getId).toList())) {
            counts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }
        return counts;
    }

    @Override
    @Transactional(readOnly = true)
    public AdminUserDetailDto getUserDetails(Long targetUserId) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        User u = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        long expenses = expenseRepository.countByUser(u);
        long incomes = incomeRepository.countByUser(u);

        BigDecimal expenseSum = expenseRepository.sumTotalExpensesAmountByUser(u);
        BigDecimal incomeSum = incomeRepository.sumTotalIncomesAmountByUser(u);

        long tokens = deviceTokenRepository.countByUser(u);

        return new AdminUserDetailDto(
                u.getId(),
                u.getName(),
                u.getUsername(),
                u.getEmail(),
                AdminUserInputValidator.roleName(u.getRole()),
                u.isEnabled(),
                u.isAccountLocked(),
                u.getFailedPinAttempts(),
                u.getPinLockedUntil(),
                u.getCurrency(),
                u.getSecurityPinHash() != null && !u.getSecurityPinHash().isBlank(),
                u.getProfilePictureUrl(),
                u.getCreatedAt(),
                expenses,
                expenseSum != null ? expenseSum : BigDecimal.ZERO,
                incomes,
                incomeSum != null ? incomeSum : BigDecimal.ZERO,
                tokens
        );
    }

    @Override
    @Transactional
    public AdminUserDto createUser(AdminUserCreateRequest request, User actor, String ipAddress, String userAgent) {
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

        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "CREATE_USER",
                "USER",
                String.valueOf(saved.getId()),
                String.format(Locale.ROOT, "Provisioned user '%s' (%s) with role %s",
                        LoggingUtils.sanitize(saved.getUsername()),
                        LoggingUtils.sanitize(saved.getEmail()),
                        saved.getRole()),
                ipAddress,
                userAgent
        );
        metricsService.refreshMetrics();

        log.info("Admin actor={} successfully created new user id={}, email={}, role={}",
                LoggingUtils.maskEmail(actor.getEmail()), saved.getId(), LoggingUtils.maskEmail(saved.getEmail()), saved.getRole());

        return AdminUserInputValidator.toAdminUserDto(saved, 0L);
    }

    @Override
    @Transactional
    public AdminUserDto updateUser(Long targetUserId, AdminUserUpdateRequest request, User actor, String ipAddress, String userAgent) {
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
                && request.role() != null
                && request.role() != Role.ROLE_SUPER_ADMIN;
        if (isDemotingSuperAdmin || locking) {
            requireNotLastActiveSuperAdmin(target, "Cannot demote or lock the last remaining Super Admin account");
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

        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "UPDATE_USER",
                "USER",
                String.valueOf(saved.getId()),
                String.format(Locale.ROOT, "Updated profile, role=%s, locked=%s for user '%s'",
                        saved.getRole(), saved.isAccountLocked(), LoggingUtils.sanitize(saved.getEmail())),
                ipAddress,
                userAgent
        );
        metricsService.refreshMetrics();

        log.info("Admin actor={} updated user id={}, email={}",
                LoggingUtils.maskEmail(actor.getEmail()), saved.getId(), LoggingUtils.maskEmail(saved.getEmail()));

        return AdminUserInputValidator.toAdminUserDto(saved, expenseRepository.countByUser(saved));
    }

    @Override
    @Transactional
    public void deleteUser(Long targetUserId, String stepUpPin, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        authorizationPolicy.verifyStepUpPin(actor, stepUpPin);

        if (Objects.equals(actor.getId(), targetUserId)) {
            throw new BadRequestException("You cannot delete your own active administrator account");
        }

        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        authorizationPolicy.requireCanManage(actor, target);
        requireNotLastActiveSuperAdmin(target, "Cannot delete the last remaining Super Admin account");

        String targetEmail = target.getEmail();
        Role targetRole = target.getRole();

        deviceTokenRepository.deleteByUser(target);
        userService.deleteUser(targetUserId);

        auditService.recordAction(
                actor.getId(),
                AdminUserInputValidator.actorLabel(actor),
                "DELETE_USER",
                "USER",
                String.valueOf(targetUserId),
                String.format(Locale.ROOT, "Permanently deleted user account '%s' (former role: %s)",
                        LoggingUtils.sanitize(targetEmail), targetRole),
                ipAddress,
                userAgent
        );
        metricsService.refreshMetrics();

        log.warn("Admin actor={} permanently deleted user id={}, email={}",
                LoggingUtils.maskEmail(actor.getEmail()), targetUserId, LoggingUtils.maskEmail(targetEmail));
    }

    @Override
    @Transactional
    public AdminUserDto updateUserStatus(Long targetUserId, AdminUserStatusUpdateRequest request,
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

    @Override
    @Transactional
    public AdminUserDto updateUserRole(Long targetUserId, AdminUserRoleUpdateRequest request,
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

    @Override
    @Transactional
    public void resetPinLockout(Long targetUserId, User actor, String ipAddress, String userAgent) {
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

    @Override
    @Transactional
    public void revokeUserSessions(Long targetUserId, User actor, String ipAddress, String userAgent) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        Objects.requireNonNull(actor, "actor must not be null");
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));

        authorizationPolicy.requireCanManage(actor, target);

        // Every login token issued before now stops working on its next request.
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

    @Override
    public AdminPermissionsDto getPermissions(User actor) {
        return AdminPermissionsFactory.buildFor(actor);
    }

    private void requireNotLastActiveSuperAdmin(User target, String violationMessage) {
        if (target.getRole() == Role.ROLE_SUPER_ADMIN && target.isEnabled() && !target.isAccountLocked()) {
            long activeSuperAdmins = userRepository.countByRoleAndEnabledTrueAndAccountLockedFalse(Role.ROLE_SUPER_ADMIN);
            authorizationPolicy.checkNotLastSuperAdmin(activeSuperAdmins, violationMessage);
        }
    }
}
