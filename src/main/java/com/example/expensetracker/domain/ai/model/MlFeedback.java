package com.example.expensetracker.domain.ai.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import com.example.expensetracker.common.BaseEntity;
import com.example.expensetracker.domain.user.model.User;


/** Persistent record of a user correction used by the ML feedback pipeline. */
@Entity
@Table(name = "ml_feedback", indexes = {
        @Index(name = "idx_ml_feedback_status_id", columnList = "training_status,id"),
        @Index(name = "idx_ml_feedback_user", columnList = "user_id")
})
public class MlFeedback extends BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "feedback_id", nullable = false, unique = true, length = 64)
    private String feedbackId;

    @Column(name = "transaction_id", nullable = false, length = 128)
    private String transactionId;

    @Column(nullable = false, length = 4000)
    private String text;

    @Column(name = "predicted_category", nullable = false, length = 64)
    private String predictedCategory;

    @Column(name = "corrected_category", nullable = false, length = 64)
    private String correctedCategory;

    @Column(nullable = false)
    private Double confidence;

    @Column(name = "model_version", nullable = false, length = 128)
    private String modelVersion;

    @Column(name = "training_status", nullable = false, length = 32)
    private String trainingStatus = "eligible";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    /** Returns the id. */
    public Long getId() { return id; }
    /** Updates the id. */
    public void setId(Long id) { this.id = id; }
    /** Returns the feedback id. */
    public String getFeedbackId() { return feedbackId; }
    /** Updates the feedback id. */
    public void setFeedbackId(String feedbackId) { this.feedbackId = feedbackId; }
    /** Returns the transaction id. */
    public String getTransactionId() { return transactionId; }
    /** Updates the transaction id. */
    public void setTransactionId(String transactionId) { this.transactionId = transactionId; }
    /** Returns the text. */
    public String getText() { return text; }
    /** Updates the text. */
    public void setText(String text) { this.text = text; }
    /** Returns the predicted category. */
    public String getPredictedCategory() { return predictedCategory; }
    /** Updates the predicted category. */
    public void setPredictedCategory(String predictedCategory) { this.predictedCategory = predictedCategory; }
    /** Returns the corrected category. */
    public String getCorrectedCategory() { return correctedCategory; }
    /** Updates the corrected category. */
    public void setCorrectedCategory(String correctedCategory) { this.correctedCategory = correctedCategory; }
    /** Returns the confidence. */
    public Double getConfidence() { return confidence; }
    /** Updates the confidence. */
    public void setConfidence(Double confidence) { this.confidence = confidence; }
    /** Returns the model version. */
    public String getModelVersion() { return modelVersion; }
    /** Updates the model version. */
    public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
    /** Returns the training status. */
    public String getTrainingStatus() { return trainingStatus; }
    /** Updates the training status. */
    public void setTrainingStatus(String trainingStatus) { this.trainingStatus = trainingStatus; }
    /** Returns the user. */
    public User getUser() { return user; }
    /** Updates the user. */
    public void setUser(User user) { this.user = user; }
}
