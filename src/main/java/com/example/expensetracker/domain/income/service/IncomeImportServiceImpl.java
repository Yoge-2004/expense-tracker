package com.example.expensetracker.domain.income.service;

import com.example.expensetracker.common.importing.ImportParsingSupport;
import com.example.expensetracker.common.importing.TabularImportSupport;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * Dedicated implementation of {@link IncomeImportService} handling CSV, JSON, and Excel ingestion for incomes.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service("incomeImportService")
@Transactional(readOnly = true)
public class IncomeImportServiceImpl implements IncomeImportService {

    static final long MAX_IMPORT_FILE_BYTES = 10L * 1024 * 1024;
    static final int MAX_IMPORT_RECORDS = 10_000;
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("1000000000000");
    private static final String COL_SOURCE = "source";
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
        int[] cols = new int[4]; // dateIdx, srcIdx, amtIdx, descIdx (-1 when absent)

        try {
            TabularImportSupport.readCsvRows(file, col -> {
                if (!col.containsKey("date") || !col.containsKey(COL_SOURCE) || !col.containsKey("amount")) {
                    throw new IllegalArgumentException(
                            "CSV must contain at least 'date', 'source', and 'amount' headers. Found: " + col.keySet());
                }
                cols[0] = col.get("date");
                cols[1] = col.get(COL_SOURCE);
                cols[2] = col.get("amount");
                cols[3] = col.getOrDefault("description", -1);
            }, (rowNum, parts) -> {
                if (requestsToSave.size() >= MAX_IMPORT_RECORDS) {
                    throw new IllegalArgumentException("Import exceeds maximum limit of " + MAX_IMPORT_RECORDS + " records");
                }
                int maxNeeded = Math.max(cols[0], Math.max(cols[1], cols[2]));
                if (parts.size() <= maxNeeded) {
                    rowErrors.add("Row " + rowNum + ": expected at least " + (maxNeeded + 1)
                            + " columns, found " + parts.size() + ".");
                    return;
                }
                String dateStr = TabularImportSupport.cleanCsvToken(parts, cols[0]);
                String sourceStr = TabularImportSupport.cleanCsvToken(parts, cols[1]);
                String rawAmt = TabularImportSupport.cleanCsvToken(parts, cols[2]);
                String desc = cols[3] >= 0 ? TabularImportSupport.cleanCsvToken(parts, cols[3]) : "";

                if (dateStr.isEmpty() || sourceStr.isEmpty() || rawAmt.isEmpty()) {
                    rowErrors.add("Row " + rowNum + ": date, source, or amount is empty.");
                    return;
                }

                BigDecimal parsedAmount = ImportParsingSupport.parseAmountString(rawAmt);
                if (parsedAmount == null || parsedAmount.compareTo(BigDecimal.ZERO) <= 0) {
                    rowErrors.add("Row " + rowNum + ": amount must be greater than zero.");
                    return;
                }
                requestsToSave.add(new IncomeRequest(
                        parsedAmount,
                        sourceStr,
                        desc.isEmpty() ? sourceStr : desc,
                        ImportParsingSupport.parseDateString(dateStr),
                        false));
            }, rowErrors);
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
                if (dto == null) {
                    throw new IllegalArgumentException("Income record in JSON cannot be null");
                }
                if (dto.amount() == null
                        || dto.amount().compareTo(BigDecimal.ZERO) <= 0
                        || dto.amount().compareTo(MAX_AMOUNT) > 0) {
                    throw new IllegalArgumentException("Income amount must be greater than zero and within supported limits");
                }
                if (dto.source() == null || dto.source().isBlank()) {
                    throw new IllegalArgumentException("Income source cannot be blank");
                }
                String trimmedSource = dto.source().trim();
                String desc = (dto.description() != null && !dto.description().isBlank())
                        ? dto.description().trim()
                        : trimmedSource;
                requestsToSave.add(new IncomeRequest(
                        dto.amount(),
                        trimmedSource,
                        desc,
                        dto.incomeDate() != null ? dto.incomeDate() : LocalDate.now(clock),
                        Boolean.TRUE.equals(dto.isRecurring())));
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
        Integer[] cols = new Integer[5]; // dateCol, srcCol, amtCol, descCol, recCol

        try {
            TabularImportSupport.readExcelRows(file, "Incomes", colMap -> {
                cols[0] = ImportParsingSupport.findColumn(colMap, "date", "incomedate", "transactiondate");
                cols[1] = ImportParsingSupport.findColumn(colMap, COL_SOURCE, "incomesource", "channel", "payer");
                cols[2] = ImportParsingSupport.findColumn(colMap, "amount", "income", "earnings", "sum");
                cols[3] = ImportParsingSupport.findColumn(colMap, "description", "desc", "note", "notes");
                cols[4] = ImportParsingSupport.findColumn(colMap, "recurring", "isrecurring");
                if (cols[0] == null || cols[1] == null || cols[2] == null) {
                    throw new IllegalArgumentException(
                            "Excel sheet must contain at least: Date, Source, and Amount headers. Found: "
                                    + colMap.keySet());
                }
            }, (rowNum, row) -> {
                if (requestsToSave.size() >= MAX_IMPORT_RECORDS) {
                    throw new IllegalArgumentException("Import exceeds maximum limit of " + MAX_IMPORT_RECORDS + " records");
                }
                LocalDate date = ImportParsingSupport.parseDateCell(row.getCell(cols[0]));
                if (date == null) {
                    throw new IllegalArgumentException("Date cannot be blank");
                }
                String sourceStr = ImportParsingSupport.getCellValueAsString(row.getCell(cols[1])).trim();
                if (sourceStr.isBlank()) {
                    throw new IllegalArgumentException("Source cannot be blank");
                }
                BigDecimal amount = ImportParsingSupport.parseCellAmount(row.getCell(cols[2]));
                if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0 || amount.compareTo(MAX_AMOUNT) > 0) {
                    throw new IllegalArgumentException("Amount must be greater than zero");
                }
                String description = cols[3] != null
                        ? ImportParsingSupport.getCellValueAsString(row.getCell(cols[3])).trim()
                        : "";
                boolean isRecurring = false;
                if (cols[4] != null) {
                    String recVal = ImportParsingSupport.getCellValueAsString(row.getCell(cols[4]))
                            .trim().toLowerCase(Locale.ROOT);
                    isRecurring = recVal.equals("true") || recVal.equals("yes") || recVal.equals("1");
                }

                requestsToSave.add(new IncomeRequest(
                        amount,
                        sourceStr,
                        description.isBlank() ? sourceStr : description,
                        date,
                        isRecurring));
            }, errors);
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

    private static void validateBoundedUpload(MultipartFile file, User user) {
        TabularImportSupport.validateUpload(file, user);
        if (file.getSize() > MAX_IMPORT_FILE_BYTES) {
            throw new IllegalArgumentException("Import file exceeds 10 MB limit");
        }
    }
}
