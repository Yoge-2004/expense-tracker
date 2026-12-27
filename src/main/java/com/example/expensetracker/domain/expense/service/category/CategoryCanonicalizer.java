package com.example.expensetracker.domain.expense.service.category;

import com.example.expensetracker.domain.expense.model.Category;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Semantic alias table, canonical key normalization, and deduplication logic
 * shared by {@link CategoryServiceImpl}.
 */
final class CategoryCanonicalizer {

    private static final Map<String, String> GLOBAL_CANONICAL_ALIASES = buildGlobalCanonicalAliases();

    private CategoryCanonicalizer() {
    }

    private static Map<String, String> buildGlobalCanonicalAliases() {
        Map<String, String> aliases = new HashMap<>(64);
        aliases.put("food & dining", "food");
        aliases.put("food and dining", "food");
        aliases.put("food & drink", "food");
        aliases.put("dining", "food");
        aliases.put("restaurants", "food");
        aliases.put("meals", "food");
        aliases.put("eating out", "food");
        aliases.put("transportation", "transport");
        aliases.put("transport & transit", "transport");
        aliases.put("transit", "transport");
        aliases.put("commute", "transport");
        aliases.put("fuel", "transport");
        aliases.put("utilities & services", "utilities");
        aliases.put("bills & utilities", "utilities");
        aliases.put("utilities & bills", "utilities");
        aliases.put("bills", "utilities");
        aliases.put("entertainment & recreation", "entertainment");
        aliases.put("entertainment & leisure", "entertainment");
        aliases.put("recreation", "entertainment");
        aliases.put("leisure", "entertainment");
        aliases.put("healthcare & medical", "health");
        aliases.put("healthcare", "health");
        aliases.put("health & medical", "health");
        aliases.put("health & wellness", "health");
        aliases.put("medical", "health");
        aliases.put("shopping & retail", "shopping");
        aliases.put("shopping & apparel", "shopping");
        aliases.put("online shopping", "shopping");
        aliases.put("retail", "shopping");
        aliases.put("financial services", "finance");
        aliases.put("finance & banking", "finance");
        aliases.put("banking", "finance");
        aliases.put("fees & charges", "finance");
        aliases.put("other", "general");
        aliases.put("others", "general");
        aliases.put("misc", "general");
        aliases.put("miscellaneous", "general");
        aliases.put("uncategorized", "general");
        aliases.put("housing & rent", "housing");
        aliases.put("rent", "housing");
        aliases.put("home", "housing");
        aliases.put("grocery", "groceries");
        aliases.put("supermarket", "groceries");
        aliases.put("loans", "loan");
        aliases.put("debt", "loan");
        aliases.put("emi", "loan");
        aliases.put("saving", "savings");
        aliases.put("investment", "investments");
        aliases.put("charity", "charity & donations");
        aliases.put("donations", "charity & donations");
        aliases.put("donation", "charity & donations");
        aliases.put("government", "government & legal");
        aliases.put("legal", "government & legal");
        aliases.put("taxes", "government & legal");
        aliases.put("tax", "government & legal");
        aliases.put("personal", "personal care");
        aliases.put("self care", "personal care");
        return Map.copyOf(aliases);
    }

    static String canonicalKey(String name) {
        if (name == null) {
            return "";
        }
        String normalized = name.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
        return GLOBAL_CANONICAL_ALIASES.getOrDefault(normalized, normalized);
    }

    static List<Category> dedupeByName(List<Category> categories, boolean collapseSemanticAliases) {
        if (categories == null || categories.isEmpty()) {
            return List.of();
        }
        List<Category> ordered = new ArrayList<>(categories);
        if (collapseSemanticAliases) {
            ordered.sort((a, b) -> {
                String na = a != null && a.getName() != null ? a.getName().trim().toLowerCase(Locale.ROOT) : "";
                String nb = b != null && b.getName() != null ? b.getName().trim().toLowerCase(Locale.ROOT) : "";
                int wa = GLOBAL_CANONICAL_ALIASES.containsKey(na) ? 1 : 0;
                int wb = GLOBAL_CANONICAL_ALIASES.containsKey(nb) ? 1 : 0;
                if (wa != wb) {
                    return Integer.compare(wa, wb);
                }
                long ia = a != null && a.getId() != null ? a.getId() : Long.MAX_VALUE;
                long ib = b != null && b.getId() != null ? b.getId() : Long.MAX_VALUE;
                return Long.compare(ia, ib);
            });
        }
        Map<String, Category> unique = new LinkedHashMap<>();
        for (Category category : ordered) {
            if (category == null || category.getName() == null) {
                continue;
            }
            String normalized = category.getName().trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
            String key = collapseSemanticAliases
                    ? GLOBAL_CANONICAL_ALIASES.getOrDefault(normalized, normalized)
                    : normalized;
            unique.putIfAbsent(key, category);
        }
        return new ArrayList<>(unique.values());
    }
}
