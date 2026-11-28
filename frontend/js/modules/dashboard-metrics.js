/* Dashboard metric calculations and recurring summary state. */
(function () {
    "use strict";

    const elements = window.DashboardDom.elements;
    const { formatCurrency, parseLocalDate } = window.DashboardUtils;
    const { animateNumber } = window.DashboardEffects;
    const userId = localStorage.getItem("userId");

    function safeLocalDate(val) {
        if (typeof parseLocalDate === "function") return parseLocalDate(val);
        const s = String(val || "").split("T")[0];
        const parts = s.split("-");
        if (parts.length === 3) return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return new Date(val);
    }

    async function updateProMetrics(expenses, incomes) {
        if (!Array.isArray(expenses)) return;

        // Total Spent & Count. Money that came back (reimbursements) reduces what was spent.
        const totalSpent = window.MoneyFlow ? window.MoneyFlow.netSpent(expenses, incomes) : expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
        const count = expenses.length;
        
        if (elements.totalAmount) animateNumber(elements.totalAmount, totalSpent, true);
        const countEl = document.getElementById("expenseCountText");
        if (countEl) countEl.textContent = `${count} transaction${count === 1 ? '' : 's'} recorded`;

        // Subscriptions come first: their upcoming charges feed the forecast and the safe-to-spend figure.
        let subsList = [];
        let subsFetchFailed = false;
        try {
            const subs = await apiRequest(`/expenses/recurring/user/${userId}`);
            subsList = Array.isArray(subs) ? subs : [];
        } catch (err) {
            subsFetchFailed = true;
            console.error("Subs fetch error", err);
        }

        // Daily Burn Rate & Month End Forecast
        const now = new Date();
        const currentDay = Math.max(now.getDate(), 1);
        const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
        
        // Filter expenses for current month
        const currentMonthExpenses = expenses.filter(e => {
            const d = safeLocalDate(e.expenseDate);
            return !isNaN(d.getTime()) && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
        });
        const currentMonthSpent = currentMonthExpenses.reduce((acc, curr) => acc + Number(curr.amount || 0), 0);
        const dailyBurn = currentMonthSpent / currentDay;
        // Everyday spending continues at its pace; subscriptions still due this month are added on top.
        const monthPlan = window.MoneyFlow
            ? window.MoneyFlow.forecastMonth(currentMonthExpenses, currentMonthSpent, subsList, now)
            : { forecast: dailyBurn * daysInMonth, upcomingSubscriptions: 0, upcomingCount: 0 };
        const projectedSpent = monthPlan.forecast;
        const upcomingSubsTotal = monthPlan.upcomingSubscriptions;

        let dailyBurnEl = document.getElementById("dailyBurnRate");
        if (!dailyBurnEl) {
            const burnBadge = document.getElementById("burnRateBadge");
            if (burnBadge) {
                burnBadge.innerHTML = 'Burn: <span id="dailyBurnRate"></span>';
                dailyBurnEl = document.getElementById("dailyBurnRate");
            }
        }
        if (dailyBurnEl) dailyBurnEl.textContent = `${formatCurrency(dailyBurn)} / day`;
        const forecastEl = document.getElementById("monthForecast");
        if (forecastEl) {
            forecastEl.textContent = `Projected: ${formatCurrency(projectedSpent)}`;
            forecastEl.title = upcomingSubsTotal > 0
                ? `Forecast for this month, including ${formatCurrency(upcomingSubsTotal)} of subscription charges still due (${monthPlan.upcomingCount})`
                : "Forward-looking forecast based on your spending rhythm";
        }

        // Top Category: Scoped to the current month to align with monthly burn and forecast
        const catMap = {};
        const catSource = currentMonthExpenses.length > 0 ? currentMonthExpenses : expenses;
        catSource.forEach(e => {
            const cat = e.categoryName || 'Other';
            catMap[cat] = (catMap[cat] || 0) + Number(e.amount || 0);
        });

        let topCat = 'None';
        let maxAmt = 0;
        Object.entries(catMap).forEach(([cat, amt]) => {
            if (amt > maxAmt) {
                maxAmt = amt;
                topCat = cat;
            }
        });

        const topCatNameEl = document.getElementById("topCategoryName");
        if (topCatNameEl) topCatNameEl.textContent = topCat;
        const topCatAmtEl = document.getElementById("topCategoryAmount");
        if (topCatAmtEl) topCatAmtEl.textContent = `${formatCurrency(maxAmt)} spent`;

        // Subscriptions card: every plan normalised to a monthly run-rate (weekly, yearly and custom included).
        {
            const subsBadge = document.getElementById("subsCountBadge");
            const subsTotal = document.getElementById("subsMonthlyTotal");
            if (subsFetchFailed) {
                if (subsBadge) subsBadge.textContent = "0 Active";
                if (subsTotal) subsTotal.textContent = `${formatCurrency(0)} / mo`;
            } else {
                const monthlyTotal = subsList.reduce((acc, s) => acc + (window.MoneyFlow
                    ? window.MoneyFlow.toMonthlyRate(s.amount, s.frequency, s.intervalDays)
                    : Number(s.amount || 0)), 0);
                if (subsBadge) subsBadge.textContent = `${subsList.length} Active`;
                if (subsTotal) animateNumber(subsTotal, monthlyTotal, true, false, " / mo");
            }
        }

        // Safe-to-Spend Allowance Calculation
        try {
            const safeDailyEl = document.getElementById("safeDailySpend");
            const safeBadge = document.getElementById("safeDailySpendBadge");

            if (expenses.length === 0 && (!incomes || incomes.length === 0)) {
                if (safeDailyEl) safeDailyEl.textContent = "--";
                if (safeBadge) {
                    safeBadge.className = "status-badge badge-neutral";
                    safeBadge.title = "No data available";
                }
            } else {
                const daysLeftInMonth = Math.max(1, daysInMonth - currentDay + 1);
                let monthlyBudgetLimit = 0;
                try {
                    const cachedBudgets = (window.DashboardData && typeof window.DashboardData.getCachedBudgets === 'function')
                        ? window.DashboardData.getCachedBudgets()
                        : [];
                    if (Array.isArray(cachedBudgets) && cachedBudgets.length) {
                        monthlyBudgetLimit = cachedBudgets.reduce((sum, b) => sum + Number(b.limit || 0), 0);
                    }
                } catch (err) { console.debug("[Metrics] Budget limit sum fallback:", err.message); }

                let safeDaily = 0;
                if (monthlyBudgetLimit > 0) {
                    const budgetRemaining = Math.max(0, monthlyBudgetLimit - currentMonthSpent - upcomingSubsTotal);
                    safeDaily = budgetRemaining / daysLeftInMonth;
                } else {
                    const currentMonthIncomes = Array.isArray(incomes) ? incomes.filter(i => {
                        const d = safeLocalDate(i.incomeDate || i.date);
                        return !isNaN(d.getTime()) && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
                    }) : [];
                    const currentMonthIncome = currentMonthIncomes.reduce((acc, curr) => acc + Number(curr.amount || 0), 0);
                    if (currentMonthIncome > 0) {
                        const incomeRemaining = Math.max(0, currentMonthIncome - currentMonthSpent - upcomingSubsTotal);
                        safeDaily = incomeRemaining / daysLeftInMonth;
                    } else {
                        safeDaily = Math.max(0, dailyBurn * 0.85);
                    }
                }

                if (safeDailyEl) {
                    safeDailyEl.textContent = formatCurrency(safeDaily);
                }
                if (safeBadge) {
                    if (safeDaily <= 0) {
                        safeBadge.className = "status-badge badge-danger";
                        safeBadge.title = `Monthly budget exhausted! ${formatCurrency(0)} safe allowance`;
                    } else if (safeDaily < dailyBurn) {
                        safeBadge.className = "status-badge badge-warning";
                        safeBadge.title = "Pacing high - lower daily spend recommended";
                    } else {
                        safeBadge.className = "status-badge badge-success";
                        safeBadge.title = "Healthy pace - safe daily spending allowance";
                    }
                }
            }
        } catch (e) {
            console.warn("Safe-to-spend calculation error:", e);
        }

        // No-Spend Day Streak Calculation & Calendar Milestones
        try {
            const streakCountEl = document.getElementById("noSpendStreakCount");
            const streakBadge = document.getElementById("noSpendStreakBadge");

            if (!expenses || expenses.length === 0) {
                if (streakCountEl) streakCountEl.textContent = "--";
                if (streakBadge) {
                    streakBadge.title = "No transactions recorded yet";
                    streakBadge.className = "status-badge badge-neutral badge-streak-pill";
                }
                return;
            }

            const spendByDate = new Map();
            expenses.forEach(e => {
                if (!e.expenseDate) return;
                const dStr = typeof e.expenseDate === 'string' ? e.expenseDate.split('T')[0] : '';
                if (dStr) {
                    spendByDate.set(dStr, (spendByDate.get(dStr) || 0) + Number(e.amount || 0));
                }
            });

            const formatDateStr = (d) => {
                const yr = d.getFullYear();
                const mo = String(d.getMonth() + 1).padStart(2, '0');
                const da = String(d.getDate()).padStart(2, '0');
                return `${yr}-${mo}-${da}`;
            };

            let streak = 0;
            const checkDate = new Date();
            const todayStr = formatDateStr(checkDate);
            const todaySpend = spendByDate.get(todayStr) || 0;

            if (todaySpend === 0) {
                streak = 1;
                checkDate.setDate(checkDate.getDate() - 1);
            } else {
                checkDate.setDate(checkDate.getDate() - 1);
            }

            for (let i = 0; i < 365; i++) {
                const dStr = formatDateStr(checkDate);
                const spend = spendByDate.get(dStr) || 0;
                if (spend === 0) {
                    streak++;
                    checkDate.setDate(checkDate.getDate() - 1);
                } else {
                    break;
                }
            }

            if (streakCountEl) {
                streakCountEl.textContent = `${streak}d`;
            }
            if (streakBadge) {
                streakBadge.className = "status-badge badge-warning badge-streak-pill";
                streakBadge.title = `${streak} consecutive day${streak === 1 ? '' : 's'} with ${formatCurrency(0)} recorded non-recurring expenses`;
            }

            const noSpendSet = new Set();
            const calIterDate = new Date();
            for (let i = 0; i < 90; i++) {
                const dStr = formatDateStr(calIterDate);
                if ((spendByDate.get(dStr) || 0) === 0) {
                    noSpendSet.add(dStr);
                }
                calIterDate.setDate(calIterDate.getDate() - 1);
            }
            window.__noSpendDatesSet = noSpendSet;
        } catch (e) {
            console.warn("No-spend streak error:", e);
        }
    }

    window.DashboardMetrics = Object.freeze({
        updateProMetrics
    });
    window.updateProMetrics = updateProMetrics;
})();
