package com.example.expensetracker.domain.emailalert.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.expensetracker.domain.ai.dto.MlClassificationRequest;
import com.example.expensetracker.domain.ai.dto.MlClassificationResponse;
import com.example.expensetracker.domain.ai.service.MlInferenceClient;
import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import com.example.expensetracker.domain.expense.model.Category;
import com.example.expensetracker.domain.expense.repository.CategoryRepository;
import com.example.expensetracker.domain.user.model.User;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class EmailAlertCategoryClassifierTest {

    @Mock
    private MlInferenceClient mlInferenceClient;

    @Mock
    private CategoryRepository categoryRepository;

    private EmailAlertCategoryClassifier classifier;
    private User user;

    @BeforeEach
    void setUp() {
        classifier = new EmailAlertCategoryClassifier(mlInferenceClient, categoryRepository);
        user = new User();
        user.setId(42L);
    }

    @Test
    void classifiesDebitMerchantUsingMlAndResolvesCategory() {
        Category food = new Category();
        food.setId(7L);
        food.setName("Food");

        when(mlInferenceClient.classify(new MlClassificationRequest("Swiggy Instamart", 3)))
                .thenReturn(new MlClassificationResponse("Food", 0.91, List.of(), "rev-1", "tfidf"));
        when(categoryRepository.findByUserAndNameIgnoreCase(user, "Food")).thenReturn(Optional.of(food));

        Map<String, Category> cache = new HashMap<>();
        Optional<Category> result = classifier.classifyExpenseCategory(user, sampleTx("DEBIT", "Swiggy Instamart"), cache);

        assertThat(result).contains(food);
        assertThat(cache).isNotEmpty();
    }

    @Test
    void skipsMlWhenConfidenceIsBelowThreshold() {
        when(mlInferenceClient.classify(any()))
                .thenReturn(new MlClassificationResponse("Misc", 0.12, List.of(), "rev-1", "tfidf"));

        Optional<Category> result = classifier.classifyExpenseCategory(
                user, sampleTx("DEBIT", "Unknown Vendor"), new HashMap<>());

        assertThat(result).isEmpty();
        verify(categoryRepository, never()).save(any());
    }

    @Test
    void skipsMlForGenericFallbackMerchantAndCredits() {
        assertThat(classifier.classifyExpenseCategory(user, sampleTx("DEBIT", "Bank Email Alert"), new HashMap<>()))
                .isEmpty();
        assertThat(classifier.classifyExpenseCategory(user, sampleTx("CREDIT", "Salary"), new HashMap<>()))
                .isEmpty();
        verify(mlInferenceClient, never()).classify(any());
    }

    @Test
    void degradesGracefullyWhenMlServiceIsUnavailable() {
        when(mlInferenceClient.classify(any())).thenThrow(new IllegalStateException("ML service waking up"));

        Optional<Category> result = classifier.classifyExpenseCategory(
                user, sampleTx("DEBIT", "Uber Trip"), new HashMap<>());

        assertThat(result).isEmpty();
    }

    private ParsedEmailTransaction sampleTx(String direction, String merchant) {
        return new ParsedEmailTransaction(
                direction, new BigDecimal("249.00"), "INR", merchant,
                "UTR1234567890", LocalDate.of(2026, 12, 30), "msg-hash", "fp-1");
    }
}
