package com.example.expensetracker.infrastructure.exception;

import java.util.Locale;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/**
 * Thrown when a requested domain resource (User, Expense, Income, Category, Budget, SavingsGoal)
 * is not found in the persistence store.
 */
@ResponseStatus(HttpStatus.NOT_FOUND)
public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String message) {
        super(message);
    }

    public ResourceNotFoundException(String resourceName, String fieldName, Object fieldValue) {
        super(String.format(Locale.ROOT, "%s not found with %s: '%s'", resourceName, fieldName, fieldValue));
    }
}
