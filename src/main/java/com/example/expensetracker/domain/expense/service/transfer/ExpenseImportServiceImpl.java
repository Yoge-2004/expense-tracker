package com.example.expensetracker.domain.expense.service.transfer;

import com.example.expensetracker.common.importing.ImportParsingSupport;
import com.example.expensetracker.common.importing.TabularImportSupport;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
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
 * Dedicated implementation of {@link ExpenseImportService} handling CSV, JSON, and Excel ingestion for expenses.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service("expenseImportService")
@Transactional(readOnly = true)
public class ExpenseImportServiceImpl implements ExpenseImportService {

    static final long MAX_IMPORT_FILE_BYTES = 10L * 1024 * 1024;
    static final int MAX_IMPORT_RECORDS = 10_000;
    private static final TypeReference<List<ExpenseDto>> EXPENSE_DTO_LIST_TYPE = new TypeReference<>() {};

    private final ExpenseService expenseService;
    private final CategoryRepository categoryRepository;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    @Autowired
    public ExpenseImportServiceImpl(
            ExpenseService expenseService,
            CategoryRepository categoryRepository,
            @Autowired(required = false) ObjectMapper objectMapper,
            ObjectProvider<Clock> clockProvider) {
        this(
                expenseService,
                categoryRepository,
                objectMapper,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public ExpenseImportServiceImpl(
            ExpenseService expenseService,
            CategoryRepository categoryRepository,
            ObjectMapper objectMapper) {
        this(expenseService, categoryRepository, objectMapper, Clock.systemUTC());
    }

    ExpenseImportServiceImpl(
            ExpenseService expenseService,
            CategoryRepository categoryRepository,
            ObjectMapper objectMapper,
            Clock clock) {
        this.expenseService = Objects.requireNonNull(expenseService, "ExpenseService must not be null");
        this.categoryRepository = Objects.requireNonNull(categoryRepository, "CategoryRepository must not be null");
        this.objectMapper = objectMapper != null ? objectMapper : JsonMapper.builder().build();
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    public ExpenseImportServiceImpl(ExpenseService expenseService, CategoryRepository categoryRepository) {
        this(expenseService, categoryRepository, null, Clock.systemUTC());
    }

    @Override
    @Transactional
    public Map<String, Object> importExpensesFromCsv(MultipartFile file, User user) {
        ExpenseImportRowMapper.validateBoundedUpload(file, user);

        List<String> rowErrors = new ArrayList<>();
        Map<String, Category> categoryCache = new HashMap<>();
        List<Expense> expensesToSave = new ArrayList<>();
        int[] cols = new int[4];

        try {
            TabularImportSupport.readCsvRows(file, col -> {
                if (!col.containsKey("date") || !col.containsKey("category") || !col.containsKey("amount")) {
                    throw new IllegalArgumentException(
                            "CSV must contain at least 'date', 'category', and 'amount' headers. Found: " + col.keySet());
                }
                cols[0] = col.get("date");
                cols[1] = col.get("category");
                cols[2] = col.get("amount");
                cols[3] = col.getOrDefault("description", -1);
            }, (rowNum, parts) -> ExpenseImportRowMapper.mapCsvRow(
                    rowNum, parts, cols, user, categoryRepository, categoryCache, expensesToSave, rowErrors),
                    rowErrors);
        } catch (Exception e) {
            if (e instanceof IllegalArgumentException iae) {
                throw iae;
            }
            log.error("Failed to read expense CSV file for user {}: {}", user.getId(), LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to read CSV file: " + LoggingUtils.sanitize(e.getMessage()), e);
        }

        if (!expensesToSave.isEmpty()) {
            expenseService.createExpenses(expensesToSave, user);
        }
        return TabularImportSupport.finalizeTabularResult(
                expensesToSave.size(), rowErrors,
                "CSV file contains no expense data rows to import",
                "Failed to import expenses:",
                "expense", "expenses");
    }

    @Override
    @Transactional
    public Map<String, Object> importExpensesFromJson(MultipartFile file, User user) {
        ExpenseImportRowMapper.validateBoundedUpload(file, user);

        try {
            List<ExpenseDto> dtos = objectMapper.readValue(file.getInputStream(), EXPENSE_DTO_LIST_TYPE);
            if (dtos == null || dtos.isEmpty()) {
                throw new IllegalArgumentException("JSON file contains no expenses to import");
            }
            if (dtos.size() > MAX_IMPORT_RECORDS) {
                throw new IllegalArgumentException("JSON file exceeds maximum limit of " + MAX_IMPORT_RECORDS + " records");
            }
            Map<String, Category> categoryCache = new HashMap<>();
            List<Expense> expensesToSave = new ArrayList<>(dtos.size());
            for (ExpenseDto dto : dtos) {
                expensesToSave.add(ExpenseImportRowMapper.mapJsonDto(dto, user, clock, categoryRepository, categoryCache));
            }
            expenseService.createExpenses(expensesToSave, user);
            return TabularImportSupport.jsonResult(expensesToSave.size(), "expenses");
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (JacksonException e) {
            log.warn("Malformed JSON file during expense import for user {}: {}",
                    user.getId(), LoggingUtils.sanitize(e.getMessage()));
            throw new IllegalArgumentException("Malformed JSON file: " + LoggingUtils.sanitize(e.getOriginalMessage()), e);
        } catch (Exception e) {
            log.error("Failed to import expenses from JSON for user {}: {}",
                    user.getId(), LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Error importing expenses from JSON: " + LoggingUtils.sanitize(e.getMessage()), e);
        }
    }

    @Override
    @Transactional
    public Map<String, Object> importExpensesFromExcel(MultipartFile file, User user) {
        ExpenseImportRowMapper.validateBoundedUpload(file, user);

        List<String> errors = new ArrayList<>();
        Map<String, Category> categoryCache = new HashMap<>();
        List<Expense> expensesToSave = new ArrayList<>();
        Integer[] cols = new Integer[4];

        try {
            TabularImportSupport.readExcelRows(file, "Expenses", colMap -> {
                cols[0] = ImportParsingSupport.findColumn(colMap, "date", "expensedate", "transactiondate");
                cols[1] = ImportParsingSupport.findColumn(colMap, "category", "categoryname", "cat");
                cols[2] = ImportParsingSupport.findColumn(colMap, "amount", "cost", "price");
                cols[3] = ImportParsingSupport.findColumn(colMap, "description", "desc", "note", "notes");
                if (cols[0] == null || cols[1] == null || cols[2] == null) {
                    throw new IllegalArgumentException(
                            "Excel sheet must contain at least: Date, Category, and Amount headers. Found: "
                                    + colMap.keySet());
                }
            }, (rowNum, row) -> expensesToSave.add(
                    ExpenseImportRowMapper.mapExcelRow(
                            row, cols, user, categoryRepository, categoryCache, expensesToSave.size())),
                    errors);
        } catch (Exception e) {
            if (e instanceof IllegalArgumentException iae) {
                throw iae;
            }
            log.error("Failed to parse Excel file for expenses: {}", LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to read Excel workbook: " + LoggingUtils.sanitize(e.getMessage()), e);
        }

        if (!expensesToSave.isEmpty()) {
            expenseService.createExpenses(expensesToSave, user);
        }
        return TabularImportSupport.finalizeTabularResult(
                expensesToSave.size(), errors,
                "Excel sheet contains no expense data rows to import",
                "Failed to import expenses:",
                "expense", "expenses");
    }
}
