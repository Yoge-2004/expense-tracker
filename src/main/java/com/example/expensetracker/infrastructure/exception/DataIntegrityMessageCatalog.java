package com.example.expensetracker.infrastructure.exception;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Default catalog of database constraint violation messages used by {@link GlobalExceptionHandler}.
 *
 * <p>Evaluates custom domain {@link DataIntegrityMessageResolver} beans first and falls back to
 * built-in constraint patterns before returning a safe generic conflict message.</p>
 */
final class DataIntegrityMessageCatalog {

    static final String DEFAULT_CONFLICT_MESSAGE = "A record with these details already exists.";

    private static final List<DataIntegrityMessageResolver> DEFAULT_RESOLVERS = List.of(
            msg -> (msg.contains("uk_category") || msg.contains("into categories") || msg.contains("on public.categories"))
                    ? Optional.of("A category with this name already exists for this user.") : Optional.empty(),
            msg -> (msg.contains("monthly_report_log") || msg.contains("uk_monthly_report"))
                    ? Optional.of("A report for this period has already been generated.") : Optional.empty(),
            msg -> (msg.contains("user_appearance") || msg.contains("uk_user_appearance"))
                    ? Optional.of("Appearance preferences are being updated concurrently; please retry.") : Optional.empty(),
            msg -> (msg.contains("foreign key") || msg.contains("fk_"))
                    ? Optional.of("Referenced entity does not exist or violates relational integrity.") : Optional.empty(),
            msg -> (msg.contains("not-null") || msg.contains("null value"))
                    ? Optional.of("Required data field is missing in request.") : Optional.empty(),
            msg -> (msg.contains("email") && (msg.contains("unique") || msg.contains("duplicate") || msg.contains("uk_")))
                    ? Optional.of("An account with this email already exists.") : Optional.empty(),
            msg -> msg.contains("primary key")
                    ? Optional.of("A record ID conflict occurred; please retry.") : Optional.empty()
    );

    private DataIntegrityMessageCatalog() {
    }

    /**
     * Resolves a user-safe conflict message for the supplied raw persistence exception message.
     *
     * @param rawMessage      most-specific database error message, may be {@code null}
     * @param customResolvers ordered domain-specific resolvers evaluated before built-in rules
     * @return user-safe conflict message
     */
    static String resolve(String rawMessage, List<DataIntegrityMessageResolver> customResolvers) {
        if (rawMessage == null || rawMessage.isBlank()) {
            return DEFAULT_CONFLICT_MESSAGE;
        }
        String lower = rawMessage.toLowerCase(Locale.ROOT);
        if (customResolvers != null) {
            for (DataIntegrityMessageResolver resolver : customResolvers) {
                Optional<String> match = resolver.resolve(lower);
                if (match.isPresent()) {
                    return match.get();
                }
            }
        }
        for (DataIntegrityMessageResolver resolver : DEFAULT_RESOLVERS) {
            Optional<String> match = resolver.resolve(lower);
            if (match.isPresent()) {
                return match.get();
            }
        }
        return DEFAULT_CONFLICT_MESSAGE;
    }
}
