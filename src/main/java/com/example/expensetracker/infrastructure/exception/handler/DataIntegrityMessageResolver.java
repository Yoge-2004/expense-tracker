package com.example.expensetracker.infrastructure.exception.handler;

import java.util.Optional;

/**
 * Plug-and-play extension point (OCP/DIP) allowing each domain module to translate its own
 * database constraint violations into user-friendly conflict messages without modifying
 * {@link GlobalExceptionHandler}.
 */
@FunctionalInterface
public interface DataIntegrityMessageResolver {

    /**
     * Returns a user-facing message if the lower-cased root database error belongs to this domain.
     *
     * @param lowerRootMessage lower-cased message from the root persistence cause
     * @return friendly conflict message, or {@link Optional#empty()} if unrelated
     */
    Optional<String> resolve(String lowerRootMessage);
}
