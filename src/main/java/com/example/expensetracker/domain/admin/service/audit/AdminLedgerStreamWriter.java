package com.example.expensetracker.domain.admin.service.audit;

import com.example.expensetracker.domain.expense.mapper.ExpenseMapper;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.income.mapper.IncomeMapper;
import com.example.expensetracker.domain.income.repository.IncomeRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.domain.user.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import tools.jackson.core.JsonEncoding;
import tools.jackson.core.JsonGenerator;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;

/**
 * Streaming JSON writer for cross-tenant platform ledger exports invoked by {@link AdminDataServiceImpl}.
 */
final class AdminLedgerStreamWriter {

    /** Rows read per query when streaming the platform ledger. */
    private static final int LEDGER_PAGE_SIZE = 500;

    private AdminLedgerStreamWriter() {
    }

    static void writePlatformLedger(
            OutputStream out,
            ObjectMapper objectMapper,
            Clock clock,
            UserRepository userRepository,
            ExpenseRepository expenseRepository,
            IncomeRepository incomeRepository,
            CategoryRepository categoryRepository) throws IOException {
        Objects.requireNonNull(out, "out");
        // No wrapping transaction on purpose: each repository call runs in its own short one,
        // so loaded rows are released after every page instead of piling up in memory.
        try (JsonGenerator json = objectMapper.createGenerator(out, JsonEncoding.UTF8)) {
            json.writeStartObject();
            json.writeStringProperty("timestamp", Instant.now(clock).toString());

            long users = writePaged(objectMapper, json, "users", Sort.by("id"),
                    userRepository::findAll, AdminLedgerStreamWriter::toLedgerUser);
            json.writeNumberProperty("totalUsers", users);

            // These two queries already define their own ORDER BY, so no extra sort is applied.
            long expenses = writePaged(objectMapper, json, "expenses", Sort.unsorted(),
                    expenseRepository::findAllWithCategory, ExpenseMapper::toDto);
            json.writeNumberProperty("totalExpensesCount", expenses);

            long incomes = writePaged(objectMapper, json, "incomes", Sort.unsorted(),
                    incomeRepository::findAllIncomes, IncomeMapper::toDto);
            json.writeNumberProperty("totalIncomesCount", incomes);

            long categories = writePaged(objectMapper, json, "categories", Sort.by("id"),
                    categoryRepository::findAll, AdminLedgerStreamWriter::toLedgerCategory);
            json.writeNumberProperty("totalCategoriesCount", categories);

            json.writeEndObject();
        }
    }

    private static <T, R> long writePaged(
            ObjectMapper objectMapper,
            JsonGenerator json,
            String field,
            Sort sort,
            Function<Pageable, Page<T>> source,
            Function<T, R> mapper) throws IOException {
        json.writeArrayPropertyStart(field);
        long written = 0;
        int pageIndex = 0;
        Page<T> page;
        do {
            page = source.apply(PageRequest.of(pageIndex++, LEDGER_PAGE_SIZE, sort));
            for (T row : page.getContent()) {
                objectMapper.writeValue(json, mapper.apply(row));
                written++;
            }
        } while (page.hasNext());
        json.writeEndArray();
        return written;
    }

    private static Map<String, Object> toLedgerUser(User u) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", u.getId());
        map.put("name", u.getName());
        map.put("email", u.getEmail());
        map.put("role", u.getRole() != null ? u.getRole().name() : "ROLE_USER");
        map.put("currency", u.getCurrency());
        map.put("enabled", u.isEnabled());
        map.put("createdAt", u.getCreatedAt() != null ? u.getCreatedAt().toString() : null);
        return map;
    }

    private static Map<String, Object> toLedgerCategory(Category c) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", c.getId());
        map.put("name", c.getName());
        map.put("isGlobal", c.getUser() == null);
        return map;
    }
}
