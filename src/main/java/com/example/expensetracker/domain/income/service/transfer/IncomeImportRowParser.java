package com.example.expensetracker.domain.income.service.transfer;

import com.example.expensetracker.common.importing.ImportParsingSupport;
import com.example.expensetracker.common.importing.TabularImportSupport;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.apache.poi.ss.usermodel.Row;

/**
 * Pure row-level parser and validator for CSV, JSON, and Excel income imports
 * (SRP extraction from {@link IncomeImportServiceImpl}).
 */
final class IncomeImportRowParser {

    static final BigDecimal MAX_AMOUNT = new BigDecimal("1000000000000");
    static final String COL_SOURCE = "source";

    private IncomeImportRowParser() {}

    static void resolveCsvColumns(Map<String, Integer> col, int[] cols) {
        if (!col.containsKey("date") || !col.containsKey(COL_SOURCE) || !col.containsKey("amount")) {
            throw new IllegalArgumentException(
                    "CSV must contain at least 'date', 'source', and 'amount' headers. Found: " + col.keySet());
        }
        cols[0] = col.get("date");
        cols[1] = col.get(COL_SOURCE);
        cols[2] = col.get("amount");
        cols[3] = col.getOrDefault("description", -1);
    }

    static IncomeRequest parseCsvRow(int rowNum, List<String> parts, int[] cols, List<String> rowErrors) {
        int maxNeeded = Math.max(cols[0], Math.max(cols[1], cols[2]));
        if (parts.size() <= maxNeeded) {
            rowErrors.add("Row " + rowNum + ": expected at least " + (maxNeeded + 1)
                    + " columns, found " + parts.size() + ".");
            return null;
        }
        String dateStr = TabularImportSupport.cleanCsvToken(parts, cols[0]);
        String sourceStr = TabularImportSupport.cleanCsvToken(parts, cols[1]);
        String rawAmt = TabularImportSupport.cleanCsvToken(parts, cols[2]);
        String desc = cols[3] >= 0 ? TabularImportSupport.cleanCsvToken(parts, cols[3]) : "";

        if (dateStr.isEmpty() || sourceStr.isEmpty() || rawAmt.isEmpty()) {
            rowErrors.add("Row " + rowNum + ": date, source, or amount is empty.");
            return null;
        }
        BigDecimal parsedAmount = ImportParsingSupport.parseAmountString(rawAmt);
        if (parsedAmount == null || parsedAmount.compareTo(BigDecimal.ZERO) <= 0) {
            rowErrors.add("Row " + rowNum + ": amount must be greater than zero.");
            return null;
        }
        return new IncomeRequest(
                parsedAmount,
                sourceStr,
                desc.isEmpty() ? sourceStr : desc,
                ImportParsingSupport.parseDateString(dateStr),
                false);
    }

    static IncomeRequest parseJsonDto(IncomeDto dto, Clock clock) {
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
        return new IncomeRequest(
                dto.amount(),
                trimmedSource,
                desc,
                dto.incomeDate() != null ? dto.incomeDate() : LocalDate.now(clock),
                Boolean.TRUE.equals(dto.isRecurring()));
    }

    static void resolveExcelColumns(Map<String, Integer> colMap, Integer[] cols) {
        cols[0] = ImportParsingSupport.findColumn(colMap, "date", "incomedate", "transactiondate");
        cols[1] = ImportParsingSupport.findColumn(colMap, COL_SOURCE, "incomesource", "channel", "payer");
        cols[2] = ImportParsingSupport.findColumn(colMap, "amount", "income", "earnings", "sum");
        cols[3] = ImportParsingSupport.findColumn(colMap, "description", "desc", "note", "notes");
        cols[4] = ImportParsingSupport.findColumn(colMap, "recurring", "isrecurring");
        if (cols[0] == null || cols[1] == null || cols[2] == null) {
            throw new IllegalArgumentException(
                    "Excel sheet must contain at least: Date, Source, and Amount headers. Found: " + colMap.keySet());
        }
    }

    static IncomeRequest parseExcelRow(Row row, Integer[] cols) {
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
        return new IncomeRequest(
                amount,
                sourceStr,
                description.isBlank() ? sourceStr : description,
                date,
                isRecurring);
    }
}
