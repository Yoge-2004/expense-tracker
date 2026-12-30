package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.expense.service.category.CategoryResolutionSupport;
import com.example.expensetracker.domain.user.model.User;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * AI-powered expense category classifier for email-captured debit alerts.
 *
 * <p>Separates pure off-transaction ML prediction ({@link #predictCategoryName}) from
 * category entity resolution ({@link #classifyExpenseCategory}) so HTTP inference never
 * holds a database connection open.</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailAlertCategoryClassifier {

    private static final double MIN_CONFIDENCE = 0.25;
    private static final int TOP_N = 3;
    private static final String GENERIC_DEBIT_MERCHANT = "Bank Email Alert";

    private final MlInferenceClient mlInferenceClient;
    private final CategoryRepository categoryRepository;

    /** Calls the ML service off-transaction and returns the predicted category label if confident. */
    public Optional<String> predictCategoryName(ParsedEmailTransaction tx) {
        if (tx == null || !"DEBIT".equalsIgnoreCase(tx.direction())) {
            return Optional.empty();
        }
        String merchant = tx.merchant() == null ? "" : tx.merchant().trim();
        if (merchant.isEmpty() || GENERIC_DEBIT_MERCHANT.equalsIgnoreCase(merchant)) {
            return Optional.empty();
        }

        try {
            MlClassificationResponse response =
                    mlInferenceClient.classify(new MlClassificationRequest(merchant, TOP_N));
            if (response == null
                    || response.category() == null
                    || response.category().isBlank()
                    || response.confidence() < MIN_CONFIDENCE) {
                return Optional.empty();
            }
            return Optional.of(response.category().trim());
        } catch (RuntimeException ex) {
            log.debug("ML categorization skipped for email alert merchant: {}", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }

    /** Predicts and resolves the {@link Category} entity for a parsed debit email alert. */
    public Optional<Category> classifyExpenseCategory(
            User user,
            ParsedEmailTransaction tx,
            Map<String, Category> categoryCache) {
        if (user == null) {
            return Optional.empty();
        }
        return predictCategoryName(tx).map(predicted ->
                CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                        predicted, user, categoryRepository, categoryCache));
    }
}
