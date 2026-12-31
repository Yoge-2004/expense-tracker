package com.example.expensetracker.domain.admin.service.users;

import com.example.expensetracker.domain.admin.dto.user.AdminPermissionsDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserCreateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDetailDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserDto;
import com.example.expensetracker.domain.admin.dto.user.AdminUserRoleUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserStatusUpdateRequest;
import com.example.expensetracker.domain.admin.dto.user.AdminUserUpdateRequest;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.admin.service.audit.AdminMetricsService;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.notification.repository.DeviceTokenRepository;
import com.example.expensetracker.domain.user.model.Role;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.domain.user.service.profile.account.UserAccountManagementService;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Implementation of {@link AdminUserService} with strict RBAC boundary checks,
 * non-escalation invariants, full CRUD capability, and immutable audit logging.
 *
 * <p>Provisioning mutations are delegated to {@link AdminUserProvisioningHelper}
 * and governance actions to {@link AdminUserGovernanceHelper}.</p>
 */
@Service
public class AdminUserServiceImpl implements AdminUserService {

    private final UserRepository userRepository;
    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final DeviceTokenRepository deviceTokenRepository;
    private final AdminAuthorizationPolicy authorizationPolicy;
    private final AdminUserProvisioningHelper provisioningHelper;
    private final AdminUserGovernanceHelper governanceHelper;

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
        UserAccountManagementService validUserService = Objects.requireNonNull(userService, "userService must not be null");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository must not be null");
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository must not be null");
        this.deviceTokenRepository = Objects.requireNonNull(deviceTokenRepository, "deviceTokenRepository must not be null");
        AdminAuditService validAudit = Objects.requireNonNull(auditService, "auditService must not be null");
        AdminMetricsService validMetrics = Objects.requireNonNull(metricsService, "metricsService must not be null");
        PasswordEncoder validEncoder = Objects.requireNonNull(passwordEncoder, "passwordEncoder must not be null");
        AdminAuthorizationPolicy validPolicy = Objects.requireNonNull(authorizationPolicy, "authorizationPolicy must not be null");
        this.authorizationPolicy = validPolicy;
        Clock resolvedClock = clock != null ? clock : Clock.systemUTC();

        this.governanceHelper = new AdminUserGovernanceHelper(
                this.userRepository, this.expenseRepository, validAudit, validMetrics, validPolicy, resolvedClock);
        this.provisioningHelper = new AdminUserProvisioningHelper(
                this.userRepository, validUserService, this.expenseRepository, this.deviceTokenRepository,
                validAudit, validMetrics, validEncoder, validPolicy, this.governanceHelper, resolvedClock);
    }

    @Deprecated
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

    @Deprecated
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
    public AdminUserDetailDto getUserDetails(Long targetUserId, User actor) {
        Objects.requireNonNull(targetUserId, "targetUserId must not be null");
        User u = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + targetUserId));
        // Same hierarchy as every other per-user admin action: an ADMIN must not be able to read
        // a SUPER_ADMIN's or a peer ADMIN's financial totals and PIN-lockout state.
        authorizationPolicy.requireCanManage(actor, u);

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
        return provisioningHelper.createUser(request, actor, ipAddress, userAgent);
    }

    @Override
    @Transactional
    public AdminUserDto updateUser(Long targetUserId, AdminUserUpdateRequest request, User actor, String ipAddress, String userAgent) {
        return provisioningHelper.updateUser(targetUserId, request, actor, ipAddress, userAgent);
    }

    @Override
    @Transactional
    public void deleteUser(Long targetUserId, String stepUpPin, User actor, String ipAddress, String userAgent) {
        provisioningHelper.deleteUser(targetUserId, stepUpPin, actor, ipAddress, userAgent);
    }

    @Override
    @Transactional
    public AdminUserDto updateUserStatus(Long targetUserId, AdminUserStatusUpdateRequest request,
                                         User actor, String ipAddress, String userAgent) {
        return governanceHelper.updateUserStatus(targetUserId, request, actor, ipAddress, userAgent);
    }

    @Override
    @Transactional
    public AdminUserDto updateUserRole(Long targetUserId, AdminUserRoleUpdateRequest request,
                                       User actor, String ipAddress, String userAgent) {
        return governanceHelper.updateUserRole(targetUserId, request, actor, ipAddress, userAgent);
    }

    @Override
    @Transactional
    public void resetPinLockout(Long targetUserId, User actor, String ipAddress, String userAgent) {
        governanceHelper.resetPinLockout(targetUserId, actor, ipAddress, userAgent);
    }

    @Override
    @Transactional
    public void revokeUserSessions(Long targetUserId, User actor, String ipAddress, String userAgent) {
        governanceHelper.revokeUserSessions(targetUserId, actor, ipAddress, userAgent);
    }

    @Override
    public AdminPermissionsDto getPermissions(User actor) {
        return AdminPermissionsFactory.buildFor(actor);
    }
}
