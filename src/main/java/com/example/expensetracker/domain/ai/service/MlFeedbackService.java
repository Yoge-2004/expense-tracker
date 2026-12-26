package com.example.expensetracker.domain.ai.service;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import com.example.expensetracker.domain.ai.dto.MlFeedbackConsumeRequest;
import com.example.expensetracker.domain.ai.dto.MlFeedbackPageResponse;
import com.example.expensetracker.domain.ai.dto.MlFeedbackRequest;
import com.example.expensetracker.domain.ai.dto.MlFeedbackResponse;
import com.example.expensetracker.domain.ai.dto.MlFeedbackTrainingRecord;
import com.example.expensetracker.domain.ai.model.MlFeedback;
import com.example.expensetracker.domain.ai.repository.MlFeedbackRepository;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.expense.repository.ExpenseRepository;
import com.example.expensetracker.domain.user.model.User;



/**
 * Service managing user category-correction feedback persistence, cursor pagination, and retraining consumption.
 */
@Service
@Transactional
public class MlFeedbackService {

    private static final List<String> TRAINING_READY_STATUSES = List.of("eligible", "approved");

    private static final Set<String> CANONICAL_CATEGORIES = Set.of(
            "food_dining",
            "transportation",
            "shopping_retail",
            "entertainment_recreation",
            "healthcare_medical",
            "utilities_services",
            "financial_services",
            "income",
            "government_legal",
            "charity_donations"
    );

    private final MlFeedbackRepository repository;
    private final ExpenseRepository expenseRepository;

    private static final int MAX_CONSUME_BATCH = 1000;

    public MlFeedbackService(MlFeedbackRepository repository, ExpenseRepository expenseRepository) {
        this.repository = Objects.requireNonNull(repository, "repository");
        this.expenseRepository = Objects.requireNonNull(expenseRepository, "expenseRepository");
    }

    /** Constructs or generates create. */
    public MlFeedbackResponse create(User user, MlFeedbackRequest request) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("Authenticated user is required");
        }
        if (request == null) {
            throw new IllegalArgumentException("ML feedback request cannot be null");
        }
        String predicted = canonical(request.predictedCategory());
        String corrected = canonical(request.correctedCategory());
        if (!CANONICAL_CATEGORIES.contains(predicted) || !CANONICAL_CATEGORIES.contains(corrected)) {
            throw new IllegalArgumentException("ML feedback categories must use the canonical taxonomy");
        }
        if (request.transactionId() == null || request.transactionId().isBlank()) {
            throw new IllegalArgumentException("ML feedback transactionId must reference an expense id");
        }
        if (request.text() == null || request.text().isBlank()) {
            throw new IllegalArgumentException("ML feedback text is required");
        }
        if (request.modelVersion() == null || request.modelVersion().isBlank()) {
            throw new IllegalArgumentException("ML feedback modelVersion is required");
        }

        long expenseId;
        try {
            expenseId = Long.parseLong(request.transactionId().trim());
        } catch (NumberFormatException _) {
            throw new IllegalArgumentException("ML feedback transactionId must reference an expense id");
        }
        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new IllegalArgumentException("Expense not found"));
        if (expense.getUser() == null || !Objects.equals(expense.getUser().getId(), user.getId())) {
            throw new IllegalArgumentException("ML feedback transaction does not belong to the current user");
        }

        MlFeedback feedback = new MlFeedback();
        feedback.setFeedbackId(UUID.randomUUID().toString().replace("-", ""));
        feedback.setTransactionId(request.transactionId().trim());
        feedback.setText(request.text().trim());
        feedback.setPredictedCategory(predicted);
        feedback.setCorrectedCategory(corrected);
        feedback.setConfidence(request.confidence());
        feedback.setModelVersion(request.modelVersion().trim());
        feedback.setTrainingStatus("eligible");
        feedback.setUser(user);
        repository.save(feedback);
        return new MlFeedbackResponse(feedback.getFeedbackId(), feedback.getTrainingStatus());
    }

    /** Executes {@code countEligible} (count eligible). */
    @Transactional(readOnly = true)
    public long countEligible() {
        return repository.countByTrainingStatusIn(TRAINING_READY_STATUSES);
    }

    /** Retrieves eligible. */
    @Transactional(readOnly = true)
    public MlFeedbackPageResponse fetchEligible(String after, int limit) {
        int safeLimit = Math.clamp(limit, 1, 1000);
        List<MlFeedback> feedback;
        if (after == null || after.isBlank()) {
            feedback = repository.findByTrainingStatusInOrderByIdAsc(TRAINING_READY_STATUSES, PageRequest.of(0, safeLimit));
        } else {
            long afterId;
            try {
                afterId = Long.parseLong(after.trim());
            } catch (NumberFormatException _) {
                throw new IllegalArgumentException("ML feedback cursor must be a numeric id");
            }
            feedback = repository.findByTrainingStatusInAndIdGreaterThanOrderByIdAsc(
                    TRAINING_READY_STATUSES, afterId, PageRequest.of(0, safeLimit));
        }

        List<MlFeedbackTrainingRecord> records = feedback.stream()
                .map(item -> new MlFeedbackTrainingRecord(
                        item.getFeedbackId(),
                        item.getTransactionId(),
                        item.getText(),
                        item.getPredictedCategory(),
                        item.getCorrectedCategory(),
                        item.getConfidence(),
                        item.getModelVersion(),
                        item.getCreatedAt(),
                        item.getTrainingStatus(),
                        "spring-boot"
                ))
                .toList();

        String nextCursor = feedback.size() < safeLimit ? null : String.valueOf(feedback.getLast().getId());
        return new MlFeedbackPageResponse(records, nextCursor);
    }

    /** Executes {@code consume} (consume). */
    public int consume(MlFeedbackConsumeRequest request) {
        if (request == null || request.feedbackIds() == null || request.feedbackIds().isEmpty()) {
            return 0;
        }
        if (request.feedbackIds().size() > MAX_CONSUME_BATCH) {
            throw new IllegalArgumentException("Cannot consume more than " + MAX_CONSUME_BATCH + " feedback IDs per request");
        }
        Set<String> requested = new HashSet<>();
        for (String id : request.feedbackIds()) {
            if (id != null && !id.isBlank()) {
                requested.add(id.trim());
            }
        }
        int updated = 0;
        for (String feedbackId : requested) {
            MlFeedback feedback = repository.findByFeedbackId(feedbackId).orElse(null);
            if (feedback != null && ("eligible".equals(feedback.getTrainingStatus()) || "approved".equals(feedback.getTrainingStatus()))) {
                feedback.setTrainingStatus("consumed");
                updated++;
            }
        }
        return updated;
    }

    private String canonical(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }
}
