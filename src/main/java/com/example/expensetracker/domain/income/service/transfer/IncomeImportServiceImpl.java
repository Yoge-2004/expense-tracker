package com.example.expensetracker.domain.income.service.transfer;


import com.example.expensetracker.domain.income.service.IncomeService;
import com.example.expensetracker.common.importing.TabularImportSupport;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Dedicated implementation of {@link IncomeImportService} handling CSV, JSON, and Excel ingestion
 * (delegates row parsing and validation to {@link IncomeImportRowParser}).
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service("incomeImportService")
@Transactional(readOnly = true)
public class IncomeImportServiceImpl implements IncomeImportService {

    static final long MAX_IMPORT_FILE_BYTES = 10L * 1024 * 1024;
    static final int MAX_IMPORT_RECORDS = 10_000;
    private static final TypeReference<List<IncomeDto>> INCOME_DTO_LIST_TYPE = new TypeReference<>() {};

    private final IncomeService incomeService;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Autowired
    public IncomeImportServiceImpl(
            IncomeService incomeService,
            @Autowired(required = false) ObjectMapper objectMapper,
            ObjectProvider<Clock> clockProvider) {
        this(
                incomeService,
                objectMapper,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public IncomeImportServiceImpl(IncomeService incomeService, ObjectMapper objectMapper) {
        this(incomeService, objectMapper, Clock.systemUTC());
    }

    IncomeImportServiceImpl(IncomeService incomeService, ObjectMapper objectMapper, Clock clock) {
        this.incomeService = Objects.requireNonNull(incomeService, "IncomeService must not be null");
        this.objectMapper = (objectMapper != null)
                ? objectMapper
                : JsonMapper.builder().build();
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    public IncomeImportServiceImpl(IncomeService incomeService) {
        this(incomeService, null, Clock.systemUTC());
    }

    @Override
    @Transactional
    public Map<String, Object> importIncomesFromCsv(MultipartFile file, User user) {
        validateBoundedUpload(file, user);

        List<String> rowErrors = new ArrayList<>();
        List<IncomeRequest> requestsToSave = new ArrayList<>();
        int[] cols = new int[4];

        try {
            TabularImportSupport.readCsvRows(file,
                    col -> IncomeImportRowParser.resolveCsvColumns(col, cols),
                    (rowNum, parts) -> {
                        ensureRecordLimit(requestsToSave.size());
                        IncomeRequest req = IncomeImportRowParser.parseCsvRow(rowNum, parts, cols, rowErrors);
                        if (req != null) {
                            requestsToSave.add(req);
                        }
                    },
                    rowErrors);
        } catch (Exception e) {
            if (e instanceof IllegalArgumentException iae) {
                throw iae;
            }
            log.error("Failed to read income CSV file for user {}: {}", user.getId(), LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to read CSV file: " + LoggingUtils.sanitize(e.getMessage()), e);
        }

        if (!requestsToSave.isEmpty()) {
            incomeService.createIncomes(requestsToSave, user);
        }
        return TabularImportSupport.finalizeTabularResult(
                requestsToSave.size(), rowErrors,
                "CSV file contains no income data rows to import",
                "Failed to import incomes:",
                "income record", "income records");
    }

    @Override
    @Transactional
    public Map<String, Object> importIncomesFromJson(MultipartFile file, User user) {
        validateBoundedUpload(file, user);

        try {
            List<IncomeDto> dtos = objectMapper.readValue(file.getInputStream(), INCOME_DTO_LIST_TYPE);
            if (dtos == null || dtos.isEmpty()) {
                throw new IllegalArgumentException("JSON file contains no incomes to import");
            }
            if (dtos.size() > MAX_IMPORT_RECORDS) {
                throw new IllegalArgumentException("JSON file exceeds maximum limit of " + MAX_IMPORT_RECORDS + " records");
            }
            List<IncomeRequest> requestsToSave = new ArrayList<>(dtos.size());
            for (IncomeDto dto : dtos) {
                requestsToSave.add(IncomeImportRowParser.parseJsonDto(dto, clock));
            }

            incomeService.createIncomes(requestsToSave, user);
            return TabularImportSupport.jsonResult(requestsToSave.size(), "income records");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (JacksonException e) {
            log.warn("Malformed JSON file during income import for user {}: {}",
                    user.getId(), LoggingUtils.sanitize(e.getMessage()));
            throw new IllegalArgumentException("Malformed JSON file: " + LoggingUtils.sanitize(e.getOriginalMessage()), e);
        } catch (Exception e) {
            log.error("Failed to import incomes from JSON for user {}: {}",
                    user.getId(), LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Error importing incomes from JSON: " + LoggingUtils.sanitize(e.getMessage()), e);
        }
    }

    @Override
    @Transactional
    public Map<String, Object> importIncomesFromExcel(MultipartFile file, User user) {
        validateBoundedUpload(file, user);

        List<String> errors = new ArrayList<>();
        List<IncomeRequest> requestsToSave = new ArrayList<>();
        Integer[] cols = new Integer[5];

        try {
            TabularImportSupport.readExcelRows(file, "Incomes",
                    colMap -> IncomeImportRowParser.resolveExcelColumns(colMap, cols),
                    (rowNum, row) -> {
                        ensureRecordLimit(requestsToSave.size());
                        requestsToSave.add(IncomeImportRowParser.parseExcelRow(row, cols));
                    },
                    errors);
        } catch (Exception e) {
            if (e instanceof IllegalArgumentException iae) {
                throw iae;
            }
            log.error("Failed to parse Excel file for incomes: {}", LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to read Excel workbook: " + LoggingUtils.sanitize(e.getMessage()), e);
        }

        if (!requestsToSave.isEmpty()) {
            incomeService.createIncomes(requestsToSave, user);
        }
        return TabularImportSupport.finalizeTabularResult(
                requestsToSave.size(), errors,
                "Excel sheet contains no income data rows to import",
                "Failed to import incomes:",
                "income record", "income records");
    }

    private static void ensureRecordLimit(int count) {
        if (count >= MAX_IMPORT_RECORDS) {
            throw new IllegalArgumentException("Import exceeds maximum limit of " + MAX_IMPORT_RECORDS + " records");
        }
    }

    private static void validateBoundedUpload(MultipartFile file, User user) {
        TabularImportSupport.validateUpload(file, user);
        if (file.getSize() > MAX_IMPORT_FILE_BYTES) {
            throw new IllegalArgumentException("Import file exceeds 10 MB limit");
        }
    }
}
