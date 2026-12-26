package com.example.expensetracker.domain.admin.service.audit;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Objects;

import com.example.expensetracker.domain.admin.dto.ops.AdminAuditLogDto;
import com.example.expensetracker.domain.admin.model.AdminAuditLog;
import com.example.expensetracker.domain.admin.repository.AdminAuditLogRepository;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;



/**
 * Implementation of {@link AdminAuditService}.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminAuditServiceImpl implements AdminAuditService {

    private final AdminAuditLogRepository auditLogRepository;
    private final Clock clock;

    @Autowired
    public AdminAuditServiceImpl(AdminAuditLogRepository auditLogRepository, ObjectProvider<Clock> clockProvider) {
        this(auditLogRepository, clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public AdminAuditServiceImpl(AdminAuditLogRepository auditLogRepository) {
        this(auditLogRepository, Clock.systemUTC());
    }

    public AdminAuditServiceImpl(AdminAuditLogRepository auditLogRepository, Clock clock) {
        this.auditLogRepository = Objects.requireNonNull(auditLogRepository, "auditLogRepository");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Async
    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordAction(Long actorId, String actorUsername, String action,
                             String targetResource, String targetId, String details,
                             String ipAddress, String userAgent) {
        try {
            String safeActor = truncate(actorUsername != null && !actorUsername.isBlank() ? actorUsername : "system", 100);
            String safeAction = truncate(action != null && !action.isBlank() ? action : "UNKNOWN", 64);
            String safeResource = truncate(targetResource != null && !targetResource.isBlank() ? targetResource : "UNKNOWN", 64);
            String safeTargetId = truncate(targetId, 100);
            String safeIp = truncate(ipAddress != null && !ipAddress.isBlank() ? ipAddress : "0.0.0.0", 64);

            AdminAuditLog logEntry = AdminAuditLog.builder()
                    .actorId(actorId != null ? actorId : 0L)
                    .actorUsername(safeActor)
                    .action(safeAction)
                    .targetResource(safeResource)
                    .targetId(safeTargetId)
                    .details(truncate(details, 2000))
                    .ipAddress(safeIp)
                    .userAgent(truncate(userAgent, 250))
                    .createdAt(LocalDateTime.now(clock))
                    .build();

            auditLogRepository.save(logEntry);
            log.info("Admin audit recorded: actor={}, action={}, target={}:{}",
                    LoggingUtils.sanitize(safeActor), LoggingUtils.sanitize(safeAction),
                    LoggingUtils.sanitize(safeResource), LoggingUtils.sanitize(safeTargetId));
        } catch (Exception e) {
            log.error("Failed to write admin audit log entry: {}", LoggingUtils.sanitize(e.getMessage()), e);
        }
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) {
            return null;
        }
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AdminAuditLogDto> getAuditLogs(String query, Pageable pageable) {
        Page<AdminAuditLog> page = (query != null && !query.isBlank())
                ? auditLogRepository.searchLogs(query.trim(), pageable)
                : auditLogRepository.findAllByOrderByCreatedAtDesc(pageable);

        return page.map(log -> new AdminAuditLogDto(
                log.getId(),
                log.getActorId(),
                log.getActorUsername(),
                log.getAction(),
                log.getTargetResource(),
                log.getTargetId(),
                log.getDetails(),
                log.getIpAddress(),
                log.getUserAgent(),
                log.getCreatedAt()
        ));
    }
}
