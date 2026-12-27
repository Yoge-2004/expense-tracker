package com.example.expensetracker.domain.expense.service.transfer;

import com.example.expensetracker.common.importing.ImportParsingSupport;
import com.example.expensetracker.common.importing.TabularImportSupport;
import com.example.expensetracker.domain.expense.dto.ExpenseDto;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.service.category.CategoryResolutionSupport;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;
import org.springframework.web.multipart.MultipartFile;

/**
 * Row-level parsing, validation, and entity construction helpers for
 * {@link ExpenseImportServiceImpl} (CSV, JSON, and Excel).
 */
final class ExpenseImportRowMapper {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("1000000000000");

    private ExpenseImportRowMapper() {
    }

    static void validateBoundedUpload(MultipartFile file, User user) {
        TabularImportSupport.validateUpload(file, user);
        if (file.getSize() > ExpenseImportServiceImpl.MAX_IMPORT_FILE_BYTES) {
            throw new IllegalArgumentException("Import file exceeds 10 MB limit");
        }
    }

    static void mapCsvRow(
            int rowNum,
            List<String> parts,
            int[] cols,
            User user,
            CategoryRepository categoryRepository,
            Map<String, Category> categoryCache,
            List<Expense> expensesToSave,
            List<String> rowErrors) {
        if (expensesToSave.size() >= ExpenseImportServiceImpl.MAX_IMPORT_RECORDS) {
            throw new IllegalArgumentException(
                    "Import exceeds maximum limit of " + ExpenseImportServiceImpl.MAX_IMPORT_RECORDS + " records");
        }
        int maxNeeded = Math.max(cols[0], Math.max(cols[1], cols[2]));
        if (parts.size() <= maxNeeded) {
            rowErrors.add("Row " + rowNum + ": expected at least " + (maxNeeded + 1)
                    + " columns, found " + parts.size() + ".");
            return;
        }
        String dateStr = TabularImportSupport.cleanCsvToken(parts, cols[0]);
        String catStr = TabularImportSupport.cleanCsvToken(parts, cols[1]);
        String rawAmt = TabularImportSupport.cleanCsvToken(parts, cols[2]);
        String desc = cols[3] >= 0 ? TabularImportSupport.cleanCsvToken(parts, cols[3]) : "";

        if (dateStr.isEmpty() || catStr.isEmpty() || rawAmt.isEmpty()) {
            rowErrors.add("Row " + rowNum + ": date, category, or amount is empty.");
            return;
        }
        BigDecimal parsedAmount = ImportParsingSupport.parseAmountString(rawAmt);
        if (parsedAmount == null || parsedAmount.compareTo(BigDecimal.ZERO) <= 0) {
            rowErrors.add("Row " + rowNum + ": amount must be greater than zero.");
            return;
        }
        Category category = CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                catStr, user, categoryRepository, categoryCache);
        Expense exp = new Expense();
        exp.setExpenseDate(ImportParsingSupport.parseDateString(dateStr));
        exp.setCategory(category);
        exp.setAmount(parsedAmount);
        exp.setDescription(desc.isEmpty() ? catStr : desc);
        exp.setUser(user);
        expensesToSave.add(exp);
    }

    static Expense mapJsonDto(
            ExpenseDto dto,
            User user,
            Clock clock,
            CategoryRepository categoryRepository,
            Map<String, Category> categoryCache) {
        if (dto == null) {
            throw new IllegalArgumentException("Expense record in JSON cannot be null");
        }
        BigDecimal amount = dto.amount();
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0 || amount.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException("Amount must be greater than zero and within supported limits");
        }
        Category category = null;
        if (dto.categoryName() != null && !dto.categoryName().isBlank()) {
            category = CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                    dto.categoryName().trim(), user, categoryRepository, categoryCache);
        }
        Expense expense = new Expense();
        expense.setAmount(amount);
        expense.setExpenseDate(dto.expenseDate() != null ? dto.expenseDate() : LocalDate.now(clock));
        String desc = dto.description();
        if (desc == null || desc.isBlank()) {
            desc = (dto.categoryName() != null && !dto.categoryName().isBlank())
                    ? dto.categoryName().trim()
                    : "Expense";
        }
        expense.setDescription(desc);
        expense.setCategory(category);
        expense.setUser(user);
        return expense;
    }

    static Expense mapExcelRow(
            Row row,
            Integer[] cols,
            User user,
            CategoryRepository categoryRepository,
            Map<String, Category> categoryCache,
            int currentCount) {
        if (currentCount >= ExpenseImportServiceImpl.MAX_IMPORT_RECORDS) {
            throw new IllegalArgumentException(
                    "Import exceeds maximum limit of " + ExpenseImportServiceImpl.MAX_IMPORT_RECORDS + " records");
        }
        LocalDate date = ImportParsingSupport.parseDateCell(row.getCell(cols[0]));
        if (date == null) {
            throw new IllegalArgumentException("Date cannot be blank");
        }
        String catName = ImportParsingSupport.getCellValueAsString(row.getCell(cols[1])).trim();
        if (catName.isBlank()) {
            throw new IllegalArgumentException("Category cannot be blank");
        }
        BigDecimal amount = ImportParsingSupport.parseCellAmount(row.getCell(cols[2]));
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0 || amount.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException("Amount must be greater than zero");
        }
        String description = cols[3] != null
                ? ImportParsingSupport.getCellValueAsString(row.getCell(cols[3])).trim()
                : "";
        Category category = CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                catName, user, categoryRepository, categoryCache);
        Expense expense = new Expense();
        expense.setAmount(amount);
        expense.setExpenseDate(date);
        expense.setDescription(description.isBlank() ? catName : description);
        expense.setCategory(category);
        expense.setUser(user);
        return expense;
    }
}
