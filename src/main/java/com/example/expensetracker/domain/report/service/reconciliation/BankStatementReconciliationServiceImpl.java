package com.example.expensetracker.domain.report.service.reconciliation;

import com.example.expensetracker.common.importing.ImportParsingSupport;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.service.category.CategoryResolutionSupport;
import com.example.expensetracker.domain.expense.service.core.ExpenseService;
import com.example.expensetracker.domain.income.dto.IncomeDto;
import com.example.expensetracker.domain.income.dto.IncomeRequest;
import com.example.expensetracker.domain.income.service.IncomeService;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.openxml4j.util.ZipSecureFile;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import java.io.InputStream;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

/**
 * Dedicated implementation of {@link BankStatementReconciliationService} handling multi-bank statement
 * parsing and O(N) date-indexed ledger auto-reconciliation across debits and credits.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Service("bankStatementReconciliationService")
@Transactional(readOnly = true)
public class BankStatementReconciliationServiceImpl implements BankStatementReconciliationService {

    static final long MAX_STATEMENT_FILE_BYTES = 10L * 1024 * 1024;
    static final int MAX_STATEMENT_ROWS = 10_000;
    private static final BigDecimal RECONCILIATION_TOLERANCE = new BigDecimal("0.01");
    private static final int[] DATE_SEARCH_OFFSETS = {0, -1, 1, -2, 2};

    private final ExpenseService expenseService;
    private final IncomeService incomeService;
    private final CategoryRepository categoryRepository;
    private final List<BankStatementParser> statementParsers;

    @Autowired
    public BankStatementReconciliationServiceImpl(
            ExpenseService expenseService,
            IncomeService incomeService,
            CategoryRepository categoryRepository,
            @Autowired(required = false) List<BankStatementParser> statementParsers) {
        this.expenseService = Objects.requireNonNull(expenseService, "ExpenseService must not be null");
        this.incomeService = Objects.requireNonNull(incomeService, "IncomeService must not be null");
        this.categoryRepository = Objects.requireNonNull(categoryRepository, "CategoryRepository must not be null");
        this.statementParsers = (statementParsers != null) ? List.copyOf(statementParsers) : Collections.emptyList();
    }

    public BankStatementReconciliationServiceImpl(
            ExpenseService expenseService,
            IncomeService incomeService,
            CategoryRepository categoryRepository) {
        this(expenseService, incomeService, categoryRepository, Collections.emptyList());
    }

    @Override
    @Transactional
    public Map<String, Object> reconcileBankStatement(MultipartFile file, User user) {
        if (user == null) {
            throw new IllegalArgumentException("User context cannot be null");
        }
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Uploaded file is empty");
        }
        if (file.getSize() > MAX_STATEMENT_FILE_BYTES) {
            throw new IllegalArgumentException("Bank statement file exceeds 10 MB limit");
        }

        String filename = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase(Locale.ROOT) : "";
        boolean isExcel = filename.endsWith(".xlsx") || filename.endsWith(".xls");

        ParsedStatement parsed = parseStatementRows(file, filename, isExcel);
        List<StatementRow> rows = parsed.rows();
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Statement contains no valid transaction rows to reconcile");
        }

        List<Expense> userExpenses = expenseService.getUserExpenses(user);
        List<IncomeDto> userIncomes = incomeService.getUserIncomes(user);
        Map<LocalDate, List<Expense>> expensesByDate = indexExpensesByDate(userExpenses);
        Map<LocalDate, List<IncomeDto>> incomesByDate = indexIncomesByDate(userIncomes);

        int reconciledCount = 0;
        int newExpensesCount = 0;
        int newIncomesCount = 0;
        List<String> reconciliationLogs = new ArrayList<>();
        Map<String, Category> categoryCache = new HashMap<>();

        List<Expense> missedDebits = new ArrayList<>();
        List<IncomeRequest> missedCredits = new ArrayList<>();

        for (StatementRow row : rows) {
            if (row == null || row.date() == null) {
                continue;
            }
            if (row.debit() != null && row.debit().compareTo(BigDecimal.ZERO) > 0) {
                Expense matched = findAndConsumeMatchingExpense(expensesByDate, row.date(), row.debit());
                if (matched != null) {
                    reconciledCount++;
                    reconciliationLogs.add("Row " + row.rowNum() + " [Debit " + row.debit()
                            + "]: Reconciled with existing expense on " + matched.getExpenseDate());
                } else {
                    String cleanedDebit = ImportParsingSupport.cleanBankNarration(row.narration());
                    String merchant = (cleanedDebit != null && !cleanedDebit.isBlank()) ? cleanedDebit : "Bank Debit";
                    Category category = CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                            "Bank Debits", user, categoryRepository, categoryCache);
                    Expense expense = new Expense();
                    expense.setAmount(row.debit());
                    expense.setExpenseDate(row.date());
                    expense.setDescription(buildDescription(merchant, row.reference()));
                    expense.setCategory(category);
                    expense.setUser(user);
                    missedDebits.add(expense);
                    newExpensesCount++;
                    reconciliationLogs.add("Row " + row.rowNum() + " [Debit " + row.debit()
                            + "]: Missed debit auto-recorded -> " + merchant);
                }
            }
            if (row.credit() != null && row.credit().compareTo(BigDecimal.ZERO) > 0) {
                IncomeDto matched = findAndConsumeMatchingIncome(incomesByDate, row.date(), row.credit());
                if (matched != null) {
                    reconciledCount++;
                    reconciliationLogs.add("Row " + row.rowNum() + " [Credit " + row.credit()
                            + "]: Reconciled with existing income on " + matched.incomeDate());
                } else {
                    String cleanedCredit = ImportParsingSupport.cleanBankNarration(row.narration());
                    String source = (cleanedCredit != null && !cleanedCredit.isBlank()) ? cleanedCredit : "Bank Credit";
                    IncomeRequest req = new IncomeRequest(
                            row.credit(),
                            source,
                            buildDescription(source, row.reference()),
                            row.date(),
                            false
                    );
                    missedCredits.add(req);
                    newIncomesCount++;
                    reconciliationLogs.add("Row " + row.rowNum() + " [Credit " + row.credit()
                            + "]: Missed credit auto-recorded -> " + source);
                }
            }
        }

        if (!missedDebits.isEmpty()) {
            expenseService.createExpenses(missedDebits, user);
        }
        if (!missedCredits.isEmpty()) {
            incomeService.createIncomes(missedCredits, user);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalRows", rows.size());
        result.put("skippedRows", parsed.skippedRows());
        result.put("reconciledCount", reconciledCount);
        result.put("newExpensesCount", newExpensesCount);
        result.put("newIncomesCount", newIncomesCount);
        result.put("logs", reconciliationLogs);
        result.put("message", String.format(
                Locale.ROOT,
                "Statement reconciled: %d matched existing ledger entries, %d missed debits captured, %d missed credits recorded (Total %d rows).",
                reconciledCount, newExpensesCount, newIncomesCount, rows.size()
        ));
        return result;
    }

    private ParsedStatement parseStatementRows(MultipartFile file, String filename, boolean isExcel) {
        for (BankStatementParser parser : statementParsers) {
            if (parser.canParse(filename, Collections.emptyList())) {
                List<StatementRow> customRows = parser.parseStatement(file);
                return new ParsedStatement(customRows != null ? customRows : List.of(), 0);
            }
        }
        return isExcel ? parseExcelStatement(file) : parseCsvStatement(file);
    }

    private static Map<LocalDate, List<Expense>> indexExpensesByDate(List<Expense> expenses) {
        Map<LocalDate, List<Expense>> byDate = new HashMap<>();
        if (expenses == null) {
            return byDate;
        }
        for (Expense expense : expenses) {
            if (expense != null && expense.getExpenseDate() != null && expense.getAmount() != null) {
                byDate.computeIfAbsent(expense.getExpenseDate(), _ -> new ArrayList<>()).add(expense);
            }
        }
        return byDate;
    }

    private static Map<LocalDate, List<IncomeDto>> indexIncomesByDate(List<IncomeDto> incomes) {
        Map<LocalDate, List<IncomeDto>> byDate = new HashMap<>();
        if (incomes == null) {
            return byDate;
        }
        for (IncomeDto income : incomes) {
            if (income != null && income.incomeDate() != null && income.amount() != null) {
                byDate.computeIfAbsent(income.incomeDate(), _ -> new ArrayList<>()).add(income);
            }
        }
        return byDate;
    }

    private static Expense findAndConsumeMatchingExpense(
            Map<LocalDate, List<Expense>> expensesByDate,
            LocalDate rowDate,
            BigDecimal debitAmount) {
        for (int offset : DATE_SEARCH_OFFSETS) {
            List<Expense> bucket = expensesByDate.get(rowDate.plusDays(offset));
            if (bucket == null || bucket.isEmpty()) {
                continue;
            }
            Iterator<Expense> it = bucket.iterator();
            while (it.hasNext()) {
                Expense candidate = it.next();
                if (candidate.getAmount().subtract(debitAmount).abs().compareTo(RECONCILIATION_TOLERANCE) <= 0) {
                    it.remove();
                    return candidate;
                }
            }
        }
        return null;
    }

    private static IncomeDto findAndConsumeMatchingIncome(
            Map<LocalDate, List<IncomeDto>> incomesByDate,
            LocalDate rowDate,
            BigDecimal creditAmount) {
        for (int offset : DATE_SEARCH_OFFSETS) {
            List<IncomeDto> bucket = incomesByDate.get(rowDate.plusDays(offset));
            if (bucket == null || bucket.isEmpty()) {
                continue;
            }
            Iterator<IncomeDto> it = bucket.iterator();
            while (it.hasNext()) {
                IncomeDto candidate = it.next();
                if (candidate.amount().subtract(creditAmount).abs().compareTo(RECONCILIATION_TOLERANCE) <= 0) {
                    it.remove();
                    return candidate;
                }
            }
        }
        return null;
    }

    private static String buildDescription(String base, String reference) {
        if (reference != null && !reference.isBlank()) {
            return base + " [Ref: " + reference + "]";
        }
        return base;
    }

    private ParsedStatement parseCsvStatement(MultipartFile file) {
        List<StatementRow> list = new ArrayList<>();
        int skippedRows = 0;
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {

            String line;
            int lineNum = 0;
            Map<String, Integer> col = null;
            while ((line = ImportParsingSupport.readCsvRecord(reader)) != null) {
                lineNum++;
                if (line.isBlank()) continue;

                Map<String, Integer> candidateCol = ImportParsingSupport.parseHeader(line);
                Integer dCol = ImportParsingSupport.findColumn(candidateCol, "date", "txndate", "transactiondate", "valuedate", "trandate", "postingdate");
                Integer nCol = ImportParsingSupport.findColumn(candidateCol, "narration", "description", "remarks", "particulars", "transactiondetails", "details");

                if (dCol != null && nCol != null) {
                    col = candidateCol;
                    break;
                }
            }

            if (col == null) {
                throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
            }

            Integer dateIdx = ImportParsingSupport.findColumn(col, "date", "txndate", "transactiondate", "valuedate", "trandate", "postingdate");
            Integer narrIdx = ImportParsingSupport.findColumn(col, "narration", "description", "remarks", "particulars", "transactiondetails", "details");
            if (dateIdx == null || narrIdx == null) {
                throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
            }
            int dIdx = dateIdx;
            int nIdx = narrIdx;
            Integer debitIdx = ImportParsingSupport.findColumn(col, "debit", "withdrawal", "withdrawalamt", "withdrawalamount", "dr", "debitamount");
            Integer creditIdx = ImportParsingSupport.findColumn(col, "credit", "deposit", "depositamt", "depositamount", "cr", "creditamount");
            Integer refIdx = ImportParsingSupport.findColumn(col, "refno", "chqrefno", "chequenumber", "reference", "utr", "txnid", "transactionid", "chequeno", "chqno");
            Integer amtIdx = ImportParsingSupport.findColumn(col, "amount", "cost", "sum", "txnamount");
            Integer typeIdx = ImportParsingSupport.findColumn(col, "type", "drcr", "crdr", "direction");

            if (debitIdx == null && creditIdx == null && amtIdx == null) {
                throw new IllegalArgumentException("Bank statement must contain Debit/Withdrawal or Credit/Deposit columns");
            }

            while ((line = ImportParsingSupport.readCsvRecord(reader)) != null) {
                lineNum++;
                if (line.isBlank()) continue;
                if (list.size() >= MAX_STATEMENT_ROWS) {
                    throw new IllegalArgumentException("Bank statement exceeds maximum supported limit of " + MAX_STATEMENT_ROWS + " rows");
                }

                try {
                    List<String> parts = ImportParsingSupport.parseCsvLine(line);
                    if (parts.size() <= Math.max(dIdx, nIdx)) {
                        skippedRows++;
                        continue;
                    }

                    String dateStr = parts.get(dIdx).replace("\"", "").trim();
                    String narration = parts.get(nIdx).replace("\"", "").trim();
                    if (dateStr.isEmpty() || narration.isEmpty()) {
                        skippedRows++;
                        continue;
                    }

                    LocalDate date = ImportParsingSupport.parseDateString(dateStr);
                    BigDecimal debit = null;
                    BigDecimal credit = null;

                    if (debitIdx != null && debitIdx < parts.size()) {
                        BigDecimal val = ImportParsingSupport.parseAmountString(parts.get(debitIdx).replace("\"", ""));
                        if (val != null && val.signum() > 0) {
                            debit = val;
                        }
                    }

                    if (creditIdx != null && creditIdx < parts.size()) {
                        BigDecimal val = ImportParsingSupport.parseAmountString(parts.get(creditIdx).replace("\"", ""));
                        if (val != null && val.signum() > 0) {
                            credit = val;
                        }
                    }

                    if (debit == null && credit == null && amtIdx != null && amtIdx < parts.size()) {
                        BigDecimal val = ImportParsingSupport.parseAmountString(parts.get(amtIdx).replace("\"", ""));
                        if (val != null && val.signum() != 0) {
                            String type = typeIdx != null && typeIdx < parts.size()
                                    ? parts.get(typeIdx).trim().toUpperCase(Locale.ROOT)
                                    : "";
                            if (isCreditType(type)) {
                                credit = val.abs();
                            } else if (isDebitType(type)) {
                                debit = val.abs();
                            } else if (val.signum() < 0) {
                                debit = val.abs();
                            } else if (typeIdx == null) {
                                debit = val;
                            } else {
                                debit = val;
                            }
                        }
                    }

                    String ref = (refIdx != null && refIdx < parts.size()) ? parts.get(refIdx).replace("\"", "").trim() : null;

                    if (debit != null || credit != null) {
                        list.add(new StatementRow(date, narration, debit, credit, ref, lineNum));
                    } else {
                        skippedRows++;
                    }
                } catch (Exception ex) {
                    skippedRows++;
                    log.debug("Skipped unparseable CSV statement row {}: {}", lineNum, LoggingUtils.sanitize(ex.getMessage()));
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("Failed to parse CSV bank statement: {}", LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to parse CSV bank statement: " + LoggingUtils.sanitize(e.getMessage()), e);
        }
        return new ParsedStatement(list, skippedRows);
    }

    private ParsedStatement parseExcelStatement(MultipartFile file) {
        List<StatementRow> list = new ArrayList<>();
        int skippedRows = 0;
        ZipSecureFile.setMinInflateRatio(0.01d);
        ZipSecureFile.setMaxEntrySize(50L * 1024 * 1024);
        ZipSecureFile.setMaxTextSize(10L * 1024 * 1024);
        try (InputStream in = file.getInputStream();
             Workbook workbook = WorkbookFactory.create(in)) {
            Sheet sheet = workbook.getNumberOfSheets() > 0 ? workbook.getSheetAt(0) : null;
            if (sheet == null || sheet.getPhysicalNumberOfRows() == 0) {
                throw new IllegalArgumentException("The Excel statement sheet is empty");
            }

            int headerRowIdx = -1;
            Map<String, Integer> colMap = new HashMap<>();

            for (int r = 0; r <= Math.min(sheet.getLastRowNum(), 20); r++) {
                Row row = sheet.getRow(r);
                if (row == null || ImportParsingSupport.isRowEmpty(row)) continue;

                Map<String, Integer> candidate = new HashMap<>();
                for (Cell cell : row) {
                    String val = ImportParsingSupport.getCellValueAsString(cell).trim().toLowerCase(Locale.ROOT);
                    if (!val.isBlank()) candidate.put(val, cell.getColumnIndex());
                }

                Integer dCol = ImportParsingSupport.findColumn(candidate, "date", "txndate", "transactiondate", "valuedate", "trandate", "postingdate");
                Integer nCol = ImportParsingSupport.findColumn(candidate, "narration", "description", "remarks", "particulars", "transactiondetails", "details");

                if (dCol != null && nCol != null) {
                    headerRowIdx = r;
                    colMap = candidate;
                    break;
                }
            }

            if (headerRowIdx == -1) {
                throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
            }

            Integer dateCol = ImportParsingSupport.findColumn(colMap, "date", "txndate", "transactiondate", "valuedate", "trandate", "postingdate");
            Integer narrCol = ImportParsingSupport.findColumn(colMap, "narration", "description", "remarks", "particulars", "transactiondetails", "details");
            if (dateCol == null || narrCol == null) {
                throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
            }
            int dCol = dateCol;
            int nCol = narrCol;
            Integer debitCol = ImportParsingSupport.findColumn(colMap, "debit", "withdrawal", "withdrawalamt", "withdrawalamount", "dr", "debitamount");
            Integer creditCol = ImportParsingSupport.findColumn(colMap, "credit", "deposit", "depositamt", "depositamount", "cr", "creditamount");
            Integer refCol = ImportParsingSupport.findColumn(colMap, "refno", "chqrefno", "chequenumber", "reference", "utr", "txnid", "transactionid", "chequeno", "chqno");
            Integer amtCol = ImportParsingSupport.findColumn(colMap, "amount", "cost", "sum", "txnamount");
            Integer typeCol = ImportParsingSupport.findColumn(colMap, "type", "drcr", "crdr", "direction");

            for (int r = headerRowIdx + 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null || ImportParsingSupport.isRowEmpty(row)) continue;
                if (list.size() >= MAX_STATEMENT_ROWS) {
                    throw new IllegalArgumentException("Bank statement exceeds maximum supported limit of " + MAX_STATEMENT_ROWS + " rows");
                }

                try {
                    LocalDate date = ImportParsingSupport.parseDateCell(row.getCell(dCol));
                    String narration = ImportParsingSupport.getCellValueAsString(row.getCell(nCol)).trim();
                    if (date == null || narration.isBlank()) {
                        skippedRows++;
                        continue;
                    }

                    BigDecimal debit = debitCol != null ? ImportParsingSupport.parseCellAmount(row.getCell(debitCol)) : null;
                    BigDecimal credit = creditCol != null ? ImportParsingSupport.parseCellAmount(row.getCell(creditCol)) : null;
                    if (debit != null && debit.signum() <= 0) debit = null;
                    if (credit != null && credit.signum() <= 0) credit = null;

                    if (debit == null && credit == null && amtCol != null) {
                        BigDecimal amt = ImportParsingSupport.parseCellAmount(row.getCell(amtCol));
                        if (amt != null && amt.signum() != 0) {
                            String type = typeCol != null
                                    ? ImportParsingSupport.getCellValueAsString(row.getCell(typeCol)).toUpperCase(Locale.ROOT)
                                    : "";
                            if (isCreditType(type)) {
                                credit = amt.abs();
                            } else if (isDebitType(type) || amt.signum() < 0) {
                                debit = amt.abs();
                            } else {
                                debit = amt;
                            }
                        }
                    }

                    String ref = refCol != null ? ImportParsingSupport.getCellValueAsString(row.getCell(refCol)).trim() : null;

                    if (debit != null || credit != null) {
                        list.add(new StatementRow(date, narration, debit, credit, ref, r + 1));
                    } else {
                        skippedRows++;
                    }
                } catch (Exception ex) {
                    skippedRows++;
                    log.debug("Skipped unparseable Excel statement row {}: {}", r + 1, LoggingUtils.sanitize(ex.getMessage()));
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("Failed to parse Excel bank statement: {}", LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to parse Excel bank statement: " + LoggingUtils.sanitize(e.getMessage()), e);
        }
        return new ParsedStatement(list, skippedRows);
    }

    private static boolean isCreditType(String type) {
        return type.contains("CR") || type.contains("DEPOSIT") || type.contains("INCOME");
    }

    private static boolean isDebitType(String type) {
        return type.contains("DR") || type.contains("DEBIT") || type.contains("WITHDRAWAL");
    }

    private record ParsedStatement(List<StatementRow> rows, int skippedRows) {}
}
