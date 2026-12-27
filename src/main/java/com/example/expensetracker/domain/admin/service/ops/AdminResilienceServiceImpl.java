package com.example.expensetracker.domain.admin.service.ops;

import com.example.expensetracker.domain.admin.dto.ops.AdminDatabaseTopologyDto;
import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.FallbackRecoveryCoordinator;
import com.example.expensetracker.infrastructure.resilience.sync.hf.HfDatabaseProperties;
import com.example.expensetracker.infrastructure.resilience.sync.failover.HuggingFaceDatabaseFailoverService;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import javax.sql.DataSource;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Implementation of {@link AdminResilienceService} providing deep multi-cloud
 * database topology inspection (Server, Neon PostgreSQL, Hugging Face Space).
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminResilienceServiceImpl implements AdminResilienceService {

    private final HuggingFaceDatabaseFailoverService failoverService;
    private final AdminAuditService auditService;
    private final StepUpPinVerifier stepUpPinVerifier;
    private final DataSource dataSource;
    private final FallbackRecoveryCoordinator fallbackCoordinator;
    private final HfDatabaseProperties hfDatabaseProperties;
    private final Clock clock;

    @Value("${spring.threads.virtual.enabled:false}")
    private boolean virtualThreadsConfigured;

    @Autowired
    public AdminResilienceServiceImpl(
            HuggingFaceDatabaseFailoverService failoverService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            DataSource dataSource,
            @Autowired(required = false) FallbackRecoveryCoordinator fallbackCoordinator,
            @Autowired(required = false) HfDatabaseProperties hfDatabaseProperties,
            ObjectProvider<Clock> clockProvider) {
        this(failoverService, auditService, stepUpPinVerifier, dataSource, fallbackCoordinator, hfDatabaseProperties,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public AdminResilienceServiceImpl(
            HuggingFaceDatabaseFailoverService failoverService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            DataSource dataSource,
            FallbackRecoveryCoordinator fallbackCoordinator,
            HfDatabaseProperties hfDatabaseProperties) {
        this(failoverService, auditService, stepUpPinVerifier, dataSource, fallbackCoordinator, hfDatabaseProperties,
                Clock.systemUTC());
    }

    public AdminResilienceServiceImpl(
            HuggingFaceDatabaseFailoverService failoverService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            DataSource dataSource) {
        this(failoverService, auditService, stepUpPinVerifier, dataSource, null, null, Clock.systemUTC());
    }

    AdminResilienceServiceImpl(
            HuggingFaceDatabaseFailoverService failoverService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            DataSource dataSource,
            FallbackRecoveryCoordinator fallbackCoordinator,
            HfDatabaseProperties hfDatabaseProperties,
            Clock clock) {
        this.failoverService = Objects.requireNonNull(failoverService, "failoverService must not be null");
        this.auditService = Objects.requireNonNull(auditService, "auditService must not be null");
        this.stepUpPinVerifier = Objects.requireNonNull(stepUpPinVerifier, "stepUpPinVerifier must not be null");
        this.dataSource = Objects.requireNonNull(dataSource, "dataSource must not be null");
        this.fallbackCoordinator = fallbackCoordinator;
        this.hfDatabaseProperties = hfDatabaseProperties != null
                ? hfDatabaseProperties
                : new HfDatabaseProperties("", null, null, null, "", null, null, null);
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public Map<String, Object> getResilienceStatus() {
        Map<String, Object> diagnostics = failoverService.getDiagnostics();
        Map<String, Object> status = new HashMap<>(diagnostics != null ? diagnostics : Map.of());
        status.put("systemTime", LocalDateTime.now(clock).toString());
        return status;
    }

    @Override
    public AdminDatabaseTopologyDto getDatabaseTopology() {
        return AdminDatabaseTopologyProber.probe(
                dataSource, fallbackCoordinator, failoverService, hfDatabaseProperties, virtualThreadsConfigured);
    }

    @Override
    public boolean triggerSnapshotBackup(User actor, String stepUpPin, String ipAddress, String userAgent) {
        if (actor == null || !actor.isSuperAdmin()) {
            throw new ForbiddenException("Only a Super Admin is authorized to trigger manual failover snapshots");
        }
        if (stepUpPin == null || stepUpPin.isBlank()) {
            throw new BadRequestException("Security PIN is required to trigger a failover snapshot");
        }
        stepUpPinVerifier.verify(actor, stepUpPin);

        log.info("Admin actor={} triggered on-demand Hugging Face backup snapshot",
                LoggingUtils.maskEmail(actor.getEmail()));
        boolean success = failoverService.forceBackupCurrentDatabase();

        auditService.recordAction(
                actor.getId(),
                actor.getUsername() != null ? actor.getUsername() : actor.getEmail(),
                "TRIGGER_HF_BACKUP",
                "RESILIENCE",
                "HF_SNAPSHOT",
                "Manual snapshot upload status: " + (success ? "SUCCESS" : "FAILED"),
                ipAddress,
                userAgent);

        return success;
    }
}
