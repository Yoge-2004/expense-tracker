package com.example.expensetracker.domain.admin.service.audit;

import com.example.expensetracker.common.io.RestrictedTempFiles;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.mapper.ExpenseMapper;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.mapper.IncomeMapper;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import com.example.expensetracker.domain.user.security.StepUpPinVerifier;
import com.example.expensetracker.infrastructure.exception.BadRequestException;
import com.example.expensetracker.infrastructure.exception.ForbiddenException;
import com.example.expensetracker.infrastructure.exception.ResourceNotFoundException;
import com.example.expensetracker.infrastructure.resilience.snapshot.DatabaseSnapshotService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.time.Clock;
import java.util.Objects;

/**
 * Implementation of {@link AdminDataService} enabling full administrative data transparency,
 * cross-tenant ledger queries, and real-time database snapshot generation.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service
public class AdminDataServiceImpl implements AdminDataService {

    private final ExpenseRepository expenseRepository;
    private final IncomeRepository incomeRepository;
    private final UserRepository userRepository;
    private final CategoryRepository categoryRepository;
    private final DatabaseSnapshotService snapshotService;
    private final AdminAuditService auditService;
    private final StepUpPinVerifier stepUpPinVerifier;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Autowired
    public AdminDataServiceImpl(
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            UserRepository userRepository,
            CategoryRepository categoryRepository,
            DatabaseSnapshotService snapshotService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            ObjectMapper objectMapper,
            ObjectProvider<Clock> clockProvider) {
        this(expenseRepository, incomeRepository, userRepository, categoryRepository,
                snapshotService, auditService, stepUpPinVerifier, objectMapper,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public AdminDataServiceImpl(
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            UserRepository userRepository,
            CategoryRepository categoryRepository,
            DatabaseSnapshotService snapshotService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            ObjectMapper objectMapper) {
        this(expenseRepository, incomeRepository, userRepository, categoryRepository,
                snapshotService, auditService, stepUpPinVerifier, objectMapper, Clock.systemUTC());
    }

    public AdminDataServiceImpl(
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            UserRepository userRepository,
            CategoryRepository categoryRepository,
            DatabaseSnapshotService snapshotService,
            AdminAuditService auditService,
            StepUpPinVerifier stepUpPinVerifier,
            ObjectMapper objectMapper,
            Clock clock) {
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository");
        this.incomeRepository = Objects.requireNonNull(incomeRepository, "incomeRepository");
        this.userRepository = Objects.requireNonNull(userRepository, "userRepository");
        this.categoryRepository = Objects.requireNonNull(categoryRepository, "categoryRepository");
        this.snapshotService = Objects.requireNonNull(snapshotService, "snapshotService");
        this.auditService = Objects.requireNonNull(auditService, "auditService");
        this.stepUpPinVerifier = Objects.requireNonNull(stepUpPinVerifier, "stepUpPinVerifier");
        this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    @Transactional(readOnly = true)
    public Page<ExpenseDto> getAllExpenses(Long userId, Pageable pageable) {
        if (userId != null) {
            User user = userRepository.findById(userId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + userId));
            return expenseRepository.findByUserWithCategory(user, pageable).map(ExpenseMapper::toDto);
        }
        return expenseRepository.findAllWithCategory(pageable).map(ExpenseMapper::toDto);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<IncomeDto> getAllIncomes(Long userId, Pageable pageable) {
        if (userId != null) {
            User user = userRepository.findById(userId)
                    .orElseThrow(() -> new ResourceNotFoundException("User not found with id=" + userId));
            return incomeRepository.findByUserIncomes(user, pageable).map(IncomeMapper::toDto);
        }
        return incomeRepository.findAllIncomes(pageable).map(IncomeMapper::toDto);
    }

    @Override
    public void writePlatformLedger(OutputStream out) throws IOException {
        AdminLedgerStreamWriter.writePlatformLedger(
                out, objectMapper, clock,
                userRepository, expenseRepository, incomeRepository, categoryRepository);
    }

    @Override
    public Path createSqliteSnapshotFile() throws IOException, SQLException {
        Path temp = RestrictedTempFiles.createTempFile("et_snapshot_", ".sqlite");
        try {
            int rows = snapshotService.exportCurrentDatabase(temp);
            log.info("Administrative snapshot generated with {} rows at {}", rows, temp);
            return temp;
        } catch (IOException | SQLException | RuntimeException e) {
            try {
                Files.deleteIfExists(temp);
            } catch (IOException deleteEx) {
                e.addSuppressed(deleteEx);
            }
            throw e;
        }
    }

    @Override
    public void authorizeBulkExport(User actor, String stepUpPin, String action, String ipAddress, String userAgent) {
        if (actor == null || !actor.isSuperAdmin()) {
            throw new ForbiddenException("Only a Super Admin may export platform data");
        }
        if (stepUpPin == null || stepUpPin.isBlank()) {
            throw new BadRequestException("Security PIN is required to export platform data");
        }
        stepUpPinVerifier.verify(actor, stepUpPin);

        auditService.recordAction(
                actor.getId(),
                actor.getUsername() != null ? actor.getUsername() : actor.getEmail(),
                action,
                "PLATFORM_DATA",
                action,
                "Bulk platform export authorised",
                ipAddress,
                userAgent);
    }
}
