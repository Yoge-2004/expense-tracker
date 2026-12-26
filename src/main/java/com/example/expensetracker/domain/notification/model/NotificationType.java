package com.example.expensetracker.domain.notification.model;

/**
 * Kinds of notification the app can send. Users can switch each kind off, except {@link #SYSTEM}
 * (important account notices).
 */
public enum NotificationType {
    BUDGET_WARNING("Budget pacing", "Gentle heads-up when a budget reaches 80%", true),
    BUDGET_EXCEEDED("Budget limits", "When spending hits or passes a category limit", true),
    SUBSCRIPTION_DUE("Upcoming bills", "Bills and subscriptions coming up in the next 3 days", true),
    GOAL_MILESTONE("Savings wins", "Quick notes as goals hit 25%, 50%, 75% and 100%", true),
    LARGE_EXPENSE("Unusual spend", "When a charge looks far above what you normally spend", true),
    WEEKLY_DIGEST("Weekly recap", "A calm snapshot of your week every Sunday evening", true),
    APP_UPDATE("App updates", "Let me know when a new version is ready to install", true),
    SYSTEM("Account & security", "Essential notices about your account and sign-ins", false);

    private final String label;
    private final String description;
    private final boolean userControllable;

    NotificationType(String label, String description, boolean userControllable) {
        this.label = label;
        this.description = description;
        this.userControllable = userControllable;
    }

    /** Returns the label. */
    public String getLabel() { return label; }

    /** Returns the description. */
    public String getDescription() { return description; }

    /** False for notices a user cannot switch off. */
    public boolean isUserControllable() { return userControllable; }
}
