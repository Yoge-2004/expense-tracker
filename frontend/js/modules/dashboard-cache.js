/* Dashboard cache: comprehensive stale-while-revalidate persistence for all dashboard financial state. */
(function () {
    "use strict";

    const CACHE_VERSION = 2;

    function getCacheKey() {
        const userId = localStorage.getItem("userId") || "anonymous";
        return `expenseCache_v2_${userId}`;
    }

    function saveDashboardCache({ expenses, categories, incomes, savingsGoals, budgets }) {
        try {
            const key = getCacheKey();
            const payload = JSON.stringify({
                v: CACHE_VERSION,
                savedAt: Date.now(),
                expenses: Array.isArray(expenses) ? expenses : [],
                categories: Array.isArray(categories) ? categories : [],
                incomes: Array.isArray(incomes) ? incomes : [],
                savingsGoals: Array.isArray(savingsGoals) ? savingsGoals : [],
                budgets: Array.isArray(budgets) ? budgets : []
            });
            try {
                localStorage.setItem(key, payload);
            } catch (quotaErr) {
                if (quotaErr && (quotaErr.name === "QuotaExceededError" || quotaErr.code === 22 || quotaErr.code === 1014)) {
                    for (let i = localStorage.length - 1; i >= 0; i--) {
                        const k = localStorage.key(i);
                        if (k && k.startsWith("expenseCache_") && k !== key) {
                            localStorage.removeItem(k);
                        }
                    }
                    localStorage.setItem(key, payload);
                } else {
                    throw quotaErr;
                }
            }
        } catch (error) {
            console.warn("[DashboardCache] Could not persist dashboard cache:", error);
        }
    }

    function loadDashboardCache() {
        try {
            const key = getCacheKey();
            let raw = localStorage.getItem(key);
            if (!raw) {
                // Fallback to v1 cache if available
                const oldUserId = localStorage.getItem("userId") || "anonymous";
                raw = localStorage.getItem(`expenseCache_${oldUserId}`);
            }
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.expenses)) return null;
            return parsed;
        } catch {
            return null;
        }
    }

    // Backwards-compatible aliases
    function saveExpenseCache(expenses, categories, extra = {}) {
        saveDashboardCache({
            expenses,
            categories,
            incomes: extra.incomes || (window.allIncomes || []),
            savingsGoals: extra.savingsGoals || (window.allSavingsGoals || []),
            budgets: extra.budgets || (window.cachedBudgets || [])
        });
    }

    function loadExpenseCache() {
        return loadDashboardCache();
    }

    window.getCacheKey = getCacheKey;
    window.saveDashboardCache = saveDashboardCache;
    window.loadDashboardCache = loadDashboardCache;
    window.saveExpenseCache = saveExpenseCache;
    window.loadExpenseCache = loadExpenseCache;
})();
