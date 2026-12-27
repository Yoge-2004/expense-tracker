package com.example.expensetracker.domain.admin.service.ops;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import javax.sql.DataSource;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.example.expensetracker.domain.admin.service.audit.AdminAuditService;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.resilience.sync.failover.HuggingFaceDatabaseFailoverService;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("AdminResilienceServiceImpl Unit Tests")
class AdminResilienceServiceImplTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-06-15T10:30:00Z"), ZoneOffset.UTC);

    @Mock private HuggingFaceDatabaseFailoverService failoverService;
    @Mock private AdminAuditService auditService;
    @Mock private StepUpPinVerifier stepUpPinVerifier;
    @Mock private DataSource dataSource;

    @Test
    @DisplayName("Uses injected Clock and tolerates null diagnostics map in getResilienceStatus")
    void resilienceStatusHandlesNullDiagnosticsAndUsesClock() {
        AdminResilienceServiceImpl service = new AdminResilienceServiceImpl(
                failoverService, auditService, stepUpPinVerifier, dataSource, null, null, FIXED_CLOCK);

        when(failoverService.getDiagnostics()).thenReturn(null);

        Map<String, Object> status = service.getResilienceStatus();

        assertEquals("2026-06-15T10:30", status.get("systemTime"));
    }

    @Test
    @DisplayName("Rejects null actor in triggerSnapshotBackup with ForbiddenException")
    void triggerSnapshotBackupRejectsNullActor() {
        AdminResilienceServiceImpl service = new AdminResilienceServiceImpl(
                failoverService, auditService, stepUpPinVerifier, dataSource, null, null, FIXED_CLOCK);

        assertThrows(ForbiddenException.class,
                () -> service.triggerSnapshotBackup(null, "123456", "127.0.0.1", "JUnit"));
    }
}
