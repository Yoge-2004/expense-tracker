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
import com.example.expensetracker.domain.report.service.reconciliation.BankStatementFileParser.ParsedStatement;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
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

        Map<LocalDate, List<Expense>> expensesByDate = indexExpensesByDate(expenseService.getUserExpenses(user));
        Map<LocalDate, List<IncomeDto>> incomesByDate = indexIncomesByDate(incomeService.getUserIncomes(user));

        int reconciledCount = 0;
        int newExpensesCount = 0;
        int newIncomesCount = 0;
        List<String> reconciliationLogs = new ArrayList<>();
        Map<String, Category> categoryCache = new HashMap<>();
        List<Expense> missedDebits = new ArrayList<>();
        List<IncomeRequest> missedCredits = new ArrayList<>();

        for (StatementRow row : rows) {
            if (row == null || row.date() == null) continue;
            if (row.debit() != null && row.debit().compareTo(BigDecimal.ZERO) > 0) {
                Expense matched = findAndConsumeMatchingExpense(expensesByDate, row.date(), row.debit());
                if (matched != null) {
                    reconciledCount++;
                    reconciliationLogs.add("Row " + row.rowNum() + " [Debit " + row.debit()
                            + "]: Reconciled with existing expense on " + matched.getExpenseDate());
                } else {
                    String cleanedDebit = ImportParsingSupport.cleanBankNarration(row.narration());
                    String merchant = !cleanedDebit.isBlank() ? cleanedDebit : "Bank Debit";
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
                    String source = !cleanedCredit.isBlank() ? cleanedCredit : "Bank Credit";
                    missedCredits.add(new IncomeRequest(
                            row.credit(), source, buildDescription(source, row.reference()), row.date(), false));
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

        log.info("Bank statement reconciled for userId={}: totalRows={}, skipped={}, matched={}, newDebits={}, newCredits={}",
                user.getId(), rows.size(), parsed.skippedRows(), reconciledCount, newExpensesCount, newIncomesCount);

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
                reconciledCount, newExpensesCount, newIncomesCount, rows.size()));
        return result;
    }

    private ParsedStatement parseStatementRows(MultipartFile file, String filename, boolean isExcel) {
        for (BankStatementParser parser : statementParsers) {
            if (parser.canParse(filename, Collections.emptyList())) {
                List<StatementRow> customRows = parser.parseStatement(file);
                return new ParsedStatement(customRows != null ? customRows : List.of(), 0);
            }
        }
        return isExcel
                ? BankStatementFileParser.parseExcelStatement(file, MAX_STATEMENT_ROWS)
                : BankStatementFileParser.parseCsvStatement(file, MAX_STATEMENT_ROWS);
    }

    private static Map<LocalDate, List<Expense>> indexExpensesByDate(List<Expense> expenses) {
        Map<LocalDate, List<Expense>> byDate = new HashMap<>();
        if (expenses == null) return byDate;
        for (Expense expense : expenses) {
            if (expense != null && expense.getExpenseDate() != null && expense.getAmount() != null) {
                byDate.computeIfAbsent(expense.getExpenseDate(), _ -> new ArrayList<>()).add(expense);
            }
        }
        return byDate;
    }

    private static Map<LocalDate, List<IncomeDto>> indexIncomesByDate(List<IncomeDto> incomes) {
        Map<LocalDate, List<IncomeDto>> byDate = new HashMap<>();
        if (incomes == null) return byDate;
        for (IncomeDto income : incomes) {
            if (income != null && income.incomeDate() != null && income.amount() != null) {
                byDate.computeIfAbsent(income.incomeDate(), _ -> new ArrayList<>()).add(income);
            }
        }
        return byDate;
    }

    private static Expense findAndConsumeMatchingExpense(
            Map<LocalDate, List<Expense>> expensesByDate, LocalDate rowDate, BigDecimal debitAmount) {
        for (int offset : DATE_SEARCH_OFFSETS) {
            List<Expense> bucket = expensesByDate.get(rowDate.plusDays(offset));
            if (bucket == null || bucket.isEmpty()) continue;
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
            Map<LocalDate, List<IncomeDto>> incomesByDate, LocalDate rowDate, BigDecimal creditAmount) {
        for (int offset : DATE_SEARCH_OFFSETS) {
            List<IncomeDto> bucket = incomesByDate.get(rowDate.plusDays(offset));
            if (bucket == null || bucket.isEmpty()) continue;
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
        return (reference != null && !reference.isBlank()) ? base + " [Ref: " + reference + "]" : base;
    }
}
