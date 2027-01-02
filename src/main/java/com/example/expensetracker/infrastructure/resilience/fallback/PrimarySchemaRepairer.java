package com.example.expensetracker.infrastructure.resilience.fallback;

import java.sql.Connection;

/**
 * Callback invoked during primary database startup and fallback recovery to apply idempotent
 * schema migrations before reading or merging rows into the primary database.
 */
@FunctionalInterface
public interface PrimarySchemaRepairer {

    /** Applies idempotent schema migrations to an open primary database connection. */
    void repair(Connection primaryConnection);
}
