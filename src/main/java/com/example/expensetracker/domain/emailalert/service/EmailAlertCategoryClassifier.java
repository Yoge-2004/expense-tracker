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
 * <p>Delegates merchant/description classification to {@link MlInferenceClient} and resolves
 * the predicted label against existing user/global categories via
 * {@link CategoryResolutionSupport}. Degrades gracefully to {@link Optional#empty()} whenever
 * the ML service is offline or returns a low-confidence prediction so IMAP sync never stalls.</p>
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

    /** Predicts and resolves the {@link Category} for a parsed debit email alert. */
    public Optional<Category> classifyExpenseCategory(
            User user,
            ParsedEmailTransaction tx,
            Map<String, Category> categoryCache) {
        if (user == null || tx == null || !"DEBIT".equalsIgnoreCase(tx.direction())) {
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
            Category resolved = CategoryResolutionSupport.resolveOrCreateCategoryForUser(
                    response.category(), user, categoryRepository, categoryCache);
            return Optional.ofNullable(resolved);
        } catch (RuntimeException ex) {
            log.debug("ML categorization skipped for email alert merchant: {}", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }
}
