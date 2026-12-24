const userId = localStorage.getItem("userId");
const userName = localStorage.getItem("userName") || "User";

if (!userId) {
    window.location.href = "index.html";
    throw new Error("Redirecting to login: missing auth session");
}

// UI Setup (guarded against missing elements)
const topBarP = document.querySelector(".top-bar p");
if (topBarP) topBarP.textContent = `Welcome back, ${userName}`;
function resolveAvatarUrl(photoUrl) {
    if (!photoUrl) return "";
    const clean = String(photoUrl).trim();
    if (!clean) return "";
    if (/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(clean)) return clean;
    if (/^https?:\/\//i.test(clean)) {
        try {
            const external = new URL(clean);
            if (external.protocol === "https:") return external.href;
            const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(external.hostname.toLowerCase());
            return localHost ? external.href : "";
        } catch {
            return "";
        }
    }
    const base = (window.API_BASE_URL || "").replace(/\/api\/?$/, "");
    const path = clean.startsWith("/") ? clean : "/" + clean;
    try {
        const resolved = new URL(path, base || window.location.origin);
        if (resolved.protocol === "https:") return resolved.href;
        const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(resolved.hostname.toLowerCase());
        return resolved.protocol === "http:" && localHost ? resolved.href : "";
    } catch {
        return "";
    }
}

function renderAvatarContent(container, name, photoUrl, imageClass) {
    const initial = Array.from(String(name || "U").trim())[0]?.toLocaleUpperCase() || "U";
    const photo = resolveAvatarUrl(photoUrl);
    container.replaceChildren();
    if (!photo) {
        container.textContent = initial;
        return false;
    }

    const image = document.createElement("img");
    image.src = photo;
    image.alt = initial;
    image.className = imageClass;
    image.addEventListener("error", () => {
        container.textContent = initial;
    }, { once: true });
    container.append(image);
    return true;
}

function renderDashboardAvatar(name, photoUrl) {
    const avatarEl = document.querySelector(".avatar");
    if (!avatarEl) return;
    const rawPhoto = photoUrl !== undefined ? photoUrl : localStorage.getItem("userProfilePicture");
    renderAvatarContent(avatarEl, name, rawPhoto, "avatar-img");
}
renderDashboardAvatar(userName, localStorage.getItem("userProfilePicture"));
function checkAdminLink() {
    const role = localStorage.getItem("userRole");
    const link = document.getElementById("adminConsoleMenuLink");
    if (!link) return;
    if (role === "ROLE_ADMIN" || role === "ROLE_SUPER_ADMIN") {
        link.style.display = "flex";
    } else {
        link.style.display = "none";
    }
}
checkAdminLink();
if (userId && typeof apiRequest === "function") {
    apiRequest(`/users/${userId}`).then(profile => {
        if (profile?.profilePictureUrl) {
            localStorage.setItem("userProfilePicture", profile.profilePictureUrl);
            renderDashboardAvatar(profile.name || userName, profile.profilePictureUrl);
        }
        localStorage.setItem("userRole", profile?.role || "ROLE_USER");
        checkAdminLink();
    }).catch(() => {});

    let lastDashSessionCheckAt = Date.now();
    const verifyDashSessionOnResume = () => {
        if (document.hidden || Date.now() - lastDashSessionCheckAt < 30000) return;
        lastDashSessionCheckAt = Date.now();
        apiRequest("/auth/session", { skipCache: true, retry: false }).catch(() => {});
    };
    document.addEventListener("visibilitychange", verifyDashSessionOnResume);
    window.addEventListener("focus", verifyDashSessionOnResume);
}

// Shared dashboard utilities are loaded from js/modules/dashboard-utils.js.
const { getLocalDateString, parseLocalDate, escapeHtml, jsAttrEscape, formatCurrency, formatDate, getCategoryColor, getCategoryEmoji, debounce } = window.DashboardUtils;
const elements = window.DashboardDom.elements;
const { animateNumber, animatePercent, celebrateSuccess, updateStats } = window.DashboardEffects;

// Global State
let allExpenses = [];
Object.defineProperty(window, 'allExpenses', {
    configurable: true,
    get: () => allExpenses,
    set: (v) => {
        allExpenses = v;
        if (window.LoansManager && typeof window.LoansManager.populateExpenseDropdown === 'function') {
            window.LoansManager.populateExpenseDropdown();
        }
    }
});
let allCategories = [];
let userOnlyCategories = []; // subset of allCategories actually deletable (excludes global/seeded ones)
let allIncomes = [];
let allSavingsGoals = [];
let cachedBudgets = [];
let currentIncomeFilter = 'all'; // 'all', 'recurring', 'one-time'
Object.defineProperty(window, 'allCategories', {
    configurable: true,
    get: () => allCategories,
    set: (v) => { allCategories = Array.isArray(v) ? v : []; }
});
Object.defineProperty(window, 'allIncomes', {
    configurable: true,
    get: () => allIncomes,
    set: (v) => { allIncomes = Array.isArray(v) ? v : []; }
});
Object.defineProperty(window, 'allSavingsGoals', {
    configurable: true,
    get: () => allSavingsGoals,
    set: (v) => { allSavingsGoals = Array.isArray(v) ? v : []; }
});
Object.defineProperty(window, 'cachedSavingsGoals', {
    configurable: true,
    get: () => allSavingsGoals,
    set: (v) => { allSavingsGoals = Array.isArray(v) ? v : []; }
});
Object.defineProperty(window, 'cachedBudgets', {
    configurable: true,
    get: () => cachedBudgets,
    set: (v) => { cachedBudgets = v; }
});
const updateProMetrics = window.DashboardMetrics.updateProMetrics;



// Immediate synchronization of metric cards with active currency

// --- 1. INITIALIZATION ---

const dashboardDataController = window.DashboardData.createController({
    getState: () => ({
        allExpenses,
        allCategories,
        allIncomes,
        allSavingsGoals,
        userOnlyCategories
    }),
    setState: (next) => {
        if (Object.prototype.hasOwnProperty.call(next, "allExpenses")) allExpenses = next.allExpenses;
        if (Object.prototype.hasOwnProperty.call(next, "allCategories")) allCategories = next.allCategories;
        if (Object.prototype.hasOwnProperty.call(next, "allIncomes")) allIncomes = next.allIncomes;
        if (Object.prototype.hasOwnProperty.call(next, "allSavingsGoals")) allSavingsGoals = next.allSavingsGoals;
        if (Object.prototype.hasOwnProperty.call(next, "userOnlyCategories")) userOnlyCategories = next.userOnlyCategories;
    },
    getUserId: () => userId,
    apiRequest,
    getCacheKey: window.getCacheKey,
    loadExpenseCache: window.loadExpenseCache,
    saveExpenseCache: window.saveExpenseCache,
    showSkeletonLoading: window.DashboardDom.showSkeletonLoading,
    renderCategoryData: (categories, expenses) => {
        populateCategoryDropdown(categories);
        populateFilterDropdowns(categories, expenses);
        renderCategoryPills(categories);
        applyFilters();
    },
    renderIncomes,
    renderSavingsGoals,
    updateCashFlowMetrics,
    renderFinancialData: (expenses) => {
        loadBudgets();
        updateProMetrics(expenses, allIncomes);
    },
    showToast,
    clearApiCache: window.clearApiCache
});

const renderDashboardData = dashboardDataController.renderDashboardData;
const loadDashboard = dashboardDataController.loadDashboard;
window.renderDashboardData = renderDashboardData;
window.loadDashboard = loadDashboard;

// --- PRO METRICS CALCULATION ---


/**
 * Computes and renders real-time financial insights into the Smart Intelligence panel.
 */
function renderFinancialInsights(expenses, incomes = allIncomes, goals = allSavingsGoals) {
    // The filter controller passes the already-filtered incomes alongside the
    // filtered expenses. Defaulting (instead of ignoring the parameters) keeps
    // single-argument callers working while stopping a month/year filter from
    // pairing filtered outflow with all-time inflow.
    return window.DashboardInsights.renderFinancialInsights(expenses, incomes, goals);
}

window.renderFinancialInsights = renderFinancialInsights;

// --- 2. BUDGET LOGIC ---
const dashboardBudgetController = window.DashboardBudget.createController({
    elements,
    userId,
    apiRequest,
    getCategoryColor,
    getCategoryEmoji,
    escapeHtml,
    jsAttrEscape,
    formatCurrency,
    renderBudgetVsActualChart,
    renderFinancialInsights,
    showToast,
    appConfirm: window.appConfirm,
    openModal,
    closeModal,
    getExpenses: () => allExpenses,
    getCachedBudgets: () => cachedBudgets,
    setCachedBudgets: (next) => {
        cachedBudgets = Array.isArray(next) ? next : [];
    }
});

const loadBudgets = dashboardBudgetController.loadBudgets;
window.loadBudgets = loadBudgets;
window.deleteBudgetLimit = dashboardBudgetController.deleteBudgetLimit;

const setBudgetModal = document.getElementById("budgetModal");
const setBudgetForm = document.getElementById("addBudgetForm");
const budgetCategorySelect = document.getElementById("budgetCategorySelect");
const budgetPeriod = document.getElementById("budgetPeriod");
const customBudgetDates = document.getElementById("customBudgetDates");

function syncBudgetPeriodVisibility() {
    if (!customBudgetDates || !budgetPeriod) return;
    const isCustom = budgetPeriod.value === "CUSTOM";
    customBudgetDates.hidden = !isCustom;
    customBudgetDates.classList.toggle("d-none", !isCustom);
    customBudgetDates.style.display = isCustom ? "block" : "none";
}

elements.addBudgetBtn.addEventListener("click", () => {
    budgetCategorySelect.innerHTML = allCategories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
    if (window.syncCustomSelect) window.syncCustomSelect(budgetCategorySelect);
    setBudgetForm.reset();
    if (budgetPeriod) {
        budgetPeriod.value = "MONTHLY";
        if (window.syncCustomSelect) window.syncCustomSelect(budgetPeriod);
    }
    syncBudgetPeriodVisibility();
    const daysEl = document.getElementById("budgetIntervalDays");
    if (daysEl) daysEl.value = 30;
    openModal(setBudgetModal);
});

// Edit Budget — pre-fill the budget modal with existing values and re-open it
window.openEditBudget = (budgetId, categoryId, categoryName, limit, period, startDate, endDate, intervalDays = 30) => {
    // Rebuild category list with the target selected
    budgetCategorySelect.innerHTML = allCategories.map(c =>
        `<option value="${c.id}"${c.id === categoryId ? ' selected' : ''}>${escapeHtml(c.name)}</option>`
    ).join("");
    if (window.syncCustomSelect) window.syncCustomSelect(budgetCategorySelect);

    // Pre-fill limit, period, interval days and dates
    const limitInput = document.getElementById("budgetLimit") || document.getElementById("budgetLimitAmount");
    if (limitInput) limitInput.value = limit;
    if (budgetPeriod) {
        budgetPeriod.value = period || "MONTHLY";
        if (window.syncCustomSelect) window.syncCustomSelect(budgetPeriod);
        syncBudgetPeriodVisibility();
    }
    const daysEl  = document.getElementById("budgetIntervalDays");
    if (daysEl) daysEl.value = intervalDays || 30;
    const startEl = document.getElementById("budgetStartDate");
    const endEl   = document.getElementById("budgetEndDate");
    if (startEl) startEl.value = startDate || "";
    if (endEl)   endEl.value   = endDate   || "";

    openModal(setBudgetModal);
};

document.getElementById("closeBudgetModalBtn")?.addEventListener("click", () => {
    closeModal(setBudgetModal);
});
setBudgetModal?.addEventListener("click", (e) => {
    if (e.target === setBudgetModal) closeModal(setBudgetModal);
});

budgetPeriod?.addEventListener("change", syncBudgetPeriodVisibility);

setBudgetForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = setBudgetForm.querySelector('button[type="submit"]');
    if (submitBtn.disabled) return; // a submission is already in flight

    const catId = Number.parseInt(budgetCategorySelect.value);
    const limit = Number.parseFloat((document.getElementById("budgetLimit") || document.getElementById("budgetLimitAmount")).value);
    const period = budgetPeriod.value;
    const intervalDays = period === "CUSTOM" ? (Number.parseInt(document.getElementById("budgetIntervalDays")?.value) || 30) : null;
    const startDate = document.getElementById("budgetStartDate").value || null;
    const endDate = document.getElementById("budgetEndDate").value || null;

    if (Number.isNaN(limit) || limit <= 0) return showToast("Limit amount must be greater than 0", "error");

    submitBtn.disabled = true;
    try {
        await apiRequest(`/expenses/budget/user/${userId}`, {
            method: "POST",
            body: JSON.stringify({
                categoryId: catId,
                limitAmount: limit,
                period: period,
                intervalDays: intervalDays,
                startDate: startDate,
                endDate: endDate
            })
        });
        showToast("Budget limit saved.", "success");
        // Same fix as the expense form: go through closeModal() so
        // body's scroll-lock class actually gets cleared.
        closeModal(setBudgetModal);
        loadBudgets();
    } catch (err) {
        showToast(err.message, "error");
    } finally {
        submitBtn.disabled = false;
    }
});


// --- 3. CHARTS ---


/**
 * Renders a horizontal 2-segment bar comparing total recurring (subscription)
 * spend against total one-time spend — answers "how much of my spending is
 * actually locked in vs. discretionary," which neither the category pie nor
 * the daily trend line can show, since both mix the two together.
 */

/**
 * Renders a bar chart of total spend grouped by day of the week — a
 * behavioral insight none of the other charts surface: WHEN spending
 * happens, not just how much or on what. Reveals patterns like weekend
 * overspending that a category or time-trend view can't show on its own.
 */

/**
 * Renders a grouped bar chart comparing each budgeted category's limit
 * against what was actually spent — the one chart on this dashboard that
 * answers "am I on track," not just "where did money go." Bars for
 * categories currently over budget render in the danger color so overages
 * are visible at a glance without reading numbers.
 */








// --- 4. FILTERING ---
const dashboardFilterController = window.DashboardFilters.createController({
    elements,
    getExpenses: () => allExpenses,
    getIncomes: () => allIncomes,
    getSavingsGoals: () => allSavingsGoals,
    parseLocalDate,
    getLocalDateString,
    debounce,
    showToast,
    updateStats,
    updateCashFlowMetrics,
    renderPieChart,
    renderList,
    renderTrendChart,
    renderRecurringSplitChart,
    renderDayOfWeekChart,
    renderFinancialInsights,
    syncCategoryPillSelection,
    applyIncomeFilters: () => typeof applyIncomeFilters === "function" && applyIncomeFilters()
});

const applyFilters = dashboardFilterController.applyFilters;
window.applyFilters = applyFilters;
dashboardFilterController.wireControls();





/** Small non-cryptographic string hash, used only to tell whether the list markup changed. */
function hashString(text) {
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
}

function renderList(expenses) {
    updateStreamBadges();
    if (expenses.length === 0) {
        delete elements.expenseList.dataset.renderedHtml;
        elements.expenseList.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="opacity-85"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg></div>
                <div class="empty-state-title">No transactions yet</div>
                <div class="empty-state-sub">Click <strong>Record Expense</strong> above to add your first transaction and start tracking your finances.</div>
            </div>`;
        return;
    }
    const anomalySet = new Set();
    if (expenses.length >= 3) {
        const amounts = expenses.map(e => Number(e.amount || 0));
        const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
        const variance = amounts.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (amounts.length - 1);
        const stdev = Math.sqrt(variance);
        const threshold = mean + 2 * stdev;
        expenses.forEach(e => {
            if (Number(e.amount || 0) > threshold && Number(e.amount || 0) > 80) {
                anomalySet.add(e.id);
            }
        });
    }

    const listHtml = expenses.map((exp, idx) => {
        const catColor = getCategoryColor(exp.categoryName);
        const catName = exp.categoryName || 'General';
        const isRecurring = exp.recurring || exp.isRecurring;
        const isAnomaly = anomalySet.has(exp.id);
        const delay = Math.min(idx * 0.04, 0.4);
        return `
        <div class="expense-item" data-delay="${delay}">
            <div class="expense-emoji-box" data-bg="${catColor.bg}" data-color="${catColor.color}">
                ${getCategoryEmoji(catName)}
            </div>
            <div class="expense-info">
                <h4 class="expense-title">${escapeHtml(exp.description || "")}</h4>
                <div class="expense-meta">
                    <span>${formatDate(exp.expenseDate)}</span>
                    <span class="cat-chip" data-cat-bg="${catColor.bg}" data-cat-color="${catColor.color}">${escapeHtml(catName)}</span>
                    ${isAnomaly ? '<span class="anomaly-tag" title="Statistical Surge (>2σ): Significantly higher than normal for this category"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>SURGE (>2σ)</span>' : ''}
                    ${isRecurring ? '<span class="recurring-tag"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>RECURRING</span>' : ''}
                </div>
            </div>
            <div class="expense-actions-col">
                <div class="expense-amount">${formatCurrency(exp.amount)}</div>
                <div class="expense-item-actions">
                    <button type="button" class="btn-text-icon btn-split-loan" data-action="split" data-id="${exp.id}" data-desc="${escapeHtml(exp.description || '')}" data-amount="${exp.amount}" data-date="${exp.expenseDate}" title="Split / Link to Peer Loan">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M8 21H3v-5"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>
                        <span>Split</span>
                    </button>
                    <button type="button" class="btn-edit" data-action="edit" data-id="${exp.id}" title="Edit Expense">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    </button>
                    <button type="button" class="btn-delete" data-action="delete" data-id="${exp.id}" title="Delete Expense">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
            </div>
        </div>`;
    }).join("");
    // Same markup as last time (a refresh or a repeated applyFilters) means the DOM is already right.
    // Rebuilding it would throw away every row and replay the entry animation on all of them.
    const list = elements.expenseList;
    if (list.dataset.renderedHtml === String(listHtml.length) + ":" + hashString(listHtml) &&
        list.children.length === expenses.length) {
        return;
    }
    const wasEmpty = list.children.length === 0 || !!list.querySelector('.empty-state');
    list.innerHTML = listHtml;
    list.dataset.renderedHtml = String(listHtml.length) + ":" + hashString(listHtml);
    // Only a first paint of the list animates in; later rebuilds (a filter change) appear at once.
    list.classList.toggle('no-enter-anim', !wasEmpty);
    elements.expenseList.querySelectorAll('.expense-item[data-delay]').forEach(el => {
        el.style.animationDelay = `${el.dataset.delay}s`;
    });
    elements.expenseList.querySelectorAll('.expense-emoji-box[data-bg]').forEach(el => {
        el.style.background = el.dataset.bg;
        if (el.dataset.color) el.style.color = el.dataset.color;
    });
    elements.expenseList.querySelectorAll('.cat-chip[data-cat-bg]').forEach(el => {
        el.style.background = el.dataset.catBg;
        el.style.color = el.dataset.catColor;
        el.style.borderColor = `${el.dataset.catColor}30`;
    });
}
window.renderList = renderList;
window.renderExpenses = renderList;

function populateCategoryDropdown(categories) {
    if (!categories || categories.length === 0) {
        elements.categorySelect.innerHTML = '<option value="" disabled selected>No categories found</option>';
        return;
    }
    const opts = categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    elements.categorySelect.innerHTML = '<option value="" disabled selected>Select a category</option>' + opts;
    if (window.syncCustomSelect) window.syncCustomSelect(elements.categorySelect);
}

function populateFilterDropdowns(categories, expenses) {
    if (categories && categories.length > 0) {
        const currentVal = elements.filterCategory ? elements.filterCategory.value : "all";
        const catOpts = categories.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
        elements.filterCategory.innerHTML = '<option value="all">All Categories</option>' + catOpts;
        if (window.syncCustomSelect) window.syncCustomSelect(elements.filterCategory);
        if (categories.some(c => c.name === currentVal)) {
            elements.filterCategory.value = currentVal;
        } else {
            elements.filterCategory.value = "all";
        }
    }

    if (expenses && expenses.length > 0) {
        const parseDate = window.DashboardUtils?.parseLocalDate || ((v) => new Date(v));
        const years = [...new Set(expenses.map(e => parseDate(e.expenseDate).getFullYear()).filter(y => Number.isFinite(y)))].sort((a, b) => b - a);
        const yearOpts = years.map(y => `<option value="${y}">${y}</option>`).join('');
        elements.filterYear.innerHTML = '<option value="all">All Years</option>' + yearOpts;
        if (window.syncCustomSelect) window.syncCustomSelect(elements.filterYear);
    }
}

function renderCategoryPills(categories) {
    const pillsBar = document.getElementById("categoryPillsBar");
    if (!pillsBar) return;

    const currentSelectedCat = (elements.filterCategory && elements.filterCategory.value) ? elements.filterCategory.value : "all";

    const allChip = `<button class="pill-chip ${currentSelectedCat === 'all' ? 'active' : ''}" data-category="all">All Transactions</button>`;

    const catChips = (categories || []).map(cat => {
        const icon = getCategoryEmoji(cat.name);
        const isActive = currentSelectedCat.toLowerCase() === cat.name.toLowerCase();
        return `<button class="pill-chip ${isActive ? 'active' : ''}" data-category="${escapeHtml(cat.name)}">${icon} ${escapeHtml(cat.name)}</button>`;
    }).join("");

    pillsBar.innerHTML = allChip + catChips;
    if (typeof bindCategoryPillsScrollCues === "function") bindCategoryPillsScrollCues();

    pillsBar.querySelectorAll(".pill-chip").forEach(chip => {
        chip.addEventListener("click", () => {
            pillsBar.querySelectorAll(".pill-chip").forEach(c => c.classList.remove("active"));
            chip.classList.add("active");
            const category = chip.getAttribute("data-category");
            if (elements.filterCategory) {
                elements.filterCategory.value = category;
                applyFilters();
            }
        });
    });
}

function syncCategoryPillSelection(selectedCatName) {
    const pillsBar = document.getElementById("categoryPillsBar");
    if (!pillsBar) return;
    pillsBar.querySelectorAll(".pill-chip").forEach(chip => {
        const chipCat = chip.getAttribute("data-category");
        if (!selectedCatName || selectedCatName === "all") {
            chip.classList.toggle("active", chipCat === "all");
        } else {
            chip.classList.toggle("active", chipCat.toLowerCase() === selectedCatName.toLowerCase());
        }
    });
}


// --- 6. ACTIONS (Forms & Buttons) ---

// Handle Add/Edit Form Submit
elements.addForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = elements.addForm.querySelector('button[type="submit"]');
    if (submitBtn.disabled) return; // a submission is already in flight

    const id = document.getElementById("expenseId").value;
    const isRecurring = elements.isRecurring.checked;

    const amountVal = Number.parseFloat(document.getElementById("amount").value);
    const dateVal = document.getElementById("date").value;

    if (Number.isNaN(amountVal) || amountVal <= 0) return showToast("Amount must be a positive number.", "error");
    if (!dateVal) return showToast("Please select a valid date.", "error");

    const expenseData = {
        description: document.getElementById("desc").value,
        amount: amountVal,
        expenseDate: dateVal,
        categoryId: Number.parseInt(elements.categorySelect.value)
    };
    if (isRecurring) {
        expenseData.frequency = elements.recurringFrequency.value;
        if (expenseData.frequency === "CUSTOM") {
            const intervalDays = Number(elements.recurringIntervalDays.value);
            if (!Number.isInteger(intervalDays) || intervalDays < 1) {
                return showToast("Custom intervals must be at least one day.", "error");
            }
            expenseData.intervalDays = intervalDays;
        }
    }

    submitBtn.disabled = true;
    try {
        let savedExpense = null;
        if (id) {
            savedExpense = await apiRequest(`/expenses/${id}/user/${userId}`, { method: "PUT", body: JSON.stringify(expenseData) });
            showToast("Expense updated.", "success");
        } else if (isRecurring) {
            savedExpense = await apiRequest(`/expenses/recurring/user/${userId}`, { method: "POST", body: JSON.stringify(expenseData) });
            showToast("Recurring expense created.", "success");
        } else {
            savedExpense = await apiRequest(`/expenses/user/${userId}`, { method: "POST", body: JSON.stringify(expenseData) });
            celebrateSuccess(e.clientX, e.clientY);
            showToast("Expense added.", "success");
        }

        // Confirm every NEW debit with its amount (edits do not notify).
        if (!id) {
            const category = (allCategories || []).find(c => String(c.id) === String(expenseData.categoryId));
            window.DashboardNotifications?.notifyTransactionRecorded({
                kind: "DEBIT",
                amount: expenseData.amount,
                label: category ? category.name : "Expense",
                detail: expenseData.description
            });
        }

        if (window.DashboardML && typeof window.DashboardML.onExpenseSaved === "function") {
            window.DashboardML.onExpenseSaved(savedExpense || { id: id, ...expenseData }, expenseData);
        }

        // Was elements.modal.classList.remove("active") directly, which
        // skips closeModal()'s cleanup of document.body's "modal-open"
        // class (added by openModal() to lock background scroll while
        // the modal is up). Every other close path in this file — the
        // X button, clicking the overlay, Escape — goes through
        // closeModal() and was fine; this success path was the one
        // exception, so submitting the form left the page unscrollable
        // until a full refresh reset body's class list.
        closeModal(elements.modal);
        elements.addForm.reset();
        loadDashboard(true);
    } catch (err) {
        showToast(err.message, "error");
    } finally {
        submitBtn.disabled = false;
    }
});

function setExpenseModalLabels(titleText, submitText) {
    const titleTextEl = document.getElementById("expenseModalTitleText");
    if (titleTextEl) {
        titleTextEl.textContent = titleText;
    } else {
        const titleEl = document.getElementById("expenseModalTitle") || document.querySelector("#expenseModal .modal h3");
        if (titleEl) {
            const firstText = Array.from(titleEl.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0);
            if (firstText) {
                firstText.textContent = `${titleText} `;
            } else {
                titleEl.textContent = titleText;
            }
        }
    }
    const submitBtn = document.getElementById("saveExpenseSubmitBtn") || document.querySelector("#expenseModal button[type='submit']");
    if (submitBtn) submitBtn.textContent = submitText;
}

window.editExpense = (id) => {
    if (window.event) window.event.__handled = true;
    if (window.DashboardML && typeof window.DashboardML.resetActiveSession === "function") {
        window.DashboardML.resetActiveSession();
    }
    const expense = allExpenses.find(e => e.id === id);
    if (!expense) return;

    document.getElementById("expenseId").value = expense.id;
    document.getElementById("desc").value = expense.description;
    document.getElementById("amount").value = expense.amount;
    document.getElementById("date").value = expense.expenseDate;
    elements.categorySelect.value = expense.categoryId;

    elements.isRecurring.parentElement.style.display = "none";
    elements.recurringOptions.hidden = true;
    setExpenseModalLabels("Edit Expense", "Update Expense");
    openModal(elements.modal);
};

window.deleteExpense = async (id, event) => {
    if (event) event.__handled = true;
    if (window.event) window.event.__handled = true;
    if (!(await window.appConfirm("Delete this expense?"))) return;
    try {
        await apiRequest(`/expenses/${id}/user/${userId}`, { method: 'DELETE' });
        showToast("Expense deleted.", "success");
        loadDashboard(true);
    } catch (err) {
        showToast(err.message, "error");
        const btn = event?.target?.closest(".btn-delete");
        if (btn) {
            btn.classList.add("shake");
            setTimeout(() => btn.classList.remove("shake"), 400);
        }
    }
};

// Container-level event delegation for expense ledger action buttons
if (elements.expenseList && !elements.expenseList.__ledgerDelegated) {
    elements.expenseList.__ledgerDelegated = true;
    elements.expenseList.addEventListener("click", (e) => {
        if (e.__handled || e.defaultPrevented) return;
        const btn = e.target.closest("button[data-action]");
        if (!btn || !elements.expenseList.contains(btn)) return;
        const action = btn.getAttribute("data-action");
        const id = Number(btn.getAttribute("data-id"));
        if (!id) return;

        if (action === "split") {
            const desc = btn.getAttribute("data-desc") || "";
            const amount = Number(btn.getAttribute("data-amount")) || 0;
            const date = btn.getAttribute("data-date") || "";
            if (window.LoansManager && typeof window.LoansManager.openWithExpense === "function") {
                window.LoansManager.openWithExpense(id, desc, amount, date);
            }
        } else if (action === "edit") {
            if (typeof window.editExpense === "function") {
                window.editExpense(id);
            }
        } else if (action === "delete") {
            if (typeof window.deleteExpense === "function") {
                window.deleteExpense(id, e);
            }
        }
    });
}

function syncRecurringIntervalVisibility() {
    if (elements.customIntervalWrap && elements.recurringFrequency) {
        const isCustom = (elements.recurringFrequency.value === "CUSTOM");
        elements.customIntervalWrap.hidden = !isCustom;
        elements.customIntervalWrap.style.display = isCustom ? "flex" : "none";
    }
}

function openNewExpenseModal() {
    if (window.DashboardML && typeof window.DashboardML.resetActiveSession === "function") {
        window.DashboardML.resetActiveSession();
    }
    if (elements.addForm) elements.addForm.reset();
    const idEl = document.getElementById("expenseId");
    if (idEl) idEl.value = "";
    const dateEl = document.getElementById("date");
    if (dateEl) dateEl.value = getLocalDateString();
    if (elements.isRecurring) {
        elements.isRecurring.checked = false;
        if (elements.isRecurring.parentElement) elements.isRecurring.parentElement.style.display = "flex";
    }
    if (elements.recurringOptions) {
        elements.recurringOptions.hidden = true;
        elements.recurringOptions.style.display = "none";
    }
    if (elements.recurringFrequency) elements.recurringFrequency.value = "MONTHLY";
    syncRecurringIntervalVisibility();
    setExpenseModalLabels("Record Expense", "Save Expense");
    openModal(elements.modal);
}
window.openNewExpenseModal = openNewExpenseModal;

// Modal Controls
document.getElementById("openModalBtn")?.addEventListener("click", openNewExpenseModal);
document.getElementById("addExpenseTableBtn")?.addEventListener("click", openNewExpenseModal);

document.getElementById("closeExpenseModalBtn")?.addEventListener("click", () => {
    closeModal(elements.modal);
    const idEl = document.getElementById("expenseId");
    if (idEl) idEl.value = "";
    setExpenseModalLabels("Record Expense", "Save Expense");
});

// Close expense modal when clicking the backdrop (outside the modal card)
elements.modal?.addEventListener("click", (e) => {
    if (e.target === elements.modal) closeModal(elements.modal);
});

// Close any open modal on Escape key
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        const calendarOpen = document.getElementById("customCalendarPicker")?.style.display === "block";
        if (calendarOpen || document.querySelector(".custom-select-wrapper.open, .command-palette-overlay.open")) {
            return;
        }
        document.querySelectorAll(".modal-overlay.active").forEach(m => closeModal(m));
    }
});

elements.isRecurring.addEventListener("change", () => {
    const isChecked = elements.isRecurring.checked;
    elements.recurringOptions.hidden = !isChecked;
    elements.recurringOptions.style.display = isChecked ? "flex" : "none";
    syncRecurringIntervalVisibility();
});
elements.recurringFrequency.addEventListener("change", () => {
    syncRecurringIntervalVisibility();
});

// Add Category
elements.addCategoryBtn.addEventListener("click", async () => {
    const name = await window.appPrompt("Enter new category name:");
    if (!name || !name.trim()) return;
    try {
        const newCat = await apiRequest(`/categories/user/${userId}`, { method: "POST", body: JSON.stringify({ name: name.trim() }) });
        allCategories.push(newCat);
        userOnlyCategories.push(newCat);
        populateCategoryDropdown(allCategories);
        populateFilterDropdowns(allCategories, allExpenses);
        renderCategoryPills(allCategories);
        elements.categorySelect.value = newCat.id;
        showToast(`Category "${newCat.name}" created!`, "success");
    } catch (error) { showToast(error.message, "error"); }
});

// --- MANAGE / DELETE CATEGORIES ---
const manageCategoriesModal = document.getElementById("manageCategoriesModal");

async function renderManageCategoriesList() {
    const listEl = document.getElementById("categoriesList") || document.getElementById("manageCategoriesList");
    if (!listEl) return;

    if (userOnlyCategories.length === 0) {
        listEl.innerHTML = `<p class="custom-cat-empty">You haven't created any custom categories yet.</p>`;
        return;
    }

    listEl.innerHTML = `<p class="custom-cat-checking">Checking usage...</p>`;

    // Determine usage: one-off expenses are already loaded client-side
    // (allExpenses); recurring subscriptions need a fresh fetch since they
    // aren't cached globally. The backend re-validates this on delete
    // regardless — this is purely to disable buttons proactively in the UI.
    let recurring = [];
    try {
        recurring = await apiRequest(`/expenses/recurring/user/${userId}`) || [];
    } catch {
        // If this fails, fall back to allowing the click and letting the
        // backend's authoritative check catch it.
    }

    const usedCategoryIds = new Set([
        ...allExpenses.map(e => e.categoryId),
        ...recurring.map(r => r.categoryId),
    ]);

    listEl.innerHTML = userOnlyCategories.map(cat => {
        const inUse = usedCategoryIds.has(cat.id);
        return `
            <div class="custom-cat-row">
                <span class="custom-cat-name">${escapeHtml(cat.name)}</span>
                <button type="button" class="btn-icon btn-delete-cat ${inUse ? 'cat-in-use' : 'cat-can-delete'}" data-delete-category="${cat.id}" data-category-name="${escapeHtml(cat.name)}"
                    ${inUse ? 'disabled title="This category is used by one or more expenses and can\'t be deleted"' : 'title="Delete category"'}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
            </div>`;
    }).join("");

    listEl.querySelectorAll("[data-delete-category]").forEach(btn => {
        btn.addEventListener("click", async () => {
            const catId = btn.getAttribute("data-delete-category");
            const catName = btn.getAttribute("data-category-name");
            if (!(await window.appConfirm(`Delete category "${catName}"? This can't be undone.`))) return;
            try {
                await apiRequest(`/categories/${catId}/user/${userId}`, { method: "DELETE" });
                allCategories = allCategories.filter(c => String(c.id) !== String(catId));
                userOnlyCategories = userOnlyCategories.filter(c => String(c.id) !== String(catId));
                populateCategoryDropdown(allCategories);
                populateFilterDropdowns(allCategories, allExpenses);
                renderCategoryPills(allCategories);
                showToast(`Category "${catName}" deleted.`, "success");
                await renderManageCategoriesList();
            } catch (error) {
                showToast(error.message, "error");
            }
        });
    });
}

document.getElementById("manageCategoriesBtn")?.addEventListener("click", () => {
    openModal(manageCategoriesModal);
    void renderManageCategoriesList();
});
document.getElementById("closeManageCategoriesModalBtn")?.addEventListener("click", () => {
    closeModal(manageCategoriesModal);
});
manageCategoriesModal?.addEventListener("click", (e) => {
    if (e.target === manageCategoriesModal) closeModal(manageCategoriesModal);
});

// Outflow Filters toggle
elements.toggleFiltersBtn?.addEventListener("click", () => {
    const expPanel = elements.filterPanel || document.getElementById("filterPanel");
    if (!expPanel) return;
    const isOpen = expPanel.classList.toggle("active");
    elements.toggleFiltersBtn.classList.toggle("active", isOpen);
});


// Theme Logic
const savedTheme = localStorage.getItem("theme") || "dark";
document.documentElement.setAttribute("data-theme", savedTheme);
document.body.setAttribute("data-theme", savedTheme);
if (typeof updateAllThemeIcons === "function") updateAllThemeIcons(savedTheme);

window.updateChartsTheme = updateChartsTheme;

// Smooth, instant theme updates for canvas-rendered charts with zero DOM repainting/re-filtering lag
document.addEventListener("themechange", () => {
    updateChartsTheme();
});

// Profile, Dynamic 50-Currency Custom Select & Export
const dashCurrWrapper = document.getElementById("dashCurrencyWrapper");
const dashCurrTrigger = document.getElementById("dashCurrencyTrigger");
const dashCurrLabel = document.getElementById("dashCurrencyLabel");
const currencySelector = document.getElementById("currencySelector");

function syncCurrencyDropdown(currCode) {
    if (typeof WORLD_CURRENCIES === "undefined") return;
    const activeCurr = currCode || (typeof getSelectedCurrency === "function" ? getSelectedCurrency() : "INR");
    const item = WORLD_CURRENCIES.find(c => c.code === activeCurr) || WORLD_CURRENCIES[0];
    if (currencySelector) currencySelector.value = item.code;
    if (dashCurrLabel && item) dashCurrLabel.textContent = `${item.flag} ${item.code} (${item.symbol})`;

    if (dashCurrWrapper) {
        const optionsList = dashCurrWrapper.querySelectorAll(".custom-option");
        optionsList.forEach(opt => {
            if (opt.getAttribute("data-value") === item.code) {
                opt.classList.add("selected");
            } else {
                opt.classList.remove("selected");
            }
        });
    }
}

if (dashCurrTrigger && dashCurrWrapper && typeof WORLD_CURRENCIES !== "undefined") {
    const optionsContainer = dashCurrWrapper.querySelector(".custom-select-options");
    const activeCurr = typeof getSelectedCurrency === "function" ? getSelectedCurrency() : "INR";
    if (currencySelector) currencySelector.value = activeCurr;

    optionsContainer.innerHTML = `
        <input type="text" class="custom-select-search" placeholder="Search 100+ currencies...">
        <div class="custom-options-list">
            ${getCurrenciesSortedByLikelihood().map(item => `
                <div class="custom-option ${item.code === activeCurr ? 'selected' : ''}" data-value="${item.code}" data-name="${item.name.toLowerCase()}" data-symbol="${item.symbol.toLowerCase()}">
                    <span><span class="custom-option-flag">${item.flag}</span> ${item.code} (${item.symbol}) — ${item.name}</span>
                </div>
            `).join('')}
        </div>
    `;

    const searchInput = optionsContainer.querySelector(".custom-select-search");
    const optionsList = optionsContainer.querySelectorAll(".custom-option");

    syncCurrencyDropdown(activeCurr);

    dashCurrTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        dashCurrWrapper.classList.toggle("open");
        if (dashCurrWrapper.classList.contains("open") && searchInput) {
            searchInput.focus();
        }
    });

    if (searchInput) {
        searchInput.addEventListener("input", () => {
            const q = searchInput.value.toLowerCase().trim();
            optionsList.forEach(opt => {
                const code = opt.getAttribute("data-value").toLowerCase();
                const name = opt.getAttribute("data-name");
                const symbol = opt.getAttribute("data-symbol");
                const match = code.includes(q) || name.includes(q) || symbol.includes(q);
                opt.style.display = match ? "flex" : "none";
            });
        });
        searchInput.addEventListener("click", e => e.stopPropagation());
    }

    optionsList.forEach(opt => {
        opt.addEventListener("click", (e) => {
            e.stopPropagation();
            const newCurr = opt.getAttribute("data-value");
            syncCurrencyDropdown(newCurr);
            dashCurrWrapper.classList.remove("open");

            localStorage.setItem("userCurrency", newCurr);
            if (typeof setCurrencySymbol === "function") setCurrencySymbol(newCurr);
            apiRequest(`/users/${userId}/currency`, { method: "PUT", body: JSON.stringify({ currency: newCurr }) })
                .then(() => {
                    showToast(`Currency updated to ${newCurr} (${getCurrencySymbol()})`, "success");
                })
                .catch(err => {
                    console.error("Failed to persist currency preference:", err);
                    showToast(`Failed to sync currency preference to server: ${err.message || "Network error"}`, "error");
                });
            refreshAllCurrencyDisplays();
        });
    });

    document.addEventListener("click", () => {
        dashCurrWrapper.classList.remove("open");
    });
}

function updateModalLabels() {
    const sym = typeof getCurrencySymbol === "function" ? getCurrencySymbol() : "$";
    document.querySelectorAll("label").forEach(lbl => {
        const text = lbl.textContent.trim();
        if (text.startsWith("Amount") || text === "Amount" || text.startsWith("Amount (")) {
            lbl.textContent = `Amount (${sym})`;
        } else if (text.includes("Monthly Limit")) {
            lbl.textContent = `Monthly Limit Amount (${sym})`;
        } else if (text.includes("Target Amount")) {
            lbl.textContent = `Target Amount (${sym})`;
        } else if (text.includes("Initial Saved Amount")) {
            lbl.textContent = `Initial Saved Amount (${sym})`;
        } else if (text.includes("Contribution Amount")) {
            lbl.textContent = `Contribution Amount (${sym})`;
        }
    });
}
updateModalLabels();

function refreshAllCurrencyDisplays() {
    updateModalLabels();
    initCurrencyPlaceholders();
    if (Array.isArray(allExpenses)) {
        updateProMetrics(allExpenses, allIncomes);
        applyFilters();
    }
    updateCashFlowMetrics(allExpenses || [], allIncomes || [], allSavingsGoals || []);
    if (Array.isArray(allIncomes)) {
        renderIncomes(allIncomes);
    }
    if (Array.isArray(allSavingsGoals)) {
        renderSavingsGoals(allSavingsGoals);
    }
    loadBudgets();
}

function toggleProfileMenu(forceState) {
    const isOpen = typeof forceState === "boolean" ? forceState : !elements.profileMenu.classList.contains("active");
    if (isOpen) {
        // Mutual exclusion: dismiss notification panel if open
        if (typeof window.DashboardInbox?.close === "function") {
            window.DashboardInbox.close();
        } else {
            const inboxPanel = document.getElementById("inboxPanel");
            if (inboxPanel && !inboxPanel.hidden) {
                inboxPanel.hidden = true;
                const inboxBell = document.getElementById("inboxBell");
                inboxBell?.setAttribute("aria-expanded", "false");
                inboxBell?.classList.remove("inbox-bell--open");
                const inboxContainer = document.getElementById("inbox");
                if (inboxContainer) inboxContainer.style.zIndex = "";
            }
        }
    }
    elements.profileMenu.classList.toggle("active", isOpen);
    elements.profileTrigger.classList.toggle("active", isOpen);
    elements.profileTrigger.setAttribute("aria-expanded", String(isOpen));
    elements.profileTrigger.style.zIndex = isOpen ? "1500" : "";
}
window.toggleProfileMenu = toggleProfileMenu;

elements.profileTrigger.addEventListener("click", (e) => {
    if (e.target.closest("#profileMenu")) return;
    toggleProfileMenu();
});
document.getElementById("closeProfileMenuBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    e.preventDefault();
    toggleProfileMenu(false);
});
elements.profileTrigger.addEventListener("keydown", (e) => {
    if (e.target.closest("#profileMenu")) return;
    // Was mouse-only: a div with a click listener and no keyboard handling
    // is invisible to keyboard-only and screen-reader users — there was no
    // way to open this menu without a pointer at all.
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault();
        toggleProfileMenu();
    } else if (e.key === "Escape") {
        toggleProfileMenu(false);
    }
});
document.addEventListener("click", (e) => { if (!elements.profileTrigger.contains(e.target) && !elements.profileMenu.contains(e.target)) toggleProfileMenu(false); });
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && elements.profileMenu.classList.contains("active")) {
        toggleProfileMenu(false);
        elements.profileTrigger.focus();
    }
});
// Note: logoutBtn is handled in biometrics.js (capture phase) to preserve theme/currency prefs.
// Do not re-bind here — duplicate handlers caused inconsistent wipe behavior.

const exportMonthlySummaryBtn = document.getElementById("exportMonthlySummaryBtn");
if (exportMonthlySummaryBtn) {
    exportMonthlySummaryBtn.addEventListener("click", (e) => {
        e.preventDefault();
        toggleProfileMenu(false);
        openMonthlyReportPeriodModal("export");
    });
}

const sendMonthlyReportBtn = document.getElementById("sendMonthlyReportBtn");
void (async () => {
    try {
        const authConfig = await apiRequest("/auth/config", { method: "GET" });
        const canEmailReports = Boolean(authConfig && (authConfig.mailEnabled ?? authConfig.emailVerificationEnabled));
        if (sendMonthlyReportBtn) {
            sendMonthlyReportBtn.hidden = !canEmailReports;
            sendMonthlyReportBtn.style.display = canEmailReports ? "block" : "none";
        }
        const periodEmailBtn = document.getElementById("periodEmailReportBtn");
        if (periodEmailBtn) {
            periodEmailBtn.style.display = canEmailReports ? "flex" : "none";
        }
        const previewEmailBtn = document.getElementById("emailReportBtn");
        if (previewEmailBtn) {
            previewEmailBtn.hidden = !canEmailReports;
        }
    } catch {
        // Ignore config lookup errors on legacy servers
    }
})();
if (sendMonthlyReportBtn) {

    sendMonthlyReportBtn.addEventListener("click", (e) => {
        e.preventDefault();
        toggleProfileMenu(false);
        openMonthlyReportPeriodModal("export");
    });
}

// Fetch and display server-side user profile (name + email)
void (async () => {
    try {
        const profile = await apiRequest(`/users/${userId}`);
        if (profile) {
            // Update name in localStorage and display if different
            if (profile.name) {
                localStorage.setItem("userName", profile.name);
            }
            if (profile.currency) {
                const prevCurr = localStorage.getItem("userCurrency");
                localStorage.setItem("userCurrency", profile.currency);
                if (typeof setCurrencySymbol === "function") {
                    setCurrencySymbol(profile.currency);
                }
                syncCurrencyDropdown(profile.currency);
                updateModalLabels();
                if (prevCurr !== profile.currency || !elements.totalAmount || elements.totalAmount.textContent.includes("—")) {
                    refreshAllCurrencyDisplays();
                }
            }
            // Inject email under the user name in the profile menu
            const profileMenu = elements.profileMenu;
            if (profileMenu && profile.email) {
                const emailEl = document.getElementById("profileEmail");
                if (emailEl) {
                    emailEl.textContent = profile.email;
                } else {
                    // Dynamically insert email badge at top of profile menu
                    const emailDiv = document.createElement("div");
                    emailDiv.id = "profileEmail";
                    emailDiv.className = "profile-email-badge";
                    emailDiv.textContent = profile.email;
                    const header = profileMenu.querySelector(".profile-menu-header");
                    if (header) {
                        header.insertAdjacentElement("afterend", emailDiv);
                    } else {
                        profileMenu.insertBefore(emailDiv, profileMenu.firstChild);
                    }
                }
            }
        }
    } catch (err) {
        console.warn("Could not load user profile:", err);
    }
})();

// --- EXPORT & IMPORT CONTROLS ---
// Downloads and uploads share the browser's HttpOnly cookie session transport.
function escapeSpreadsheetXml(str) {
    if (str == null) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function generateXmlSpreadsheet(sheetName, headers, rows, totalColIdx, totalLabel, currency, accentColor = "#107C41") {
    // Dynamic column widths tailored to content type
    const colWidths = [50, 95, 140, 125, 260, 85];

    // noinspection XmlUnregisteredUri
    let xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
 <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
  <Title>${escapeSpreadsheetXml(sheetName)} Ledger</Title>
  <Author>ExpenseTracker Executive</Author>
  <Created>${new Date().toISOString()}</Created>
 </DocumentProperties>
 <Styles>
  <!-- Global Normal Style -->
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Center"/>
   <Borders/>
   <Font ss:FontName="Segoe UI" ss:Size="10" ss:Color="#1E293B"/>
   <Interior/>
   <NumberFormat/>
   <Protection/>
  </Style>

  <!-- Modern Hero Header Style -->
  <Style ss:ID="Header">
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="${accentColor}"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${accentColor}"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${accentColor}"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="${accentColor}"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="10" ss:Color="#FFFFFF" ss:Bold="1"/>
   <Interior ss:Color="${accentColor}" ss:Pattern="Solid"/>
  </Style>

  <!-- Standard Row Data Styles -->
  <Style ss:ID="DataLeft">
   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="9.5" ss:Color="#1E293B"/>
   <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
  </Style>

  <Style ss:ID="DataLeftZebra">
   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="9.5" ss:Color="#1E293B"/>
   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
  </Style>

  <Style ss:ID="DataCenter">
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="9.5" ss:Color="#1E293B"/>
   <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
  </Style>

  <Style ss:ID="DataCenterZebra">
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="9.5" ss:Color="#1E293B"/>
   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
  </Style>

  <!-- Currency Formats -->
  <Style ss:ID="Currency">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="9.5" ss:Color="#0F172A" ss:Bold="1"/>
   <Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>
   <NumberFormat ss:Format="#,##0.00"/>
  </Style>

  <Style ss:ID="CurrencyZebra">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="9.5" ss:Color="#0F172A" ss:Bold="1"/>
   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
   <NumberFormat ss:Format="#,##0.00"/>
  </Style>

  <!-- Total Summary Row -->
  <Style ss:ID="TotalLabel">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#94A3B8"/>
    <Border ss:Position="Bottom" ss:LineStyle="Double" ss:Weight="3" ss:Color="${accentColor}"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="10" ss:Bold="1" ss:Color="#0F172A"/>
   <Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/>
  </Style>

  <Style ss:ID="TotalValue">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#94A3B8"/>
    <Border ss:Position="Bottom" ss:LineStyle="Double" ss:Weight="3" ss:Color="${accentColor}"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E2E8F0"/>
   </Borders>
   <Font ss:FontName="Segoe UI" ss:Size="10" ss:Bold="1" ss:Color="${accentColor}"/>
   <Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/>
   <NumberFormat ss:Format="#,##0.00"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="${escapeSpreadsheetXml(sheetName)}">
  <Table ss:DefaultRowHeight="20">`;

    // Define column widths
    colWidths.forEach(w => {
        xml += `\n   <Column ss:Width="${w}"/>`;
    });

    // Header Row with comfortable 28pt height
    xml += `\n   <Row ss:Height="28">`;
    headers.forEach(h => {
        xml += `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeSpreadsheetXml(h)}</Data></Cell>`;
    });
    xml += `</Row>`;

    let sum = 0;
    rows.forEach((r, rowNum) => {
        const isZebra = (rowNum % 2 === 1);
        xml += `\n   <Row ss:Height="21">`;
        r.forEach((cell, idx) => {
            if (idx === totalColIdx) {
                const num = Number.parseFloat(cell) || 0;
                sum += num;
                const style = isZebra ? "CurrencyZebra" : "Currency";
                xml += `<Cell ss:StyleID="${style}"><Data ss:Type="Number">${num}</Data></Cell>`;
            } else if (idx === 0 || idx === 1 || idx === 5) {
                const style = isZebra ? "DataCenterZebra" : "DataCenter";
                xml += `<Cell ss:StyleID="${style}"><Data ss:Type="String">${escapeSpreadsheetXml(String(cell ?? ""))}</Data></Cell>`;
            } else if (typeof cell === "number") {
                const style = isZebra ? "CurrencyZebra" : "Currency";
                xml += `<Cell ss:StyleID="${style}"><Data ss:Type="Number">${cell}</Data></Cell>`;
            } else {
                const style = isZebra ? "DataLeftZebra" : "DataLeft";
                xml += `<Cell ss:StyleID="${style}"><Data ss:Type="String">${escapeSpreadsheetXml(String(cell ?? ""))}</Data></Cell>`;
            }
        });
        xml += `</Row>`;
    });

    if (totalColIdx !== undefined) {
        xml += `\n   <Row ss:Height="26">`;
        for (let i = 0; i < headers.length; i++) {
            if (i === totalColIdx - 1) {
                xml += `<Cell ss:StyleID="TotalLabel"><Data ss:Type="String">${escapeSpreadsheetXml(totalLabel || "TOTAL")}:</Data></Cell>`;
            } else if (i === totalColIdx) {
                // Live Excel column formula with fallback calculated sum
                xml += `<Cell ss:StyleID="TotalValue" ss:Formula="=SUM(R2C:R[-1]C)"><Data ss:Type="Number">${sum}</Data></Cell>`;
            } else {
                xml += `<Cell ss:StyleID="TotalLabel"/>`;
            }
        }
        xml += `</Row>`;
    }

    xml += `\n  </Table>
  <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
   <Selected/>
   <FreezePanes/>
   <FrozenNoSplit/>
   <SplitHorizontal>1</SplitHorizontal>
   <TopRowBottomPane>1</TopRowBottomPane>
   <ActivePane>2</ActivePane>
   <Panes>
    <Pane>
     <Number>3</Number>
    </Pane>
    <Pane>
     <Number>2</Number>
    </Pane>
   </Panes>
   <ProtectObjects>False</ProtectObjects>
   <ProtectScenarios>False</ProtectScenarios>
  </WorksheetOptions>
 </Worksheet>
</Workbook>`;
    return xml;
}

function triggerFileDownload(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    // Delay revocation to allow browser background file streaming to complete
    setTimeout(() => {
        try {
            a.remove();
            URL.revokeObjectURL(objectUrl);
        } catch (err) { console.debug("[Export] Cleanup fallback:", err.message); }
    }, 2500);
}

function exportExpensesClientSideExcel() {
    const list = Array.isArray(allExpenses) ? allExpenses : [];
    const activeCurr = (typeof getSelectedCurrency === "function" ? getSelectedCurrency() : (localStorage.getItem("userCurrency") || "INR"));
    const headers = ["ID", "Date", "Category", `Amount (${activeCurr})`, "Description", "Recurring"];
    const rows = list.map((e, idx) => [
        e.id || (idx + 1),
        e.expenseDate || e.date || "",
        e.category?.name || e.categoryName || e.category || "General",
        Number.parseFloat(e.amount) || 0,
        e.description || "",
        (e.recurring || e.isRecurring) ? "YES" : "NO"
    ]);
    const xml = generateXmlSpreadsheet("Expenses", headers, rows, 3, `TOTAL OUTFLOW (${activeCurr})`, activeCurr, "#1E40AF");
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" });
    triggerFileDownload(blob, "expenses.xlsx");
}

function exportIncomesClientSideExcel() {
    const list = Array.isArray(allIncomes) ? allIncomes : [];
    const activeCurr = (typeof getSelectedCurrency === "function" ? getSelectedCurrency() : (localStorage.getItem("userCurrency") || "INR"));
    const headers = ["ID", "Date", "Source", `Amount (${activeCurr})`, "Description", "Recurring"];
    const rows = list.map((inc, idx) => [
        inc.id || (idx + 1),
        inc.incomeDate || inc.date || "",
        inc.source || "Cash Inflow",
        Number.parseFloat(inc.amount) || 0,
        inc.description || "",
        (inc.isRecurring || inc.recurring) ? "YES" : "NO"
    ]);
    const xml = generateXmlSpreadsheet("Incomes", headers, rows, 3, `TOTAL INFLOW (${activeCurr})`, activeCurr, "#047857");
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" });
    triggerFileDownload(blob, "incomes.xlsx");
}

// Helper to track file upload progress with XMLHttpRequest

// --- MODERN FLOATING LIVE TRANSFER DOCK ---
const TransferDock = (() => {
    let dockEl = null;
    let hideTimeout = null;

    function getOrCreateDock() {
        if (dockEl && document.body.contains(dockEl)) return dockEl;
        dockEl = document.createElement("div");
        dockEl.id = "transferDock";
        dockEl.className = "transfer-dock";
        dockEl.innerHTML = `
            <div class="transfer-dock-header">
                <div class="transfer-dock-file">
                    <div class="transfer-dock-icon" id="transferDockIcon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></div>
                    <div class="transfer-dock-info">
                        <div class="transfer-dock-filename" id="transferDockFilename">File</div>
                        <div class="transfer-dock-status" id="transferDockStatus">Initializing...</div>
                    </div>
                </div>
                <span class="transfer-dock-badge export" id="transferDockBadge">Export</span>
            </div>
            <div class="transfer-progress-track">
                <div class="transfer-progress-fill" id="transferDockFill"></div>
            </div>
            <div class="transfer-dock-footer">
                <span id="transferDockDetail">Connecting...</span>
                <span id="transferDockPct" class="font-bold">0%</span>
            </div>
        `;
        document.body.appendChild(dockEl);
        return dockEl;
    }

    function getIconForFile(filename) {
        const lower = String(filename || "").toLowerCase();
        if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/></svg>';
        }
        if (lower.endsWith(".pdf")) {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
        }
        if (lower.endsWith(".csv")) {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3B82F6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>';
        }
        if (lower.endsWith(".json")) {
            return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>';
        }
        return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
    }

    return {
        show({ filename, mode = "export", status = "Preparing..." }) {
            clearTimeout(hideTimeout);
            const dock = getOrCreateDock();
            dock.className = `transfer-dock active ${mode}-mode`;
            const iconEl = document.getElementById("transferDockIcon");
            if (iconEl) iconEl.innerHTML = getIconForFile(filename);
            const nameEl = document.getElementById("transferDockFilename");
            if (nameEl) nameEl.textContent = filename;
            const statusEl = document.getElementById("transferDockStatus");
            if (statusEl) statusEl.textContent = status;
            const badge = document.getElementById("transferDockBadge");
            if (badge) {
                badge.className = `transfer-dock-badge ${mode}`;
                badge.textContent = mode === "export" ? "Exporting" : "Importing";
            }
            const fill = document.getElementById("transferDockFill");
            if (fill) fill.style.width = "5%";
            const pctEl = document.getElementById("transferDockPct");
            if (pctEl) pctEl.textContent = "0%";
            const detail = document.getElementById("transferDockDetail");
            if (detail) detail.textContent = "Starting transfer...";
        },
        updateProgress(pct, status, detail) {
            getOrCreateDock();
            if (pct != null && pct >= 0) {
                const clamped = Math.min(100, Math.max(0, Math.round(pct)));
                const fill = document.getElementById("transferDockFill");
                if (fill) fill.style.width = `${clamped}%`;
                const pctEl = document.getElementById("transferDockPct");
                if (pctEl) pctEl.textContent = `${clamped}%`;
            }
            if (status) {
                const statusEl = document.getElementById("transferDockStatus");
                if (statusEl) statusEl.textContent = status;
            }
            if (detail) {
                const detailEl = document.getElementById("transferDockDetail");
                if (detailEl) detailEl.textContent = detail;
            }
        },
        complete(message = "Complete") {
            const dock = getOrCreateDock();
            dock.className = "transfer-dock active complete-mode";
            const badge = document.getElementById("transferDockBadge");
            if (badge) {
                badge.className = "transfer-dock-badge complete";
                badge.textContent = "Complete";
            }
            const iconEl = document.getElementById("transferDockIcon");
            if (iconEl) iconEl.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            const fill = document.getElementById("transferDockFill");
            if (fill) fill.style.width = "100%";
            const pctEl = document.getElementById("transferDockPct");
            if (pctEl) pctEl.textContent = "100%";
            const statusEl = document.getElementById("transferDockStatus");
            if (statusEl) statusEl.textContent = message;
            const detail = document.getElementById("transferDockDetail");
            if (detail) detail.textContent = "Transfer finished";
            clearTimeout(hideTimeout);
            hideTimeout = setTimeout(() => {
                dock.classList.remove("active");
            }, 3000);
        },
        fail(errorMessage = "Transfer failed") {
            const dock = getOrCreateDock();
            dock.className = "transfer-dock active";
            const badge = document.getElementById("transferDockBadge");
            if (badge) {
                badge.className = "transfer-dock-badge";
                badge.style.background = "rgba(239,68,68,0.2)";
                badge.style.color = "#EF4444";
                badge.textContent = "Failed";
            }
            const iconEl = document.getElementById("transferDockIcon");
            if (iconEl) iconEl.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
            const statusEl = document.getElementById("transferDockStatus");
            if (statusEl) statusEl.textContent = errorMessage;
            const detail = document.getElementById("transferDockDetail");
            if (detail) detail.textContent = "Operation stopped";
            clearTimeout(hideTimeout);
            hideTimeout = setTimeout(() => {
                dock.classList.remove("active");
            }, 4500);
        },
        hide() {
            if (dockEl) dockEl.classList.remove("active");
        }
    };
})();
window.TransferDock = TransferDock;

function uploadFileWithProgress(url, formData, onProgress) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url);
        const browserHeaders = window.BrowserSession.headersFor("POST", url, {});
        Object.entries(browserHeaders).forEach(([name, value]) => xhr.setRequestHeader(name, value));
        xhr.withCredentials = true;
        if (xhr.upload && typeof onProgress === "function") {
            xhr.upload.onprogress = (evt) => {
                if (evt.lengthComputable && evt.total > 0) {
                    const percent = Math.round((evt.loaded / evt.total) * 100);
                    onProgress(percent, evt.loaded, evt.total);
                }
            };
        }
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                try {
                    const json = JSON.parse(xhr.responseText);
                    resolve(json);
                } catch {
                    resolve({ message: xhr.responseText || "Import completed successfully" });
                }
            } else {
                let errMsg = `Upload failed with status ${xhr.status}`;
                try {
                    const errObj = JSON.parse(xhr.responseText);
                    errMsg = errObj.message || errObj.error || errMsg;
                } catch {
                    if (xhr.responseText) errMsg = xhr.responseText;
                }
                reject(new Error(errMsg));
            }
        };
        xhr.onerror = () => reject(new Error("Network failure during file upload. Please check connection."));
        xhr.send(formData);
    });
}

// Fetching with streaming chunks preserves download progress for large reports.
async function downloadAuthenticated(url, fallbackFilename, loadingMessage, fallbackFn = null) {
    TransferDock.show({
        filename: fallbackFilename,
        mode: "export",
        status: loadingMessage || "Preparing document..."
    });
    try {
        const activeCurr = (typeof getSelectedCurrency === "function" ? getSelectedCurrency() : (localStorage.getItem("userCurrency") || "INR"));
        const sep = url.includes("?") ? "&" : "?";
        const finalUrl = `${url}${sep}currency=${encodeURIComponent(activeCurr)}`;
        
        const reqHeaders = {};
        if (activeCurr) {
            reqHeaders["X-Currency"] = activeCurr;
        }

        TransferDock.updateProgress(15, "Connecting to reporting engine...", "Compiling ledger records");
        const res = await window.BrowserSession.request(finalUrl, { headers: reqHeaders });
        if (!res.ok) {
            if (res.status === 401) {
                throw new Error("Authentication session expired. Please log in again.");
            }
            throw new Error(`Export server responded with status ${res.status}`);
        }
        const disposition = res.headers.get("Content-Disposition") || "";
        const match = disposition.match(/filename="?([^"]+)"?/);
        const filename = match ? match[1] : fallbackFilename;

        let blob;
        const contentLength = res.headers.get("Content-Length");
        const total = contentLength ? Number.parseInt(contentLength, 10) : 0;
        if (res.body && typeof res.body.getReader === "function") {
            const reader = res.body.getReader();
            const chunks = [];
            let received = 0;
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                chunks.push(value);
                received += value.length;
                if (total > 0) {
                    const pct = Math.round((received / total) * 100);
                    TransferDock.updateProgress(
                        pct,
                        `Downloading ${filename}`,
                        `${Math.round(received / 1024)} KB / ${Math.round(total / 1024)} KB`
                    );
                } else {
                    const kb = Math.round(received / 1024);
                    TransferDock.updateProgress(
                        null,
                        `Downloading ${filename}`,
                        `${kb} KB received`
                    );
                }
            }
            blob = new Blob(chunks, { type: res.headers.get("Content-Type") || "application/octet-stream" });
        } else {
            TransferDock.updateProgress(85, `Downloading ${filename}`, "Receiving payload...");
            blob = await res.blob();
        }
        triggerFileDownload(blob, filename);
        TransferDock.complete(`${filename} downloaded`);
        showToast(`${filename} downloaded successfully.`, "success");
    } catch (err) {
        console.warn("downloadAuthenticated backend call failed, attempting fallback:", err);
        if (typeof fallbackFn === "function") {
            try {
                TransferDock.updateProgress(90, "Using client generator fallback...", "Formatting file");
                fallbackFn();
                TransferDock.complete(`${fallbackFilename} generated`);
                showToast(`${fallbackFilename} generated and downloaded.`, "success");
                return;
            } catch (fbErr) {
                console.error("Client fallback generation failed:", fbErr);
            }
        }
        TransferDock.fail(err.message || "Export failed");
        showToast(err.message || "Export failed", "error");
    }
}

document.getElementById("exportExcelBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(
        `${API_BASE_URL}/expenses/user/${userId}/export/excel`,
        "expenses.xlsx",
        "Generating Expenses Excel Workbook...",
        () => exportExpensesClientSideExcel()
    );
});

document.getElementById("exportReportExcelBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(
        `${API_BASE_URL}/reports/user/${userId}/export/excel`,
        "executive_financial_statement.xlsx",
        "Generating Complete Executive Financial Workbook (Excel)..."
    );
});

document.getElementById("exportCsvBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/expenses/user/${userId}/export/csv`, "expenses.csv", "Exporting CSV...");
});

document.getElementById("exportJsonBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/expenses/user/${userId}/export/json`, "expenses.json", "Exporting JSON...");
});

document.getElementById("exportPdfBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/expenses/user/${userId}/export/pdf`, "expenses.pdf", "Generating PDF report...");
});

const importBtn = document.getElementById("importBtn");
const importFileInput = document.getElementById("importFileInput");

importBtn?.addEventListener("click", () => importFileInput?.click());

importFileInput?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    const fname = file.name.toLowerCase();
    let endpoint = `/expenses/user/${userId}/import/csv`;
    if (fname.endsWith(".json")) {
        endpoint = `/expenses/user/${userId}/import/json`;
    } else if (fname.endsWith(".xlsx") || fname.endsWith(".xls")) {
        endpoint = `/expenses/user/${userId}/import/excel`;
    }

    try {
        TransferDock.show({
            filename: fname,
            mode: "import",
            status: "Uploading spreadsheet payload..."
        });
        const data = await uploadFileWithProgress(`${API_BASE_URL}${endpoint}`, formData, (pct, loaded, total) => {
            const loadedKb = Math.round(loaded / 1024);
            const totalKb = Math.round(total / 1024);
            TransferDock.updateProgress(
                pct,
                `Uploading ${fname}`,
                `${pct}% · ${loadedKb} / ${totalKb} KB`
            );
        });
        TransferDock.updateProgress(98, "Parsing and committing rows...", "Database sync");
        if (data.failedRows > 0) {
            TransferDock.complete(`Imported ${data.imported || 0} (${data.failedRows} skipped)`);
            showToast(`${data.imported} imported, ${data.failedRows} row(s) skipped — see console for details.`, data.imported > 0 ? "info" : "error");
            console.warn("Import row errors:", data.errors);
        } else {
            TransferDock.complete(`Imported ${data.imported || 0} records`);
            showToast(data.message || "Expenses imported successfully!", "success");
        }
        if (typeof window.clearApiCache === "function") window.clearApiCache();
        try { localStorage.removeItem(getCacheKey()); } catch (err) { console.debug("[Cache] LocalStorage removal fallback:", err.message); }
        await loadDashboard(true);
    } catch (err) {
        TransferDock.fail(err.message || "Import failed");
        showToast(err.message, "error");
    } finally {
        importFileInput.value = "";
    }
});

// --- BANK STATEMENT RECONCILIATION CONTROLS ---
const reconcileStatementBtn = document.getElementById("reconcileStatementBtn");
const reconcileStatementInput = document.getElementById("reconcileStatementInput");

reconcileStatementBtn?.addEventListener("click", () => reconcileStatementInput?.click());

reconcileStatementInput?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    try {
        TransferDock.show({
            filename: file.name || "Bank Statement",
            mode: "import",
            status: "Reconciling bank statement..."
        });
        const headers = {};

        const res = await window.BrowserSession.request(`${API_BASE_URL}/expenses/user/${userId}/import/statement`, {
            method: "POST",
            headers,
            body: formData,
        });

        if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            throw new Error(errJson.message || "Failed to reconcile bank statement");
        }

        const data = await res.json();
        TransferDock.complete(`Reconciled: ${data.reconciledCount || 0} matched, +${data.newExpensesCount || 0} debits, +${data.newIncomesCount || 0} credits`);
        showToast(data.message || "Bank statement reconciled successfully!", "success");

        if (typeof window.clearApiCache === "function") window.clearApiCache();
        try { localStorage.removeItem(getCacheKey()); } catch (err) { console.debug("[Cache] LocalStorage removal fallback:", err.message); }
        await loadDashboard(true);
    } catch (err) {
        TransferDock.fail(err.message || "Reconciliation failed");
        showToast(err.message, "error");
    } finally {
        reconcileStatementInput.value = "";
    }
});

// --- Consolidated Header Action Dropdowns & Clue Bar Dismissal ---
const importDropdownTrigger = document.getElementById("importDropdownTrigger");
const importDropdownWrap = importDropdownTrigger?.closest(".header-dropdown-menu-wrap");
const exportDropdownTrigger = document.getElementById("exportDropdownTrigger");
const exportDropdownWrap = exportDropdownTrigger?.closest(".header-dropdown-menu-wrap");

function closeAllActionDropdowns() {
    importDropdownWrap?.classList.remove("open");
    importDropdownTrigger?.setAttribute("aria-expanded", "false");
    exportDropdownWrap?.classList.remove("open");
    exportDropdownTrigger?.setAttribute("aria-expanded", "false");
}

importDropdownTrigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = importDropdownWrap?.classList.contains("open");
    closeAllActionDropdowns();
    if (!isOpen) {
        importDropdownWrap?.classList.add("open");
        importDropdownTrigger.setAttribute("aria-expanded", "true");
    }
});

exportDropdownTrigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = exportDropdownWrap?.classList.contains("open");
    closeAllActionDropdowns();
    if (!isOpen) {
        exportDropdownWrap?.classList.add("open");
        exportDropdownTrigger.setAttribute("aria-expanded", "true");
    }
});

document.addEventListener("click", (e) => {
    if (!importDropdownWrap?.contains(e.target) && !exportDropdownWrap?.contains(e.target)) {
        closeAllActionDropdowns();
    }
});

document.querySelectorAll(".header-dropdown-content button").forEach((btn) => {
    btn.addEventListener("click", () => {
        closeAllActionDropdowns();
    });
});

const ledgerGestureHintBar = document.getElementById("ledgerGestureHintBar");
const dismissGestureHintBtn = document.getElementById("dismissGestureHintBtn");
if (localStorage.getItem("hide_ledger_hints") === "true" && ledgerGestureHintBar) {
    ledgerGestureHintBar.style.display = "none";
}
dismissGestureHintBtn?.addEventListener("click", () => {
    localStorage.setItem("hide_ledger_hints", "true");
    if (ledgerGestureHintBar) ledgerGestureHintBar.style.display = "none";
});

// --- 7. SUBSCRIPTION MANAGER (View, Edit, Delete) ---

// Open Modal
elements.manageSubsBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    toggleProfileMenu(false);
    openModal(elements.subsModal);
    await loadSubscriptions();
});

// Also handle the "Manage Subscriptions →" link in the metrics card
document.getElementById("manageSubsLink")?.addEventListener("click", async (e) => {
    e.preventDefault();
    openModal(elements.subsModal);
    await loadSubscriptions();
});

// Close Modal
elements.closeSubsBtn?.addEventListener("click", () => {
    closeModal(elements.subsModal);
});
elements.subsModal?.addEventListener("click", (e) => {
    if (e.target === elements.subsModal) closeModal(elements.subsModal);
});

let currentSubsModalTab = 'expenses';
let cachedSubsExpenses = [];
let cachedSubsIncomes = [];
let isSubsOffline = false;

async function loadSubscriptions() {
    if (elements.subsList) {
        elements.subsList.innerHTML = '<p class="text-muted subs-loading-text">Loading active recurring commitments & inflows...</p>';
    }

    try {
        const activeExpenses = allExpenses || [];
        const activeIncomes = allIncomes || [];

        let subsFailed = false;
        let incsFailed = false;
        let savsFailed = false;

        const isFileOrOffline = window.location.protocol === "file:" || !navigator.onLine || window.location.search.includes("test_mock_auth") || !userId;
        const [subs, incs, savs] = await Promise.all([
            (activeExpenses && activeExpenses.length > 0)
                ? Promise.resolve(activeExpenses.filter(e => !!(e.isRecurring || e.recurring)))
                : (isFileOrOffline ? Promise.resolve([]) : apiRequest(`/expenses/recurring/user/${userId}`).catch(err => {
                    console.warn("Failed to load recurring expenses:", err);
                    subsFailed = true;
                    return null;
                })),
            (activeIncomes && activeIncomes.length > 0)
                ? Promise.resolve(activeIncomes)
                : (isFileOrOffline ? Promise.resolve([]) : apiRequest(`/incomes/user/${userId}`).catch(err => {
                    console.warn("Failed to load incomes for recurring modal:", err);
                    incsFailed = true;
                    return null;
                })),
            (allSavingsGoals && allSavingsGoals.length > 0)
                ? Promise.resolve(allSavingsGoals)
                : (isFileOrOffline ? Promise.resolve([]) : apiRequest(`/savings/goals/user/${userId}`).catch(err => {
                    console.warn("Failed to load savings goals for recurring modal:", err);
                    savsFailed = true;
                    return null;
                }))
        ]);

        isSubsOffline = (subsFailed && incsFailed && savsFailed) || (subs === null && incs === null && savs === null);

        if (isSubsOffline) {
            const summaryEl = document.getElementById("subsCashflowSummary");
            if (summaryEl) {
                summaryEl.innerHTML = `
                    <div class="summary-metric-tile">
                        <div class="tile-label">Recurring Inflows</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                    <div class="summary-metric-tile">
                        <div class="tile-label">Recurring Subscriptions</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                    <div class="summary-metric-tile">
                        <div class="tile-label">Chits & Recurring Savings</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                    <div class="summary-metric-tile">
                        <div class="tile-label">Net Autonomy Flow</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                `;
            }
            renderSubsModalContent();
            return;
        }

        cachedSubsExpenses = Array.isArray(subs) ? subs : [];
        cachedSubsIncomes = (Array.isArray(incs) ? incs : []).filter(i => !!(i.isRecurring || i.recurring));
        cachedSubsSavings = (Array.isArray(savs) ? savs : []).filter(s => !!(s.isRecurring || (s.recurringAmount != null && Number(s.recurringAmount) > 0)));

        const monthlyOutflow = cachedSubsExpenses.reduce((acc, sub) => {
            const amt = Number(sub.amount || 0);
            const freq = (sub.frequency || "MONTHLY").toUpperCase();
            if (freq === "WEEKLY") return acc + (amt * 52 / 12);
            if (freq === "DAILY") return acc + (amt * 365 / 12);
            return acc + amt;
        }, 0);

        const monthlyInflow = cachedSubsIncomes.reduce((acc, inc) => {
            const amt = Number(inc.amount || 0);
            const freq = (inc.frequency || "MONTHLY").toUpperCase();
            if (freq === "WEEKLY") return acc + (amt * 52 / 12);
            if (freq === "DAILY") return acc + (amt * 365 / 12);
            return acc + amt;
        }, 0);

        const monthlySavings = cachedSubsSavings.reduce((acc, sav) => {
            const amt = Number(sav.recurringAmount || 0);
            const freq = (sav.frequency || "MONTHLY").toUpperCase();
            if (freq === "WEEKLY") return acc + (amt * 52 / 12);
            if (freq === "DAILY") return acc + (amt * 365 / 12);
            if (freq === "BI_WEEKLY" || freq === "BIWEEKLY") return acc + (amt * 26 / 12);
            if (freq === "YEARLY") return acc + (amt / 12);
            if (freq === "CUSTOM" && sav.intervalDays && sav.intervalDays > 0) return acc + (amt * 30 / sav.intervalDays);
            return acc + amt;
        }, 0);

        const netRecurring = monthlyInflow - (monthlyOutflow + monthlySavings);

        const summaryEl = document.getElementById("subsCashflowSummary");
        if (summaryEl) {
            summaryEl.innerHTML = `
                <div class="summary-metric-tile">
                    <div class="tile-label">Recurring Inflows</div>
                    <div class="tile-value positive">+${formatCurrency(monthlyInflow)}<span class="tile-unit">/mo</span></div>
                </div>
                <div class="summary-metric-tile">
                    <div class="tile-label">Recurring Subscriptions</div>
                    <div class="tile-value negative">-${formatCurrency(monthlyOutflow)}<span class="tile-unit">/mo</span></div>
                </div>
                <div class="summary-metric-tile">
                    <div class="tile-label">Chits & Recurring Savings</div>
                    <div class="tile-value warning">${formatCurrency(monthlySavings)}<span class="tile-unit">/mo</span></div>
                </div>
                <div class="summary-metric-tile">
                    <div class="tile-label">Net Autonomy Flow</div>
                    <div class="tile-value ${netRecurring >= 0 ? "positive" : "negative"}">${netRecurring >= 0 ? "+" : ""}${formatCurrency(netRecurring)}<span class="tile-unit">/mo</span></div>
                </div>
            `;
        }

        renderSubsModalContent();

    } catch {
        isSubsOffline = true;
        const summaryEl = document.getElementById("subsCashflowSummary");
        if (summaryEl) {
            summaryEl.innerHTML = `
                    <div class="summary-metric-tile">
                        <div class="tile-label">Recurring Inflows</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                    <div class="summary-metric-tile">
                        <div class="tile-label">Recurring Subscriptions</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                    <div class="summary-metric-tile">
                        <div class="tile-label">Chits & Recurring Savings</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                    <div class="summary-metric-tile">
                        <div class="tile-label">Net Autonomy Flow</div>
                        <div class="tile-value offline">Offline</div>
                    </div>
                `;
        }
        renderSubsModalContent();
    }
}

let cachedSubsSavings = [];
function switchSubsModalTab(tab) {
    currentSubsModalTab = tab;
    const expBtn = document.getElementById("subsTabExpensesBtn");
    const incBtn = document.getElementById("subsTabIncomesBtn");
    const savBtn = document.getElementById("subsTabSavingsBtn");
    if (expBtn) expBtn.classList.toggle("active", tab === 'expenses');
    if (incBtn) {
        incBtn.classList.toggle("active", tab === 'incomes');
        if (tab === 'incomes') incBtn.classList.add("emerald");
        else incBtn.classList.remove("emerald");
    }
    if (savBtn) savBtn.classList.toggle("active", tab === 'savings');
    renderSubsModalContent();
}
window.switchSubsModalTab = switchSubsModalTab;
document.getElementById("subsTabExpensesBtn")?.addEventListener("click", () => switchSubsModalTab('expenses'));
document.getElementById("subsTabIncomesBtn")?.addEventListener("click", () => switchSubsModalTab('incomes'));
document.getElementById("subsTabSavingsBtn")?.addEventListener("click", () => switchSubsModalTab('savings'));
document.getElementById("triggerSmsPasteBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (window.DashboardNotifications) window.DashboardNotifications.promptPasteBankSMS();
});

function renderSubsModalContent() {
    if (!elements.subsList) return;

    if (isSubsOffline) {
        elements.subsList.innerHTML = `
            <div class="empty-state connection-error subs-empty-connection">
                <div class="empty-state-icon mb-8"><svg width="36" height="36" viewBox="0 0 24 24" fill="none" class="stroke-danger" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></div>
                <div class="empty-state-title subs-empty-title">Server Connection Failed</div>
                <div class="empty-state-sub subs-empty-sub">
                    Could not reach the server to load your subscriptions and recurring cash flow.
                </div>
                <button type="button" class="btn-primary btn-sm btn-retry-subs" data-action="retry-subs">
                    Retry Connection
                </button>
            </div>`;
        return;
    }

    if (currentSubsModalTab === 'expenses') {
        if (!cachedSubsExpenses || cachedSubsExpenses.length === 0) {
            elements.subsList.innerHTML = `
                <div class="empty-state-compact subs-empty-compact">
                    <p class="subs-empty-p">No active subscription expenses found</p>
                    <span class="subs-empty-span">Mark expenses as <strong>Recurring</strong> to monitor renewals, software SaaS, and recurring bills.</span>
                </div>`;
            return;
        }

        elements.subsList.innerHTML = cachedSubsExpenses.map(sub => {
            const freqLabel = formatFrequency(sub);
            return `
            <div class="sub-row">
                <div class="sub-row-info">
                    <div class="sub-row-title">${escapeHtml(sub.description)}</div>
                    <div class="sub-row-meta">
                        <span>Next: <span class="text-accent font-semibold">${formatDate(sub.nextDueDate)}</span></span>
                        <span class="opacity-40">•</span>
                        <span class="font-semibold text-main">${formatCurrency(sub.amount)}</span>
                        <span class="opacity-40">•</span>
                        <span class="sub-freq-chip">${freqLabel}</span>
                        <span class="sub-cat-name">${escapeHtml(sub.categoryName || 'General')}</span>
                    </div>
                </div>
                <div class="sub-row-actions">
                    <button class="btn-edit sub-action-btn" data-action="edit-sub" data-id="${sub.id}" data-desc="${jsAttrEscape(sub.description)}" data-amount="${sub.amount}" data-due="${sub.nextDueDate}" data-freq="${sub.frequency || 'MONTHLY'}" data-interval="${sub.intervalDays || 1}" data-cat="${sub.categoryId || ''}" title="Edit Subscription">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    </button>
                    <button class="btn-delete sub-action-btn" data-action="cancel-sub" data-id="${sub.id}" title="Cancel Subscription">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>
            </div>`;
        }).join("");

    } else if (currentSubsModalTab === 'savings') {
        if (!cachedSubsSavings || cachedSubsSavings.length === 0) {
            elements.subsList.innerHTML = `
                <div class="empty-state-compact subs-empty-compact">
                    <p class="subs-empty-p">No recurring chit funds or savings plans</p>
                    <span class="subs-empty-span">Create a savings goal and check <strong>Recurring Contribution (Chit Fund / RD / SIP)</strong> to schedule automated contributions.</span>
                </div>`;
            return;
        }

        elements.subsList.innerHTML = cachedSubsSavings.map(goal => {
            const current = Number(goal.currentAmount || 0);
            const target = Number(goal.targetAmount || 0);
            const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
            return `
            <div class="sub-row">
                <div class="sub-savings-left">
                    <div class="sub-savings-icon-box">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M15 9.5a2.5 2.5 0 0 0-5 0c0 3 5 2 5 5a2.5 2.5 0 0 1-5 0"/></svg>
                    </div>
                    <div class="sub-row-info">
                        <div class="sub-row-title">
                            ${escapeHtml(goal.name || "Chit / Savings Goal")}
                        </div>
                        <div class="sub-row-meta">
                            <span>Installment: <span class="sub-installment-val">${formatCurrency(goal.recurringAmount || 0)}</span></span>
                            <span class="opacity-40">•</span>
                            <span class="sub-goal-freq-chip">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="svg-inline-tight"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>${escapeHtml(formatGoalFrequency(goal.frequency, goal.intervalDays))}
                            </span>
                            ${goal.nextDueDate ? `<span class="opacity-40">•</span><span>Next: <strong class="text-main">${formatDate(goal.nextDueDate)}</strong></span>` : ''}
                        </div>
                        <div class="sub-goal-accumulated">
                            Accumulated ${formatCurrency(current)} of ${formatCurrency(target)} (${pct}%)
                        </div>
                    </div>
                </div>
                <div class="sub-row-actions">
                    <button class="btn-primary btn-small btn-deposit-sub" data-action="deposit-goal" data-id="${goal.id}" data-name="${jsAttrEscape(goal.name)}" title="Contribute Installment">
                        + Deposit
                    </button>
                </div>
            </div>`;
        }).join("");

    } else {
        // 'incomes' tab
        if (!cachedSubsIncomes || cachedSubsIncomes.length === 0) {
            elements.subsList.innerHTML = `
                <div class="empty-state-compact subs-empty-compact">
                    <p class="subs-empty-p">No recurring income streams found</p>
                    <span class="subs-empty-span">Mark salary, client retainers, or rental payments as <strong>Recurring</strong> in the Cash Inflow section to view them here.</span>
                </div>`;
            return;
        }

        elements.subsList.innerHTML = cachedSubsIncomes.map(inc => {
            const freqLabel = formatIncomeFrequency(inc.frequency, inc.intervalDays);
            return `
            <div class="sub-row">
                <div class="sub-savings-left">
                    <div class="income-emoji-box sub-income-emoji-box">
                        ${getIncomeSourceEmoji(inc.source)}
                    </div>
                    <div class="sub-row-info">
                        <div class="sub-row-title">
                            ${escapeHtml(inc.source || "Income")}
                            ${inc.description ? `<span class="sub-income-desc">— ${escapeHtml(inc.description)}</span>` : ''}
                        </div>
                        <div class="sub-row-meta">
                            <span>Logged: <span class="text-inflow font-semibold">${inc.incomeDate || '—'}</span></span>
                            <span class="opacity-40">•</span>
                            <span class="font-semibold text-inflow">+${formatCurrency(inc.amount)}</span>
                            <span class="opacity-40">•</span>
                            <span class="sub-income-freq-chip">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="svg-inline-tight"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>${freqLabel}
                            </span>
                        </div>
                    </div>
                </div>
                <div class="sub-row-actions">
                    <button class="btn-edit sub-action-btn" data-action="edit-income" data-id="${inc.id}" title="Edit Recurring Income">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                    </button>
                    <button class="btn-delete sub-action-btn" data-action="delete-income" data-id="${inc.id}" title="Delete Income">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
            </div>`;
        }).join("");
    }
}

if (elements.subsList && !elements.subsList.__subsDelegated) {
    elements.subsList.__subsDelegated = true;
    elements.subsList.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-action]");
        if (!btn || !elements.subsList.contains(btn)) return;
        const action = btn.getAttribute("data-action");
        if (action === "retry-subs") {
            loadSubscriptions();
        } else if (action === "edit-sub") {
            const id = Number(btn.getAttribute("data-id"));
            const desc = btn.getAttribute("data-desc") || "";
            const amount = btn.getAttribute("data-amount") || "";
            const due = btn.getAttribute("data-due") || "";
            const freq = btn.getAttribute("data-freq") || "MONTHLY";
            const interval = Number(btn.getAttribute("data-interval")) || 1;
            const cat = btn.getAttribute("data-cat") || "null";
            openEditSubscription(id, desc, amount, due, freq, interval, cat === "null" || !cat ? null : cat);
        } else if (action === "cancel-sub") {
            const id = Number(btn.getAttribute("data-id"));
            cancelSubscription(id, e);
        } else if (action === "deposit-goal") {
            const id = btn.getAttribute("data-id");
            const name = btn.getAttribute("data-name") || "";
            closeModal(elements.subsModal);
            const goalInput = document.getElementById("depositGoalId");
            if (goalInput) goalInput.value = id;
            const dt = document.getElementById("savingsDepositTitle");
            if (dt) dt.textContent = `Contribute to ${name}`;
            openModal(document.getElementById("savingsDepositModal"));
        } else if (action === "edit-income") {
            const id = Number(btn.getAttribute("data-id"));
            editIncomeFromSubsModal(id);
        } else if (action === "delete-income") {
            const id = Number(btn.getAttribute("data-id"));
            deleteIncomeFromSubsModal(id);
        }
    });
}

window.editIncomeFromSubsModal = (incId) => {
    closeModal(elements.subsModal);
    const inc = (allIncomes || []).find(i => String(i.id) === String(incId));
    if (!inc) return;
    const modal = document.getElementById("incomeModal");
    if (!modal) return;
    document.getElementById("incomeId").value = inc.id || "";
    document.getElementById("incomeSource").value = inc.source || "";
    document.getElementById("incomeAmount").value = inc.amount || "";
    document.getElementById("incomeDate").value = inc.incomeDate || new Date().toISOString().split("T")[0];
    document.getElementById("incomeDesc").value = inc.description || "";
    setIncomeClassification(inc.kind, inc.countsTowardMonth, inc.reimbursedCategoryId);

    const isRec = !!(inc.isRecurring || inc.recurring);
    const incRecEl = document.getElementById("incomeIsRecurring");
    if (incRecEl) incRecEl.checked = isRec;

    const freq = inc.frequency || "MONTHLY";
    const interval = inc.intervalDays || 1;
    const incFreqEl = document.getElementById("incomeRecurringFrequency");
    if (incFreqEl) incFreqEl.value = freq;
    const incIntervalEl = document.getElementById("incomeRecurringIntervalDays");
    if (incIntervalEl) incIntervalEl.value = interval;

    const incRecOptions = document.getElementById("incomeRecurringOptions");
    if (incRecOptions) {
        incRecOptions.hidden = !isRec;
        incRecOptions.style.display = isRec ? "flex" : "none";
    }
    const titleEl = document.getElementById("incomeModalTitle");
    if (titleEl) titleEl.textContent = "Edit Income Stream";
    openModal(modal);
};

window.deleteIncomeFromSubsModal = async (incId) => {
    if (!(await window.appConfirm("Are you sure you want to delete this recurring income stream?"))) return;
    try {
        setLoading(true, "Deleting income...");
        await apiRequest(`/incomes/${incId}/user/${userId}`, { method: "DELETE" });
        showToast("Income record deleted.", "success");
        await loadDashboard(true);
        await loadSubscriptions();
    } catch (err) {
        showToast(err.message || "Failed to delete income", "error");
    } finally {
        setLoading(false);
    }
};

const editSubModal = document.getElementById("editSubModal");
const editSubForm = document.getElementById("editSubForm");

window.openEditSubscription = (id, desc, amount, nextDueDate, frequency = 'MONTHLY', intervalDays = 1, categoryId = null) => {
    const editSubCatSelect = document.getElementById("editSubCategory");
    if (editSubCatSelect && allCategories && allCategories.length > 0) {
        editSubCatSelect.innerHTML = allCategories.map(c => `<option value="${c.id}"${categoryId && String(c.id) === String(categoryId) ? ' selected' : ''}>${escapeHtml(c.name)}</option>`).join("");
        if (categoryId) editSubCatSelect.value = categoryId;
        if (window.syncCustomSelect) window.syncCustomSelect(editSubCatSelect);
    }
    document.getElementById("editSubId").value = id;
    document.getElementById("editSubDesc").value = desc.trim();
    document.getElementById("editSubAmount").value = amount;
    document.getElementById("editSubNextDate").value = nextDueDate;
    const freqSelect = document.getElementById("editSubFrequency");
    if (freqSelect) freqSelect.value = frequency;
    const intervalInput = document.getElementById("editSubIntervalDays");
    if (intervalInput) intervalInput.value = intervalDays || 1;
    const intervalWrap = document.getElementById("editSubCustomIntervalWrap") || document.getElementById("editSubIntervalWrap");
    if (intervalWrap) intervalWrap.hidden = frequency !== "CUSTOM";
    openModal(editSubModal);
};

// Toggle custom interval field inside edit subscription form
document.getElementById("editSubFrequency")?.addEventListener("change", (e) => {
    const wrap = document.getElementById("editSubCustomIntervalWrap") || document.getElementById("editSubIntervalWrap");
    if (wrap) wrap.hidden = e.target.value !== "CUSTOM";
});

document.getElementById("closeEditSubModalBtn")?.addEventListener("click", () => {
    closeModal(editSubModal);
});
editSubModal?.addEventListener("click", (e) => {
    if (e.target === editSubModal) closeModal(editSubModal);
});

editSubForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = editSubForm.querySelector('button[type="submit"]');
    if (submitBtn.disabled) return; // a submission is already in flight

    const id = document.getElementById("editSubId").value;
    const desc = document.getElementById("editSubDesc").value;
    const amount = Number.parseFloat(document.getElementById("editSubAmount").value);
    const nextDueDate = document.getElementById("editSubNextDate").value;
    const frequency = document.getElementById("editSubFrequency")?.value || "MONTHLY";
    const intervalDaysRaw = Number.parseInt(document.getElementById("editSubIntervalDays")?.value || "1");

    if (Number.isNaN(amount) || amount <= 0) return showToast("Amount must be greater than 0", "error");
    if (frequency === "CUSTOM" && (Number.isNaN(intervalDaysRaw) || intervalDaysRaw < 1)) {
        return showToast("Custom interval must be at least 1 day", "error");
    }

    const categoryId = document.getElementById("editSubCategory")?.value;
    const body = { description: desc, amount, nextDueDate, frequency };
    if (categoryId) body.categoryId = Number.parseInt(categoryId);
    if (frequency === "CUSTOM") body.intervalDays = intervalDaysRaw;

    submitBtn.disabled = true;
    try {
        await apiRequest(`/expenses/recurring/${id}`, {
            method: "PUT",
            body: JSON.stringify(body)
        });
        showToast("Subscription updated successfully.", "success");
        closeModal(editSubModal);
        await loadSubscriptions();
    } catch (e) {
        showToast(e.message, "error");
    } finally {
        submitBtn.disabled = false;
    }
});

// Cancel Logic
window.cancelSubscription = async (id, event) => {
    if (!(await window.appConfirm("Are you sure you want to cancel this recurring subscription? Future auto-payments will stop."))) return;

    try {
        await apiRequest(`/expenses/recurring/${id}`, { method: "DELETE" });
        showToast("Subscription cancelled.", "success");
        await loadSubscriptions();
    } catch (err) {
        showToast(err.message, "error");
        const btn = event?.target?.closest(".btn-delete");
        if (btn) {
            btn.classList.add("shake");
            setTimeout(() => btn.classList.remove("shake"), 400);
        }
    }
};

// Container-level event delegation for expense ledger action buttons
if (elements.expenseList && !elements.expenseList.__ledgerDelegated) {
    elements.expenseList.__ledgerDelegated = true;
    elements.expenseList.addEventListener("click", (e) => {
        if (e.__handled || e.defaultPrevented) return;
        const btn = e.target.closest("button[data-action]");
        if (!btn || !elements.expenseList.contains(btn)) return;
        const action = btn.getAttribute("data-action");
        const id = Number(btn.getAttribute("data-id"));
        if (!id) return;

        if (action === "split") {
            const desc = btn.getAttribute("data-desc") || "";
            const amount = Number(btn.getAttribute("data-amount")) || 0;
            const date = btn.getAttribute("data-date") || "";
            if (window.LoansManager && typeof window.LoansManager.openWithExpense === "function") {
                window.LoansManager.openWithExpense(id, desc, amount, date);
            }
        } else if (action === "edit") {
            if (typeof window.editExpense === "function") {
                window.editExpense(id);
            }
        } else if (action === "delete") {
            if (typeof window.deleteExpense === "function") {
                window.deleteExpense(id, e);
            }
        }
    });
}

// --- 8. DELETE ACCOUNT ---

function checkDeleteBtnState() {
    const isTextValid = elements.deleteConfirmInput && elements.deleteConfirmInput.value.trim() === "DELETE";
    const isPassValid = !elements.deletePasswordInput || elements.deletePasswordInput.value.length > 0;
    const isValid = isTextValid && isPassValid;
    elements.confirmDeleteAccountBtn.style.opacity = isValid ? "1" : "0.5";
    elements.confirmDeleteAccountBtn.style.pointerEvents = isValid ? "auto" : "none";
}

// Open the delete account confirmation modal
elements.deleteAccountBtn.addEventListener("click", (e) => {
    e.preventDefault();
    toggleProfileMenu(false);
    if (elements.deletePasswordInput) elements.deletePasswordInput.value = "";
    elements.deleteConfirmInput.value = "";
    elements.confirmDeleteAccountBtn.style.opacity = "0.5";
    elements.confirmDeleteAccountBtn.style.pointerEvents = "none";
    openModal(elements.deleteAccountModal);
    setTimeout(() => {
        if (elements.deletePasswordInput) {
            elements.deletePasswordInput.focus();
        } else {
            elements.deleteConfirmInput.focus();
        }
    }, 150);
});

// Enable the confirm button only when user enters password and types "DELETE"
elements.deleteConfirmInput.addEventListener("input", checkDeleteBtnState);
if (elements.deletePasswordInput) {
    elements.deletePasswordInput.addEventListener("input", checkDeleteBtnState);
}

// Close modal on cancel
elements.cancelDeleteAccountBtn.addEventListener("click", () => {
    closeModal(elements.deleteAccountModal);
    if (elements.deletePasswordInput) elements.deletePasswordInput.value = "";
    elements.deleteConfirmInput.value = "";
});

// --- EDIT PROFILE NAME ---
const editProfileBtn = document.getElementById("editProfileBtn");
const editProfileModal = document.getElementById("editProfileModal");
const closeEditProfileModalBtn = document.getElementById("closeEditProfileModalBtn");
const cancelEditProfileBtn = document.getElementById("cancelEditProfileBtn");
const editProfileForm = document.getElementById("editProfileForm");
const editProfileNameInput = document.getElementById("editProfileNameInput");

function updateModalAvatarPreview(name, photoUrl) {
    const previewEl = document.getElementById("modalAvatarPreview");
    const removeBtn = document.getElementById("removeAvatarBtn");
    if (!previewEl) return;
    const rawPhoto = photoUrl !== undefined ? photoUrl : localStorage.getItem("userProfilePicture");
    const hasPhoto = renderAvatarContent(previewEl, name || localStorage.getItem("userName"), rawPhoto,
        "avatar-preview-img");
    if (removeBtn) removeBtn.style.display = hasPhoto ? "inline-flex" : "none";
}

function compressImageFile(file, maxDim = 256, quality = 0.82) {
    return new Promise((resolve) => {
        if (!file || !file.type || !file.type.toLowerCase().startsWith("image/")) {
            return resolve(file);
        }
        const img = new Image();
        const reader = new FileReader();
        reader.onload = (e) => {
            img.onload = () => {
                try {
                    let width = img.width;
                    let height = img.height;
                    if (width > maxDim || height > maxDim) {
                        if (width > height) {
                            height = Math.round((height * maxDim) / width);
                            width = maxDim;
                        } else {
                            width = Math.round((width * maxDim) / height);
                            height = maxDim;
                        }
                    }
                    const canvas = document.createElement("canvas");
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext("2d");
                    ctx.drawImage(img, 0, 0, width, height);
                    const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
                    canvas.toBlob(
                        (blob) => {
                            if (blob && blob.size < file.size) {
                                const ext = mime === "image/png" ? ".png" : ".jpg";
                                const compressedFile = new File([blob], (file.name || "avatar").replace(/\.[^.]+$/, ext), {
                                    type: mime,
                                    lastModified: Date.now(),
                                });
                                resolve(compressedFile);
                            } else {
                                resolve(file);
                            }
                        },
                        mime,
                        quality
                    );
                } catch {
                    resolve(file);
                }
            };
            img.onerror = () => resolve(file);
            img.src = e.target.result;
        };
        reader.onerror = () => resolve(file);
        reader.readAsDataURL(file);
    });
}

const webAvatarFileInput = document.getElementById("webAvatarFileInput");
const modalAvatarBrowseBtn = document.getElementById("modalAvatarBrowseBtn");
const triggerAvatarUploadBtn = document.getElementById("triggerAvatarUploadBtn");
const removeAvatarBtn = document.getElementById("removeAvatarBtn");
const avatarUploadStatus = document.getElementById("avatarUploadStatus");

if (webAvatarFileInput) {
    const handleFileSelect = async (e) => {
        const rawFile = e.target.files && e.target.files[0];
        if (!rawFile) return;
        if (!rawFile.type || !rawFile.type.toLowerCase().startsWith("image/")) {
            showToast("Please select a valid image file (JPEG, PNG, WebP, GIF).", "warning");
            return;
        }
        if (rawFile.size > 5 * 1024 * 1024) {
            showToast("Avatar image must be smaller than 5MB.", "warning");
            return;
        }
        if (avatarUploadStatus) avatarUploadStatus.textContent = "Compressing & uploading image...";
        try {
            const file = await compressImageFile(rawFile, 256, 0.82);
            const formData = new FormData();
            formData.append("file", file);
            const res = await apiRequest(`/users/${userId}/avatar`, {
                method: "POST",
                body: formData,
            });
            const newUrl = res && res.profilePictureUrl ? res.profilePictureUrl : "";
            if (newUrl) {
                localStorage.setItem("userProfilePicture", newUrl);
            }
            const currentName = localStorage.getItem("userName") || "User";
            renderDashboardAvatar(currentName, newUrl);
            updateModalAvatarPreview(currentName, newUrl);
            showToast("Profile picture updated successfully!", "success");
            if (avatarUploadStatus) avatarUploadStatus.textContent = "";
        } catch (err) {
            showToast(err.message || "Failed to upload profile picture.", "error");
            if (avatarUploadStatus) avatarUploadStatus.textContent = "Upload failed.";
        } finally {
            webAvatarFileInput.value = "";
        }
    };

    webAvatarFileInput.addEventListener("change", handleFileSelect);
    modalAvatarBrowseBtn?.addEventListener("click", () => webAvatarFileInput.click());
    triggerAvatarUploadBtn?.addEventListener("click", () => webAvatarFileInput.click());

    removeAvatarBtn?.addEventListener("click", async () => {
        try {
            await apiRequest(`/users/${userId}/avatar`, { method: "DELETE" }).catch(async () => {
                await apiRequest(`/users/${userId}`, {
                    method: "PUT",
                    body: JSON.stringify({ profilePictureUrl: "" })
                });
            });
            localStorage.removeItem("userProfilePicture");
            const currentName = localStorage.getItem("userName") || "User";
            renderDashboardAvatar(currentName, "");
            updateModalAvatarPreview(currentName, "");
            showToast("Profile picture removed.", "info");
        } catch (err) {
            showToast(err.message || "Could not remove avatar.", "error");
        }
    });
}

if (editProfileBtn && editProfileModal) {
    editProfileBtn.addEventListener("click", (e) => {
        e.preventDefault();
        toggleProfileMenu(false);
        const currentName = localStorage.getItem("userName") || "";
        if (editProfileNameInput) {
            editProfileNameInput.value = currentName;
        }
        updateModalAvatarPreview(currentName, localStorage.getItem("userProfilePicture"));
        openModal(editProfileModal);
        setTimeout(() => editProfileNameInput?.focus(), 50);
    });

    const closeEditModal = () => closeModal(editProfileModal);
    closeEditProfileModalBtn?.addEventListener("click", closeEditModal);
    cancelEditProfileBtn?.addEventListener("click", closeEditModal);
    editProfileModal.addEventListener("click", (e) => {
        if (e.target === editProfileModal) closeEditModal();
    });

    editProfileForm?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const currentName = (localStorage.getItem("userName") || "").trim();
        const newName = editProfileNameInput?.value?.trim();
        if (newName === currentName) {
            closeEditModal();
            return;
        }
        if (!newName || newName.length < 2 || newName.length > 50) {
            showToast("Display name must be between 2 and 50 characters.", "warning");
            return;
        }
        const saveBtn = document.getElementById("saveEditProfileBtn");
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = "Saving...";
        }
        try {
            const res = await apiRequest(`/users/${userId}`, {
                method: "PUT",
                body: JSON.stringify({ name: newName })
            });
            const updatedName = (res && res.name) ? res.name : newName;
            localStorage.setItem("userName", updatedName);
            const userWelcomeText = document.getElementById("userWelcomeText");
            if (userWelcomeText) {
                userWelcomeText.textContent = `Welcome back, ${updatedName}`;
            }
            renderDashboardAvatar(updatedName, localStorage.getItem("userProfilePicture"));
            showToast("Profile name updated successfully!", "success");
            closeEditModal();
        } catch (err) {
            showToast(err.message || "Failed to update profile name.", "error");
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = "Save Changes";
            }
        }
    });
}

// Close modal on overlay click
elements.deleteAccountModal.addEventListener("click", (e) => {
    if (e.target === elements.deleteAccountModal) {
        closeModal(elements.deleteAccountModal);
        if (elements.deletePasswordInput) elements.deletePasswordInput.value = "";
        elements.deleteConfirmInput.value = "";
    }
});

// Confirm deletion — calls DELETE /api/users/{userId} with password confirmation
elements.confirmDeleteAccountBtn.addEventListener("click", async () => {
    const password = elements.deletePasswordInput ? elements.deletePasswordInput.value : "";
    if (!password) {
        showToast("Please enter your current password to confirm deletion.", "warning");
        elements.deletePasswordInput?.focus();
        return;
    }
    if (elements.deleteConfirmInput.value.trim() !== "DELETE") return;

    elements.confirmDeleteAccountBtn.classList.add("btn-loading");
    elements.confirmDeleteAccountBtn.style.pointerEvents = "none";

    try {
        await apiRequest(`/users/${userId}`, {
            method: "DELETE",
            body: JSON.stringify({ password: password }),
            skipAuthRedirect: true
        });
        localStorage.clear();
        window.location.href = "index.html";
    } catch (err) {
        showToast(err.message, "error");
        elements.confirmDeleteAccountBtn.classList.remove("btn-loading");
        elements.confirmDeleteAccountBtn.style.opacity = "1";
        elements.confirmDeleteAccountBtn.style.pointerEvents = "auto";
        if (elements.deletePasswordInput) {
            elements.deletePasswordInput.value = "";
            elements.deletePasswordInput.focus();
        }
    }
});

// Start
loadDashboard();

function formatFrequency(subscription) {
    return subscription.frequency === "CUSTOM"
        ? `Every ${subscription.intervalDays} day${subscription.intervalDays === 1 ? "" : "s"}`
        : (subscription.frequency || "MONTHLY").toLowerCase().replace(/^./, char => char.toUpperCase());
}

// --- RIPPLE EFFECT on primary / submit buttons ---
document.addEventListener("click", (e) => {
    const btn = e.target.closest(".btn-primary, button[type='submit']");
    if (!btn) return;
    const ripple = document.createElement("span");
    ripple.className = "btn-ripple";
    const rect = btn.getBoundingClientRect();
    ripple.style.left = (e.clientX - rect.left - 4) + "px";
    ripple.style.top  = (e.clientY - rect.top  - 4) + "px";
    btn.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
});


// =========================================================================
// EXECUTIVE CASH FLOW & INFLOW / SAVINGS GOVERNANCE
// =========================================================================

function updateCashFlowMetrics(expenses, incomes, savingsGoals) {
    document.querySelectorAll(".grid-4-metrics .metric-card").forEach(card => card.classList.remove("is-loading"));
    // Income excludes reimbursements; money that came back reduces spending instead.
    const totalSpent = window.MoneyFlow.netSpent(expenses || [], incomes || []);
    const totalIncome = window.MoneyFlow.earnedTotal(incomes || []);
    const netCashFlow = totalIncome - totalSpent;
    // The monthly panel always reads the full data set, even when the cards show a filtered view.
    window.DashboardMoneyFlow?.render(allExpenses, allIncomes, allSavingsGoals);
    const recurringIncomes = (incomes || []).filter(i => i.isRecurring || i.recurring).length;
    const savingsRate = totalIncome > 0 ? ((netCashFlow / totalIncome) * 100) : 0;
    const totalSaved = (savingsGoals || []).reduce((acc, curr) => acc + Number(curr.currentAmount || 0), 0);

    const totalIncomeEl = document.getElementById("totalIncomeAmount");
    if (totalIncomeEl) animateNumber(totalIncomeEl, totalIncome, true);

    const incomeCountBadge = document.getElementById("incomeCountBadge");
    if (incomeCountBadge) incomeCountBadge.textContent = `${(incomes || []).length} Inflow${(incomes || []).length === 1 ? "" : "s"}`;

    const recurringIncomeText = document.getElementById("recurringIncomeText");
    if (recurringIncomeText) recurringIncomeText.textContent = `${recurringIncomes} recurring stream${recurringIncomes === 1 ? "" : "s"}`;

    const netCashFlowEl = document.getElementById("netCashFlowAmount");
    if (netCashFlowEl) {
        animateNumber(netCashFlowEl, netCashFlow, true, true);
        netCashFlowEl.style.color = "";
    }

    const netFlowBadge = document.getElementById("netFlowBadge");
    if (netFlowBadge) {
        if (netCashFlow > 0) {
            netFlowBadge.textContent = "Surplus";
            netFlowBadge.className = "status-badge badge-netflow";
        } else if (netCashFlow < 0) {
            netFlowBadge.textContent = "Deficit";
            netFlowBadge.className = "status-badge badge-netflow";
        } else {
            netFlowBadge.textContent = "Balanced";
            netFlowBadge.className = "status-badge badge-netflow";
        }
    }

    const savingsRateEl = document.getElementById("savingsRateValue");
    if (savingsRateEl) {
        animatePercent(savingsRateEl, savingsRate);
        savingsRateEl.style.color = "";
    }

    const savingsGoalBadge = document.getElementById("savingsGoalBadge");
    if (savingsGoalBadge) {
        savingsGoalBadge.textContent = `${(savingsGoals || []).length} Goal${(savingsGoals || []).length === 1 ? "" : "s"}`;
    }

    const totalSavedProgress = document.getElementById("totalSavedProgress");
    if (totalSavedProgress) {
        totalSavedProgress.textContent = `Saved: ${formatCurrency(totalSaved)}`;
    }

    const totalGoalTarget = (savingsGoals || []).reduce((acc, curr) => acc + Number(curr.targetAmount || 0), 0);
    const goalCompletion = totalGoalTarget > 0
        ? Math.min(100, Math.max(0, (totalSaved / totalGoalTarget) * 100))
        : Math.min(100, Math.max(0, savingsRate));
    const savingsMiniBarFill = document.getElementById("savingsMiniBarFill");
    if (savingsMiniBarFill) {
        savingsMiniBarFill.style.width = `${goalCompletion.toFixed(1)}%`;
    }
    const savingsMiniBarLabel = document.getElementById("savingsMiniBarLabel");
    if (savingsMiniBarLabel) {
        savingsMiniBarLabel.textContent = totalGoalTarget > 0
            ? `${goalCompletion.toFixed(0)}% of ${formatCurrency(totalGoalTarget)} target`
            : `${Math.max(0, savingsRate).toFixed(0)}% monthly net retention`;
    }

    let dailyBurnEl = document.getElementById("dailyBurnRate");
    if (!dailyBurnEl) {
        const burnBadge = document.getElementById("burnRateBadge");
        if (burnBadge) {
            burnBadge.innerHTML = 'Burn: <span id="dailyBurnRate"></span>';
            dailyBurnEl = document.getElementById("dailyBurnRate");
        }
    }
    if (dailyBurnEl && (dailyBurnEl.querySelector(".skeleton") || dailyBurnEl.textContent.trim() === "" || dailyBurnEl.textContent.includes("—"))) {
        const now = new Date();
        const currentDay = Math.max(now.getDate(), 1);
        const currentMonthExpenses = (expenses || []).filter(e => {
            const d = new Date(e.expenseDate);
            return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
        });
        const currentMonthSpent = currentMonthExpenses.reduce((acc, curr) => acc + Number(curr.amount || 0), 0);
        const dailyBurn = currentMonthSpent / currentDay;
        dailyBurnEl.textContent = `${formatCurrency(dailyBurn)} / day`;
    }
}

function formatGoalFrequency(freq, interval) {
    if (!freq) return "Monthly";
    switch ((freq || "").toUpperCase()) {
        case "DAILY": return "Daily";
        case "WEEKLY": return "Weekly";
        case "BI_WEEKLY":
        case "BIWEEKLY": return "Bi-Weekly";
        case "MONTHLY": return "Monthly";
        case "YEARLY": return "Yearly";
        case "CUSTOM": return interval ? `Every ${interval}d` : "Custom";
        default: return "Monthly";
    }
}

function formatIncomeFrequency(freq, interval) {
    if (!freq) return "Monthly";
    switch ((freq || "").toUpperCase()) {
        case "DAILY": return "Daily";
        case "WEEKLY": return "Weekly";
        case "MONTHLY": return "Monthly";
        case "YEARLY": return "Yearly";
        case "CUSTOM": return interval ? `Every ${interval}d` : "Custom";
        default: return "Monthly";
    }
}

// currentIncomeFilter is declared in top-level state
function applyIncomeFilters() {
    const listEl = document.getElementById("incomeList");
    if (!listEl) return;

    if (!allIncomes || allIncomes.length === 0) {
        listEl.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="opacity-85"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M15 9.5a2.5 2.5 0 0 0-5 0c0 3 5 2 5 5a2.5 2.5 0 0 1-5 0"/></svg></div>
                <div class="empty-state-title">No income records logged yet</div>
                <div class="empty-state-sub">Click <strong>Record Income</strong> above to track your salary, investments, client retainers, or other inflows.</div>
            </div>`;
        return;
    }

    let filtered = [...allIncomes];
    const search = (elements.filterSearch?.value || document.getElementById("incomeSearchInput")?.value || "").toLowerCase().trim();

    const startDate = document.getElementById("incomeFilterStartDate")?.value || "";
    let endDate = document.getElementById("incomeFilterEndDate")?.value || "";
    const frequency = document.getElementById("incomeFilterFrequency")?.value || "all";
    const sort = document.getElementById("incomeFilterSort")?.value || "date-desc";

    if (startDate && endDate && startDate > endDate) {
        showToast("Income start date cannot be after end date.", "error");
        const endInput = document.getElementById("incomeFilterEndDate");
        if (endInput) endInput.value = "";
        endDate = "";
    }

    // 1. Search filter
    if (search) {
        filtered = filtered.filter(inc =>
            (inc.source && inc.source.toLowerCase().includes(search)) ||
            (inc.description && inc.description.toLowerCase().includes(search))
        );
    }

    // 2. Type quick pill filter
    if (currentIncomeFilter === 'recurring') {
        filtered = filtered.filter(inc => inc.isRecurring || inc.recurring);
    } else if (currentIncomeFilter === 'one-time') {
        filtered = filtered.filter(inc => !(inc.isRecurring || inc.recurring));
    }

    // 3. Frequency filter
    if (frequency !== 'all') {
        filtered = filtered.filter(inc => {
            if (!(inc.isRecurring || inc.recurring)) return false;
            const incFreq = (inc.frequency || "MONTHLY").toUpperCase();
            return incFreq === frequency;
        });
    }

    // 4. Date range filter
    if (startDate) {
        filtered = filtered.filter(inc => (inc.incomeDate || '').split('T')[0] >= startDate);
    }
    if (endDate) {
        filtered = filtered.filter(inc => (inc.incomeDate || '').split('T')[0] <= endDate);
    }

    // 5. Sorting
    filtered.sort((a, b) => {
        if (sort === 'date-desc') {
            const dDiff = new Date(b.incomeDate) - new Date(a.incomeDate);
            if (dDiff !== 0) return dDiff;
            return (b.id || 0) - (a.id || 0);
        }
        if (sort === 'date-asc') {
            const dDiff = new Date(a.incomeDate) - new Date(b.incomeDate);
            if (dDiff !== 0) return dDiff;
            return (a.id || 0) - (b.id || 0);
        }
        if (sort === 'amount-desc') return (Number(b.amount) || 0) - (Number(a.amount) || 0);
        if (sort === 'amount-asc') return (Number(a.amount) || 0) - (Number(b.amount) || 0);
        return 0;
    });

    renderIncomesTableOnly(filtered);
}
window.applyIncomeFilters = applyIncomeFilters;

function getIncomeSourceSvg(source) {
    const s = (source || '').toLowerCase();
    const st = 'class="svg-block-center"';
    if (s.includes('salary') || s.includes('paycheck') || s.includes('wage') || s.includes('job') || s.includes('employer')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`;
    }
    if (s.includes('freelance') || s.includes('contract') || s.includes('consult') || s.includes('client') || s.includes('gig')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="2" y1="20" x2="22" y2="20"/></svg>`;
    }
    if (s.includes('invest') || s.includes('stock') || s.includes('equity') || s.includes('mutual') || s.includes('crypto') || s.includes('trading')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
    }
    if (s.includes('dividend') || s.includes('interest') || s.includes('yield') || s.includes('capital gain')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/></svg>`;
    }
    if (s.includes('rental') || s.includes('rent') || s.includes('real estate') || s.includes('property') || s.includes('tenant') || s.includes('airbnb')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>`;
    }
    if (s.includes('business') || s.includes('sales') || s.includes('revenue') || s.includes('store') || s.includes('commerce') || s.includes('shop')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`;
    }
    if (s.includes('bonus') || s.includes('commission') || s.includes('incentive') || s.includes('prize') || s.includes('reward')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><circle cx="12" cy="8" r="6"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>`;
    }
    if (s.includes('gift') || s.includes('grant') || s.includes('allowance') || s.includes('scholarship') || s.includes('donation')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>`;
    }
    if (s.includes('refund') || s.includes('reimburse') || s.includes('cashback') || s.includes('tax refund')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`;
    }
    if (s.includes('pension') || s.includes('retirement') || s.includes('social security') || s.includes('401k') || s.includes('ira')) {
        return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><line x1="3" y1="21" x2="21" y2="21"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="12 3 2 10 22 10 12 3"/><line x1="6" y1="10" x2="6" y2="21"/><line x1="10" y1="10" x2="10" y2="21"/><line x1="14" y1="10" x2="14" y2="21"/><line x1="18" y1="10" x2="18" y2="21"/></svg>`;
    }
    return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${st}><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;
}
function getIncomeSourceEmoji(source) {
    return getIncomeSourceSvg(source);
}
window.getIncomeSourceSvg = getIncomeSourceSvg;
window.getIncomeSourceEmoji = getIncomeSourceEmoji;

function renderIncomesTableOnly(incomes) {
    const listEl = document.getElementById("incomeList");
    if (!listEl) return;
    if (!listEl.__incomeResetDelegated) {
        listEl.__incomeResetDelegated = true;
        listEl.addEventListener("click", (e) => {
            const btn = e.target.closest("button[data-action=\"reset-income-filters\"]");
            if (btn && listEl.contains(btn)) {
                resetIncomeFilters();
            }
        });
    }

    if (!incomes || incomes.length === 0) {
        const isFiltered = (allIncomes && allIncomes.length > 0);
        if (isFiltered) {
            listEl.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="opacity-85"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></div>
                    <div class="empty-state-title">No matching incomes found</div>
                    <div class="empty-state-sub">Try adjusting your search query, cadence filter, or date range.</div>
                    <button type="button" class="btn-icon btn-text-icon btn-reset-income-filters" data-action="reset-income-filters">
                        <span>Clear Income Filters</span>
                    </button>
                </div>`;
        } else {
            listEl.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon"><svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="opacity-85"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M15 9.5a2.5 2.5 0 0 0-5 0c0 3 5 2 5 5a2.5 2.5 0 0 1-5 0"/></svg></div>
                    <div class="empty-state-title">No income records logged yet</div>
                    <div class="empty-state-sub">Click <strong>Record Income</strong> above to track your salary, investments, client retainers, or other inflows.</div>
                </div>`;
        }
        return;
    }

    listEl.innerHTML = `
        <div class="income-list-stream">
            ${incomes.map((inc, idx) => {
                const isRec = !!(inc.isRecurring || inc.recurring);
                const freqLabel = formatIncomeFrequency(inc.frequency, inc.intervalDays);
                const delay = Math.min(idx * 0.03, 0.35);
                return `
                <div class="expense-item income-item table-row-stagger border-l-inflow" data-delay="${delay}">
                    <div class="income-emoji-box income-emoji-box-styled" title="${escapeHtml(inc.source || 'Income')}">
                        ${getIncomeSourceEmoji(inc.source)}
                    </div>
                    <div class="expense-info">
                        <div class="income-title-row">
                            <h4 class="expense-title income-title-h4">${escapeHtml(inc.source || "Income")}</h4>
                            ${incomeClassificationTags(inc)}
                        </div>
                        ${inc.description ? `<div class="income-desc-text income-desc-text-styled" title="${escapeHtml(inc.description)}">${escapeHtml(inc.description)}</div>` : ''}
                        <div class="expense-meta">
                            <span>${formatDate(inc.incomeDate)}</span>
                            ${isRec 
                                ? `<span class="status-badge badge-success badge-recurring-inflow"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg> Recurring (${freqLabel})</span>` 
                                : '<span class="status-badge badge-neutral badge-onetime-inflow"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg> One-Time</span>'}
                        </div>
                    </div>
                    <div class="expense-actions-col">
                        <div class="expense-amount amount-inflow">
                            +${formatCurrency(inc.amount)}
                        </div>
                        <div class="expense-item-actions">
                            <button type="button" class="btn-edit edit-income-btn" data-inc-id="${inc.id}" data-inc-source="${escapeHtml(inc.source || "")}" data-inc-amount="${inc.amount || 0}" data-inc-date="${inc.incomeDate || ""}" data-inc-desc="${escapeHtml(inc.description || "")}" data-inc-recurring="${isRec}" data-inc-freq="${escapeHtml(inc.frequency || "MONTHLY")}" data-inc-interval="${inc.intervalDays || 1}" data-inc-kind="${escapeHtml(inc.kind || "")}" data-inc-month="${escapeHtml(inc.countsTowardMonth || "")}" data-inc-cat="${inc.reimbursedCategoryId || ""}" title="Edit Income">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                            </button>
                            <button type="button" class="btn-delete delete-income-btn" data-income-id="${inc.id}" title="Delete Income">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                            </button>
                        </div>
                    </div>
                </div>
                `;}).join("")}
        </div>
    `;
    listEl.querySelectorAll('.income-item[data-delay]').forEach(el => {
        el.style.animationDelay = `${el.dataset.delay}s`;
    });

    listEl.querySelectorAll(".edit-income-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const modal = document.getElementById("incomeModal");
            if (!modal) return;
            document.getElementById("incomeId").value = btn.getAttribute("data-inc-id") || "";
            document.getElementById("incomeSource").value = btn.getAttribute("data-inc-source") || "";
            document.getElementById("incomeAmount").value = btn.getAttribute("data-inc-amount") || "";
            document.getElementById("incomeDate").value = btn.getAttribute("data-inc-date") || new Date().toISOString().split("T")[0];
            document.getElementById("incomeDesc").value = btn.getAttribute("data-inc-desc") || "";
            setIncomeClassification(btn.getAttribute("data-inc-kind"), btn.getAttribute("data-inc-month"), btn.getAttribute("data-inc-cat"));

            const isRec = btn.getAttribute("data-inc-recurring") === "true";
            const incRecEl = document.getElementById("incomeIsRecurring");
            if (incRecEl) incRecEl.checked = isRec;

            const freq = btn.getAttribute("data-inc-freq") || "MONTHLY";
            const interval = btn.getAttribute("data-inc-interval") || "1";
            const incFreqEl = document.getElementById("incomeRecurringFrequency");
            if (incFreqEl) incFreqEl.value = freq;
            const incIntervalEl = document.getElementById("incomeRecurringIntervalDays");
            if (incIntervalEl) incIntervalEl.value = interval;

            const incRecOptions = document.getElementById("incomeRecurringOptions");
            if (incRecOptions) {
                incRecOptions.hidden = !isRec;
                incRecOptions.style.display = isRec ? "flex" : "none";
            }
            const incCustomWrap = document.getElementById("incomeCustomIntervalWrap");
            if (incCustomWrap) {
                const isCustom = freq === "CUSTOM";
                incCustomWrap.hidden = !(isRec && isCustom);
                incCustomWrap.style.display = (isRec && isCustom) ? "flex" : "none";
            }

            const titleEl = document.getElementById("incomeModalTitle");
            if (titleEl) titleEl.textContent = "Edit Income Stream";
            openModal(modal);
        });
    });

    listEl.querySelectorAll(".delete-income-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const incId = btn.getAttribute("data-income-id");
            if (!(await window.appConfirm("Are you sure you want to delete this income stream?"))) return;
            try {
                setLoading(true, "Deleting income...");
                await apiRequest(`/incomes/${incId}/user/${userId}`, { method: "DELETE" });
                showToast("Income record deleted.", "success");
                await loadDashboard(true);
            } catch (err) {
                showToast(err.message || "Failed to delete income", "error");
            } finally {
                setLoading(false);
            }
        });
    });
}

function openEditSavingsGoal(goalId) {
    const goal = (allSavingsGoals || []).find(g => String(g.id) === String(goalId));
    if (!goal || !savingsGoalModal) return;
    document.getElementById("goalId").value = goal.id;
    document.getElementById("goalName").value = goal.name || "";
    document.getElementById("goalTargetAmount").value = goal.targetAmount || "";
    document.getElementById("goalCurrentAmount").value = goal.currentAmount || "0";
    document.getElementById("goalTargetDate").value = goal.targetDate || "";
    
    const recCheck = document.getElementById("goalIsRecurring");
    const recFields = document.getElementById("goalRecurringFields");
    const isRec = !!goal.isRecurring;
    if (recCheck) recCheck.checked = isRec;
    if (recFields) {
        recFields.style.display = isRec ? "block" : "none";
        recFields.hidden = !isRec;
        recFields.classList.toggle("d-none", !isRec);
    }
    const recAmt = document.getElementById("goalRecurringAmount");
    if (recAmt) recAmt.value = goal.recurringAmount || "";
    const goalFreq = document.getElementById("goalFrequency");
    if (goalFreq) {
        goalFreq.value = goal.frequency || "MONTHLY";
        if (window.syncCustomSelect) window.syncCustomSelect(goalFreq);
    }
    const customWrap = document.getElementById("goalCustomIntervalWrap");
    if (customWrap) {
        const isCustom = goal.frequency === "CUSTOM";
        customWrap.style.display = isCustom ? "block" : "none";
        customWrap.hidden = !isCustom;
        const intervalInput = document.getElementById("goalRecurringIntervalDays");
        if (intervalInput) intervalInput.value = goal.intervalDays || 30;
    }
    const title = document.getElementById("savingsGoalModalTitle");
    if (title) title.textContent = "Edit Savings Goal";
    openModal(savingsGoalModal);
}
window.openEditSavingsGoal = openEditSavingsGoal;

function renderIncomes(incomes) {
    allIncomes = Array.isArray(incomes) ? incomes : [];
    applyIncomeFilters();
    updateStreamBadges();
}
window.renderIncomes = renderIncomes;

function renderSavingsSkeleton() {
    const container = document.getElementById("savingsGoalsList");
    if (!container) return;
    container.innerHTML = Array.from({ length: 3 }, () =>
        `<div class="skeleton skeleton-card"></div>`
    ).join('');
}
window.renderSavingsSkeleton = renderSavingsSkeleton;

function renderSavingsGoals(goals) {
    const container = document.getElementById("savingsGoalsList");
    if (!container) return;

    if (!container.__goalsDelegated) {
        container.__goalsDelegated = true;
        container.addEventListener("click", (e) => {
            const btn = e.target.closest("button[data-action]");
            if (!btn || !container.contains(btn)) return;
            const action = btn.getAttribute("data-action");
            if (action === "create-goal") {
                document.getElementById("addGoalBtn")?.click();
            } else if (action === "quick-template") {
                const name = btn.getAttribute("data-name") || "";
                const target = btn.getAttribute("data-target") || "";
                const nameInput = document.getElementById("goalName");
                const targetInput = document.getElementById("goalTargetAmount");
                const currentInput = document.getElementById("goalCurrentAmount");
                if (nameInput) nameInput.value = name;
                if (targetInput) targetInput.value = target;
                if (currentInput) currentInput.value = "0";
                const modal = document.getElementById("savingsGoalModal");
                if (modal && typeof openModal === "function") {
                    openModal(modal);
                } else {
                    document.getElementById("addGoalBtn")?.click();
                }
            }
        });
    }

    allSavingsGoals = Array.isArray(goals) ? goals : [];
    if (!allSavingsGoals || allSavingsGoals.length === 0) {
        container.innerHTML = `
            <div class="empty-state-compact goal-empty-compact">
                <p class="goal-empty-title">No savings goals configured yet</p>
                <span class="goal-empty-desc">Set targets for emergency reserves, investments, or milestones.</span>
                <button type="button" class="btn-primary btn-small btn-create-goal" data-action="create-goal">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>Create Savings Goal</span>
                </button>
            </div>`;
        return;
    }

    container.innerHTML = goals.map((goal, idx) => {
        const target = Number(goal.targetAmount || 0);
        const current = Number(goal.currentAmount || 0);
        const ratio = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
        const isCompleted = current >= target;

        return `
            <div class="card savings-goal-card hover-lift table-row-stagger goal-card-styled" data-delay="${Math.min(idx * 45, 450)}">
                <div class="goal-header-row">
                    <div>
                        <h4 class="goal-name-title">${escapeHtml(goal.name || "Savings Goal")}</h4>
                        <span class="goal-target-date">Target: ${goal.targetDate || "Flexible"}</span>
                        ${goal.isRecurring ? `
                            <div class="goal-recurring-badge">
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="svg-inline-tight"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg><strong>${formatCurrency(goal.recurringAmount)}</strong> / ${escapeHtml(formatGoalFrequency(goal.frequency, goal.intervalDays))}
                                ${goal.nextDueDate ? `• Next: ${formatDate(goal.nextDueDate)}` : ''}
                            </div>
                        ` : ''}
                    </div>
                    ${isCompleted 
                        ? '<span class="status-badge badge-success badge-pulse-glow font-11-inline-flex">Completed <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>'
                        : `<span class="status-badge badge-warning font-11">${ratio}% Achieved</span>`}
                </div>
                
                <div class="goal-progress-wrap">
                    <div class="goal-progress-values">
                        <span class="goal-current-val">${formatCurrency(current)}</span>
                        <span class="goal-target-val">${formatCurrency(target)}</span>
                    </div>
                    <div class="goal-progress-track">
                        <div class="goal-progress-fill" data-target-width="${ratio}%"></div>
                    </div>
                </div>

                <div class="goal-actions-row">
                    <button class="btn-primary btn-small deposit-goal-btn btn-deposit-gold" data-goal-id="${goal.id}" data-goal-name="${escapeHtml(goal.name)}">
                        + Deposit
                    </button>
                    <div class="goal-edit-delete-group">
                        <button class="btn-icon btn-edit edit-goal-btn" data-goal-id="${goal.id}" title="Edit Goal" aria-label="Edit savings goal">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                        </button>
                        <button class="btn-icon btn-delete delete-goal-btn" data-goal-id="${goal.id}" title="Delete Goal" aria-label="Delete savings goal">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join("");
    container.querySelectorAll('.savings-goal-card[data-delay]').forEach(el => {
        el.style.animationDelay = `${el.dataset.delay}ms`;
    });
    container.querySelectorAll('.goal-progress-fill[data-target-width]').forEach(el => {
        el.style.width = el.getAttribute('data-target-width');
    });

    requestAnimationFrame(() => {
        container.querySelectorAll(".goal-progress-fill").forEach(fill => {
            const tw = fill.getAttribute("data-target-width");
            if (tw) fill.style.width = tw;
        });
    });

    container.querySelectorAll(".deposit-goal-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const goalId = btn.getAttribute("data-goal-id");
            const goalName = btn.getAttribute("data-goal-name");
            document.getElementById("depositGoalId").value = goalId;
            const depositTitle = document.getElementById("savingsDepositTitle");
            if (depositTitle) {
                depositTitle.textContent = `Contribute to ${goalName}`;
            }
            document.getElementById("depositAmount").value = "";
            openModal(document.getElementById("savingsDepositModal"));
        });
    });

    container.querySelectorAll(".edit-goal-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const goalId = btn.getAttribute("data-goal-id");
            openEditSavingsGoal(goalId);
        });
    });

    container.querySelectorAll(".delete-goal-btn").forEach(btn => {
        btn.addEventListener("click", async () => {
            const goalId = btn.getAttribute("data-goal-id");
            if (!(await window.appConfirm("Are you sure you want to delete this savings goal?"))) return;
            try {
                setLoading(true, "Deleting savings goal...");
                await apiRequest(`/savings/goals/${goalId}/user/${userId}`, { method: "DELETE" });
                showToast("Savings goal deleted.", "success");
                await loadDashboard(true);
            } catch (err) {
                showToast(err.message || "Failed to delete savings goal", "error");
            } finally {
                setLoading(false);
            }
        });
    });
}
window.renderSavingsGoals = renderSavingsGoals;

// Income Modal & Form
const incomeModal = document.getElementById("incomeModal");
const incomeForm = document.getElementById("incomeForm");
const openIncomeModalBtn = document.getElementById("openIncomeModalBtn");
const addIncomeTableBtn = document.getElementById("addIncomeTableBtn");
const closeIncomeModalBtn = document.getElementById("closeIncomeModalBtn");

function openNewIncomeModal() {
    const modal = document.getElementById("incomeModal") || incomeModal;
    if (!modal) return;
    const form = document.getElementById("incomeForm") || incomeForm;
    if (form) form.reset();
    const idEl = document.getElementById("incomeId");
    if (idEl) idEl.value = "";
    const srcEl = document.getElementById("incomeSource");
    if (srcEl) srcEl.value = "";
    const amtEl = document.getElementById("incomeAmount");
    if (amtEl) amtEl.value = "";
    const dateEl = document.getElementById("incomeDate");
    if (dateEl) dateEl.value = new Date().toISOString().split("T")[0];
    const descEl = document.getElementById("incomeDesc");
    if (descEl) descEl.value = "";
    setIncomeClassification("", "", "");
    const recEl = document.getElementById("incomeIsRecurring");
    if (recEl) recEl.checked = false;
    const incFreqEl = document.getElementById("incomeRecurringFrequency");
    if (incFreqEl) incFreqEl.value = "MONTHLY";
    const incIntervalEl = document.getElementById("incomeRecurringIntervalDays");
    if (incIntervalEl) incIntervalEl.value = "1";
    updateIncomeRecurrenceUI();
    const titleEl = document.getElementById("incomeModalTitle");
    if (titleEl) titleEl.textContent = "Record Income";
    openModal(modal);
}
window.openNewIncomeModal = openNewIncomeModal;

openIncomeModalBtn?.addEventListener("click", openNewIncomeModal);
addIncomeTableBtn?.addEventListener("click", openNewIncomeModal);
closeIncomeModalBtn?.addEventListener("click", () => closeModal(incomeModal));
incomeModal?.addEventListener("click", (e) => {
    if (e.target === incomeModal) closeModal(incomeModal);
});

// Income recurrence visibility toggles
const incomeIsRecurringEl = document.getElementById("incomeIsRecurring");
const incomeRecurringOptionsEl = document.getElementById("incomeRecurringOptions");
const incomeRecurringFrequencyEl = document.getElementById("incomeRecurringFrequency");
const incomeCustomIntervalWrapEl = document.getElementById("incomeCustomIntervalWrap");

function syncIncomeRecurringIntervalVisibility() {
    if (!incomeCustomIntervalWrapEl) return;
    const isChecked = incomeIsRecurringEl ? incomeIsRecurringEl.checked : false;
    const isCustom = incomeRecurringFrequencyEl ? (incomeRecurringFrequencyEl.value === "CUSTOM") : false;
    const shouldShow = isChecked && isCustom;
    incomeCustomIntervalWrapEl.hidden = !shouldShow;
    incomeCustomIntervalWrapEl.classList.toggle("d-none", !shouldShow);
    incomeCustomIntervalWrapEl.style.display = shouldShow ? "flex" : "none";
}

function updateIncomeRecurrenceUI() {
    const isChecked = incomeIsRecurringEl ? incomeIsRecurringEl.checked : false;
    if (incomeRecurringOptionsEl) {
        incomeRecurringOptionsEl.hidden = !isChecked;
        incomeRecurringOptionsEl.classList.toggle("d-none", !isChecked);
        incomeRecurringOptionsEl.style.display = isChecked ? "flex" : "none";
    }
    syncIncomeRecurringIntervalVisibility();
}

// ---- Income classification: type, which month it counts toward, and what a reimbursement pays back
function refreshIncomeMonthOptions(selected) {
    const select = document.getElementById("incomeCountsToward");
    if (!select) return;
    const MoneyFlow = window.MoneyFlow;
    const base = MoneyFlow.monthKey(document.getElementById("incomeDate")?.value) || MoneyFlow.monthKey(new Date());
    const keep = selected !== undefined ? selected : select.value;
    const options = [
        ["", `Same month it is received (${MoneyFlow.monthLabel(base)})`],
        [MoneyFlow.shiftMonth(base, 1), `Next month (${MoneyFlow.monthLabel(MoneyFlow.shiftMonth(base, 1))})`],
        [MoneyFlow.shiftMonth(base, -1), `Previous month (${MoneyFlow.monthLabel(MoneyFlow.shiftMonth(base, -1))})`]
    ];
    if (keep && !options.some(([value]) => value === keep)) options.push([keep, MoneyFlow.monthLabel(keep)]);
    select.innerHTML = options.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
    select.value = options.some(([value]) => value === keep) ? keep : "";
    if (window.syncCustomSelect) window.syncCustomSelect(select);
}

function populateReimbursedCategories(selectedId) {
    const select = document.getElementById("incomeReimbursedCategory");
    if (!select) return;
    const options = (allCategories || [])
        .map(c => `<option value="${c.id}">${escapeHtml(c.name || "")}</option>`)
        .join("");
    select.innerHTML = `<option value="">The month as a whole</option>${options}`;
    select.value = selectedId ? String(selectedId) : "";
    if (window.syncCustomSelect) window.syncCustomSelect(select);
}

function syncIncomeKindUI() {
    const isReimbursement = document.getElementById("incomeKind")?.value === "REIMBURSEMENT";
    const categoryGroup = document.getElementById("incomeReimbursedGroup");
    if (categoryGroup) categoryGroup.hidden = !isReimbursement;
    // Money coming back is a one-off, never a recurring stream.
    const recurringWrap = incomeIsRecurringEl?.closest("label")?.parentElement;
    if (recurringWrap) recurringWrap.hidden = isReimbursement;
    if (isReimbursement && incomeIsRecurringEl?.checked) {
        incomeIsRecurringEl.checked = false;
        updateIncomeRecurrenceUI();
    }
}

/** Fill the three classification fields. The API reports the month a record counts toward even when it
 *  is simply the month of its date, so that case is shown as "same month". */
function setIncomeClassification(kind, countsTowardMonth, reimbursedCategoryId) {
    const kindEl = document.getElementById("incomeKind");
    if (kindEl) {
        kindEl.value = kind || "";
        if (window.syncCustomSelect) window.syncCustomSelect(kindEl);
    }
    const dateMonth = window.MoneyFlow.monthKey(document.getElementById("incomeDate")?.value);
    refreshIncomeMonthOptions(countsTowardMonth && countsTowardMonth !== dateMonth ? countsTowardMonth : "");
    populateReimbursedCategories(reimbursedCategoryId);
    syncIncomeKindUI();
}

/** Small tags on an income row: "Money back" and, when it was assigned elsewhere, the month it counts toward. */
function incomeClassificationTags(inc) {
    const MoneyFlow = window.MoneyFlow;
    const tags = [];
    if (MoneyFlow.kindOf(inc) === "REIMBURSEMENT") tags.push('<span class="income-tag income-tag--back">Money back</span>');
    const counted = MoneyFlow.effectiveMonth(inc);
    if (counted && counted !== MoneyFlow.monthKey(inc.incomeDate)) {
        tags.push(`<span class="income-tag income-tag--moved">Counts toward ${MoneyFlow.monthLabel(counted)}</span>`);
    }
    return tags.length ? `<span class="income-tags">${tags.join("")}</span>` : "";
}

document.getElementById("incomeKind")?.addEventListener("change", syncIncomeKindUI);
document.getElementById("incomeDate")?.addEventListener("change", () => refreshIncomeMonthOptions());

incomeIsRecurringEl?.addEventListener("change", updateIncomeRecurrenceUI);
incomeRecurringFrequencyEl?.addEventListener("change", syncIncomeRecurringIntervalVisibility);

// Income filters UI listeners
const toggleIncomeFiltersBtn = document.getElementById("toggleIncomeFiltersBtn");
const incomeFilterPanel = document.getElementById("incomeFilterPanel");
toggleIncomeFiltersBtn?.addEventListener("click", () => {
    if (!incomeFilterPanel) return;
    const isOpen = incomeFilterPanel.classList.toggle("active");
    toggleIncomeFiltersBtn.classList.toggle("active", isOpen);
});

const incomePillsBar = document.getElementById("incomePillsBar");
incomePillsBar?.querySelectorAll(".pill-chip").forEach(pill => {
    pill.addEventListener("click", () => {
        incomePillsBar.querySelectorAll(".pill-chip").forEach(p => p.classList.remove("active"));
        pill.classList.add("active");
        currentIncomeFilter = pill.getAttribute("data-income-filter") || "all";
        applyIncomeFilters();
    });
});

(document.getElementById("incomeSearchInput") || document.getElementById("filterSearch"))?.addEventListener("input", debounce(applyIncomeFilters, 250));
document.getElementById("incomeFilterStartDate")?.addEventListener("change", applyIncomeFilters);
document.getElementById("incomeFilterEndDate")?.addEventListener("change", applyIncomeFilters);
document.getElementById("incomeFilterFrequency")?.addEventListener("change", applyIncomeFilters);
document.getElementById("incomeFilterSort")?.addEventListener("change", applyIncomeFilters);

function resetIncomeFilters() {
    const searchInput = document.getElementById("incomeSearchInput") || document.getElementById("filterSearch");
    if (searchInput) searchInput.value = "";
    const startDate = document.getElementById("incomeFilterStartDate");
    if (startDate) startDate.value = "";
    const endDate = document.getElementById("incomeFilterEndDate");
    if (endDate) endDate.value = "";
    const freq = document.getElementById("incomeFilterFrequency");
    if (freq) {
        freq.value = "all";
        if (window.syncCustomSelect) window.syncCustomSelect(freq);
    }
    const sort = document.getElementById("incomeFilterSort");
    if (sort) {
        sort.value = "date-desc";
        if (window.syncCustomSelect) window.syncCustomSelect(sort);
    }

    incomePillsBar?.querySelectorAll(".pill-chip").forEach(p => {
        p.classList.toggle("active", p.getAttribute("data-income-filter") === "all");
    });
    currentIncomeFilter = "all";
    applyIncomeFilters();
}
window.resetIncomeFilters = resetIncomeFilters;
document.getElementById("resetIncomeFiltersBtn")?.addEventListener("click", resetIncomeFilters);

incomeForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    // FIXED: previously these getElementById calls had no null guards. If any form field
    // was missing (e.g. a future refactor removes one), the handler would throw and the
    // form would silently fail to submit. Now we cache the element references once and
    // null-guard each one. We also validate amount is a positive number before sending.
    const idEl = document.getElementById("incomeId");
    const isRecurringEl = document.getElementById("incomeIsRecurring");
    const sourceEl = document.getElementById("incomeSource");
    const amountEl = document.getElementById("incomeAmount");
    const dateEl = document.getElementById("incomeDate");
    const descEl = document.getElementById("incomeDesc");
    if (!sourceEl || !amountEl || !dateEl) {
        showToast("Income form is missing required fields. Please reload the page.", "error");
        return;
    }
    const id = idEl?.value || "";
    const isRecurring = isRecurringEl?.checked || false;
    const frequency = isRecurring ? (document.getElementById("incomeRecurringFrequency")?.value || "MONTHLY") : null;
    const intervalDays = (isRecurring && frequency === "CUSTOM")
        ? (Number.parseInt(document.getElementById("incomeRecurringIntervalDays")?.value, 10) || 1)
        : null;

    const amountVal = Number.parseFloat(amountEl.value);
    if (!Number.isFinite(amountVal) || amountVal <= 0) {
        showToast("Please enter a valid positive amount.", "error");
        amountEl.classList.add("is-invalid");
        return;
    }
    const dateVal = dateEl.value;
    if (!dateVal) {
        showToast("Please pick an income date.", "error");
        dateEl.classList.add("is-invalid");
        return;
    }
    const sourceVal = sourceEl.value.trim();
    if (!sourceVal) {
        showToast("Please enter an income source.", "error");
        sourceEl.classList.add("is-invalid");
        return;
    }

    const payload = {
        source: sourceVal,
        amount: amountVal,
        incomeDate: dateVal,
        description: (descEl?.value || "").trim(),
        isRecurring: isRecurring,
        frequency: frequency,
        intervalDays: intervalDays,
        kind: document.getElementById("incomeKind")?.value || "",
        countsTowardMonth: document.getElementById("incomeCountsToward")?.value || "",
        reimbursedCategoryId: document.getElementById("incomeKind")?.value === "REIMBURSEMENT"
            ? (Number(document.getElementById("incomeReimbursedCategory")?.value) || 0)
            : 0
    };

    const submitBtn = incomeForm.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    if (submitBtn) submitBtn.disabled = true;

    try {
        setLoading(true, id ? "Updating income..." : "Recording income...");
        if (id) {
            await apiRequest(`/incomes/${id}/user/${userId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            showToast("Income updated successfully.", "success");
        } else {
            await apiRequest(`/incomes/user/${userId}`, {
                method: "POST",
                body: JSON.stringify(payload)
            });
            celebrateSuccess(e.clientX, e.clientY);
            showToast("Income recorded successfully!", "success");
            // Confirm every NEW credit with its amount (edits do not notify).
            window.DashboardNotifications?.notifyTransactionRecorded({
                kind: "CREDIT",
                amount: payload.amount,
                label: payload.source,
                detail: payload.description
            });
        }
        closeModal(incomeModal);
        await loadDashboard(true);
    } catch (err) {
        showToast(err.message || "Failed to save income", "error");
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        setLoading(false);
    }
});

// Savings Goal Modal & Form
const savingsGoalModal = document.getElementById("savingsGoalModal");
const savingsGoalForm = document.getElementById("savingsGoalForm");
const addGoalBtn = document.getElementById("addGoalBtn");
const closeSavingsGoalModalBtn = document.getElementById("closeSavingsGoalModalBtn");

addGoalBtn?.addEventListener("click", () => {
    if (!savingsGoalModal) return;
    document.getElementById("goalId").value = "";
    document.getElementById("goalName").value = "";
    document.getElementById("goalTargetAmount").value = "";
    document.getElementById("goalCurrentAmount").value = "0";
    const targetD = new Date();
    targetD.setMonth(targetD.getMonth() + 6);
    document.getElementById("goalTargetDate").value = targetD.toISOString().split("T")[0];
    const recCheck = document.getElementById("goalIsRecurring");
    if (recCheck) recCheck.checked = false;
    const recFields = document.getElementById("goalRecurringFields");
    if (recFields) {
        recFields.style.display = "none";
        recFields.hidden = true;
        recFields.classList.add("d-none");
    }
    const recAmt = document.getElementById("goalRecurringAmount");
    if (recAmt) recAmt.value = "";
    const goalFreq = document.getElementById("goalFrequency");
    if (goalFreq) {
        goalFreq.value = "MONTHLY";
        if (window.syncCustomSelect) window.syncCustomSelect(goalFreq);
    }
    const customWrap = document.getElementById("goalCustomIntervalWrap");
    if (customWrap) {
        customWrap.style.display = "none";
        customWrap.hidden = true;
    }
    const intervalInput = document.getElementById("goalRecurringIntervalDays");
    if (intervalInput) intervalInput.value = "30";
    document.getElementById("savingsGoalModalTitle").textContent = "New Savings Goal";
    openModal(savingsGoalModal);
});

document.getElementById("goalIsRecurring")?.addEventListener("change", (e) => {
    const fields = document.getElementById("goalRecurringFields");
    if (fields) {
        fields.style.display = e.target.checked ? "block" : "none";
        fields.hidden = !e.target.checked;
        fields.classList.toggle("d-none", !e.target.checked);
        if (e.target.checked) {
            const targetVal = Number.parseFloat(document.getElementById("goalTargetAmount")?.value || 0);
            const recAmt = document.getElementById("goalRecurringAmount");
            if (recAmt && !recAmt.value && targetVal > 0) {
                recAmt.value = Math.round(targetVal / 12);
            }
            const freqVal = document.getElementById("goalFrequency")?.value;
            const customWrap = document.getElementById("goalCustomIntervalWrap");
            if (customWrap) {
                const isCustom = freqVal === "CUSTOM";
                customWrap.style.display = isCustom ? "block" : "none";
                customWrap.hidden = !isCustom;
            }
        }
    }
});

document.getElementById("goalFrequency")?.addEventListener("change", (e) => {
    const wrap = document.getElementById("goalCustomIntervalWrap");
    if (wrap) {
        const isCustom = e.target.value === "CUSTOM";
        wrap.style.display = isCustom ? "block" : "none";
        wrap.hidden = !isCustom;
    }
});

closeSavingsGoalModalBtn?.addEventListener("click", () => closeModal(savingsGoalModal));

savingsGoalForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("goalId")?.value || "";
    const goalNameEl = document.getElementById("goalName");
    const goalTargetEl = document.getElementById("goalTargetAmount");
    const goalCurrentEl = document.getElementById("goalCurrentAmount");
    const goalDateEl = document.getElementById("goalTargetDate");
    const goalNameVal = goalNameEl?.value?.trim() || "";
    const targetAmountVal = Number.parseFloat(goalTargetEl?.value);
    const currentAmountVal = Number.parseFloat(goalCurrentEl?.value || 0);
    const targetDateVal = goalDateEl?.value || "";

    [goalNameEl, goalTargetEl, goalDateEl].forEach(el => el?.classList.remove("is-invalid"));
    if (!goalNameVal) {
        showToast("Please enter a savings goal name.", "error");
        goalNameEl?.classList.add("is-invalid");
        return;
    }
    if (!Number.isFinite(targetAmountVal) || targetAmountVal <= 0) {
        showToast("Please enter a positive target amount.", "error");
        goalTargetEl?.classList.add("is-invalid");
        return;
    }
    if (!targetDateVal) {
        showToast("Please select a target date.", "error");
        goalDateEl?.classList.add("is-invalid");
        return;
    }

    const isRec = document.getElementById("goalIsRecurring")?.checked || false;
    const recAmount = isRec ? Number.parseFloat(document.getElementById("goalRecurringAmount")?.value || 0) : null;
    const recFreq = isRec ? (document.getElementById("goalFrequency")?.value || "MONTHLY") : null;
    const intervalDays = (isRec && recFreq === "CUSTOM")
        ? (Number.parseInt(document.getElementById("goalRecurringIntervalDays")?.value, 10) || 30)
        : null;

    const payload = {
        name: goalNameVal,
        targetAmount: targetAmountVal,
        currentAmount: Number.isFinite(currentAmountVal) ? currentAmountVal : 0,
        targetDate: targetDateVal,
        isRecurring: isRec,
        recurringAmount: recAmount,
        frequency: recFreq,
        intervalDays: intervalDays,
        nextDueDate: isRec ? new Date().toISOString().split("T")[0] : null
    };

    const submitBtn = savingsGoalForm.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    if (submitBtn) submitBtn.disabled = true;

    try {
        setLoading(true, id ? "Updating goal..." : "Creating savings goal...");
        if (id) {
            await apiRequest(`/savings/goals/${id}/user/${userId}`, {
                method: "PUT",
                body: JSON.stringify(payload)
            });
            showToast("Savings goal updated.", "success");
        } else {
            await apiRequest(`/savings/goals/user/${userId}`, {
                method: "POST",
                body: JSON.stringify(payload)
            });
            celebrateSuccess(e.clientX, e.clientY);
            showToast("Savings goal created!", "success");
        }
        closeModal(savingsGoalModal);
        await loadDashboard(true);
    } catch (err) {
        showToast(err.message || "Failed to save savings goal", "error");
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        setLoading(false);
    }
});

// Savings Deposit Modal & Form
const savingsDepositModal = document.getElementById("savingsDepositModal");
const savingsDepositForm = document.getElementById("savingsDepositForm");
const closeDepositModalBtn = document.getElementById("closeSavingsDepositModalBtn") || document.getElementById("closeDepositModalBtn");

closeDepositModalBtn?.addEventListener("click", () => closeModal(savingsDepositModal));
savingsDepositModal?.addEventListener("click", (e) => {
    if (e.target === savingsDepositModal) closeModal(savingsDepositModal);
});
savingsGoalModal?.addEventListener("click", (e) => {
    if (e.target === savingsGoalModal) closeModal(savingsGoalModal);
});

savingsDepositForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const goalId = document.getElementById("depositGoalId")?.value || "";
    const depositAmountEl = document.getElementById("depositAmount");
    const amount = Number.parseFloat(depositAmountEl?.value);
    depositAmountEl?.classList.remove("is-invalid");
    if (!goalId || !Number.isFinite(amount) || amount <= 0) {
        showToast("Please enter a positive deposit amount.", "error");
        depositAmountEl?.classList.add("is-invalid");
        return;
    }

    const submitBtn = savingsDepositForm.querySelector('button[type="submit"]');
    if (submitBtn?.disabled) return;
    if (submitBtn) submitBtn.disabled = true;

    try {
        setLoading(true, "Recording contribution...");
        await apiRequest(`/savings/goals/${goalId}/deposit/user/${userId}`, {
            method: "POST",
            body: JSON.stringify({ amount })
        });
        celebrateSuccess(e.clientX, e.clientY);
        showToast("Deposit contributed successfully!", "success");
        closeModal(savingsDepositModal);
        await loadDashboard(true);
    } catch (err) {
        showToast(err.message || "Deposit failed", "error");
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        setLoading(false);
    }
});

// Initialize custom calendar picker and accessible select controls
function bindDatePickerAutoPopups() {
    if (window.initCustomCalendarDatePicker) {
        window.initCustomCalendarDatePicker();
    }
    if (window.initAllCustomSelects) {
        window.initAllCustomSelects();
    }
}
document.addEventListener("DOMContentLoaded", bindDatePickerAutoPopups);
bindDatePickerAutoPopups();

// --- EXECUTIVE STATEMENT & INCOMES EXPORT / IMPORT CONTROLS ---
document.getElementById("exportReportPdfBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/reports/user/${userId}/export/pdf`, "executive_financial_statement.pdf", "Generating Complete Executive Financial Statement PDF...");
});

document.getElementById("exportIncomeExcelBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(
        `${API_BASE_URL}/incomes/user/${userId}/export/excel`,
        "incomes.xlsx",
        "Generating Incomes Excel Workbook...",
        () => exportIncomesClientSideExcel()
    );
});

document.getElementById("exportIncomeCsvBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/incomes/user/${userId}/export/csv`, "incomes.csv", "Exporting Incomes CSV...");
});

document.getElementById("exportIncomeJsonBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/incomes/user/${userId}/export/json`, "incomes.json", "Exporting Incomes JSON...");
});

document.getElementById("exportIncomePdfBtn")?.addEventListener("click", () => {
    void downloadAuthenticated(`${API_BASE_URL}/incomes/user/${userId}/export/pdf`, "incomes_report.pdf", "Generating Incomes PDF Report...");
});

const importIncomeBtn = document.getElementById("importIncomeBtn");
const importIncomeFileInput = document.getElementById("importIncomeFileInput");

importIncomeBtn?.addEventListener("click", () => importIncomeFileInput?.click());

importIncomeFileInput?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    const fname = file.name.toLowerCase();
    let endpoint = `/incomes/user/${userId}/import/csv`;
    if (fname.endsWith(".xlsx") || fname.endsWith(".xls")) {
        endpoint = `/incomes/user/${userId}/import/excel`;
    }

    try {
        TransferDock.show({
            filename: fname,
            mode: "import",
            status: "Uploading income spreadsheet..."
        });
        const data = await uploadFileWithProgress(`${API_BASE_URL}${endpoint}`, formData, (pct, loaded, total) => {
            const loadedKb = Math.round(loaded / 1024);
            const totalKb = Math.round(total / 1024);
            TransferDock.updateProgress(
                pct,
                `Uploading ${fname}`,
                `${pct}% · ${loadedKb} / ${totalKb} KB`
            );
        });
        TransferDock.updateProgress(98, "Parsing and committing income records...", "Database sync");
        TransferDock.complete(`Imported ${data.imported || 0} incomes`);
        showToast(data.message || "Incomes imported successfully!", "success");
        if (typeof window.clearApiCache === "function") window.clearApiCache();
        try { localStorage.removeItem(getCacheKey()); } catch (err) { console.debug("[Cache] LocalStorage removal fallback:", err.message); }
        await loadDashboard(true);
    } catch (err) {
        TransferDock.fail(err.message || "Import failed");
        showToast(err.message, "error");
    } finally {
        importIncomeFileInput.value = "";
    }
});

// --- MONTHLY FINANCIAL STATEMENT & PERIOD SELECTION SYSTEM ---
const ALL_REPORT_MONTHS = [
    { num: 1, name: "Jan", full: "January" },
    { num: 2, name: "Feb", full: "February" },
    { num: 3, name: "Mar", full: "March" },
    { num: 4, name: "Apr", full: "April" },
    { num: 5, name: "May", full: "May" },
    { num: 6, name: "Jun", full: "June" },
    { num: 7, name: "Jul", full: "July" },
    { num: 8, name: "Aug", full: "August" },
    { num: 9, name: "Sep", full: "September" },
    { num: 10, name: "Oct", full: "October" },
    { num: 11, name: "Nov", full: "November" },
    { num: 12, name: "Dec", full: "December" },
];

const reportDateNow = new Date();
const currentSystemYear = reportDateNow.getFullYear();
const currentSystemMonth = reportDateNow.getMonth() + 1; // 1-indexed

let periodStartYear = currentSystemYear;
let periodStartMonth = currentSystemMonth;
let periodAvailableYears = [currentSystemYear];

let selectedReportYear = currentSystemYear;
let selectedReportMonth = currentSystemMonth;
let viewedReportYear = currentSystemYear;
let viewedReportMonth = currentSystemMonth;
let cachedReportHtml = "";
let currentReportBlobUrl = null;

const monthlyReportPeriodModal = document.getElementById("monthlyReportPeriodModal");
const closePeriodModalBtn = document.getElementById("closePeriodModalBtn");
const reportYearChips = document.getElementById("reportYearChips");
const reportMonthGrid = document.getElementById("reportMonthGrid");
const reportSelectedPeriodText = document.getElementById("reportSelectedPeriodText");
const reportInceptionVal = document.getElementById("reportInceptionVal");

const periodViewReportBtn = document.getElementById("periodViewReportBtn");
const periodDownloadReportBtn = document.getElementById("periodDownloadReportBtn");
const periodEmailReportBtn = document.getElementById("periodEmailReportBtn");

const monthlyReportModal = document.getElementById("monthlyReportModal");
const viewMonthlyReportBtn = document.getElementById("viewMonthlyReportBtn");
const closeMonthlyReportModalBtn = document.getElementById("closeMonthlyReportModalBtn");
const changeReportPeriodBtn = document.getElementById("changeReportPeriodBtn");
const changeReportPeriodBtnLabel = document.getElementById("changeReportPeriodBtnLabel");
const monthlyReportMeta = document.getElementById("monthlyReportMeta");
const printReportBtn = document.getElementById("printReportBtn");
const downloadHtmlReportBtn = document.getElementById("downloadHtmlReportBtn");
const emailReportBtn = document.getElementById("emailReportBtn");
const monthlyReportFrame = document.getElementById("monthlyReportFrame");

function determineAccountInception() {
    const dates = [];
    if (Array.isArray(allExpenses)) {
        allExpenses.forEach(e => {
            const d = e.expenseDate || e.date;
            if (d) dates.push(d);
        });
    }
    if (Array.isArray(allIncomes)) {
        allIncomes.forEach(i => {
            const d = i.incomeDate || i.date;
            if (d) dates.push(d);
        });
    }
    dates.sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    if (dates.length > 0) {
        const earliest = new Date(dates[0]);
        const eYear = earliest.getFullYear();
        const eMonth = earliest.getMonth() + 1;
        if (!Number.isNaN(eYear) && eYear >= 2020 && eYear <= currentSystemYear) {
            periodStartYear = eYear;
            periodStartMonth = eMonth;
            const years = [];
            for (let y = eYear; y <= currentSystemYear; y++) {
                years.push(y);
            }
            periodAvailableYears = years.reverse();
            return;
        }
    }
    periodStartYear = currentSystemYear;
    periodStartMonth = 1;
    periodAvailableYears = [currentSystemYear];
}

function isPeriodMonthValid(monthNum, year) {
    if (year === currentSystemYear && monthNum > currentSystemMonth) {
        return false; // Future month
    }
    if (year === periodStartYear && monthNum < periodStartMonth) {
        return false; // Prior to inception
    }
    return true;
}

function renderPeriodPickerUI() {
    if (!reportYearChips || !reportMonthGrid) return;

    // Render Year Chips
    reportYearChips.replaceChildren();
    periodAvailableYears.forEach(y => {
        const isSelected = y === selectedReportYear;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `period-chip ${isSelected ? "active" : ""}`;
        chip.textContent = y;
        chip.addEventListener("click", () => {
            selectedReportYear = y;
            // Adjust selected month if invalid in new year
            if (selectedReportYear === currentSystemYear && selectedReportMonth > currentSystemMonth) {
                selectedReportMonth = currentSystemMonth;
            } else if (selectedReportYear === periodStartYear && selectedReportMonth < periodStartMonth) {
                selectedReportMonth = periodStartMonth;
            }
            renderPeriodPickerUI();
        });
        reportYearChips.appendChild(chip);
    });

    // Render Month Grid
    reportMonthGrid.replaceChildren();
    ALL_REPORT_MONTHS.forEach(m => {
        const isValid = isPeriodMonthValid(m.num, selectedReportYear);
        const isSelected = m.num === selectedReportMonth;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `period-month-chip ${isSelected ? "active" : ""} ${!isValid ? "disabled" : ""}`;
        chip.textContent = m.name;
        chip.title = m.full;
        if (!isValid) {
            chip.disabled = true;
        } else {
            chip.addEventListener("click", () => {
                selectedReportMonth = m.num;
                renderPeriodPickerUI();
            });
        }
        reportMonthGrid.appendChild(chip);
    });

    // Update Banner & Inception text
    const selectedMonthObj = ALL_REPORT_MONTHS.find(m => m.num === selectedReportMonth);
    const startMonthObj = ALL_REPORT_MONTHS.find(m => m.num === periodStartMonth);
    if (reportSelectedPeriodText && selectedMonthObj) {
        reportSelectedPeriodText.textContent = `${selectedMonthObj.full} ${selectedReportYear}`;
    }
    if (reportInceptionVal && startMonthObj) {
        reportInceptionVal.textContent = `${startMonthObj.full} ${periodStartYear}`;
    }
}

function setPeriodModalMode(mode) {
    const modalIcon = document.getElementById("periodModalIcon");
    const modalTitle = document.getElementById("periodModalTitle");
    const modalSubtitle = document.getElementById("periodModalSubtitle");
    const viewActions = document.getElementById("periodViewModeActions");
    const exportActions = document.getElementById("periodExportModeActions");

    if (mode === "export") {
        if (modalIcon) modalIcon.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
        if (modalTitle) modalTitle.textContent = "Export Monthly Summary";
        if (modalSubtitle) modalSubtitle.textContent = "Select statement period & format to download your financial records.";
        if (viewActions) {
            viewActions.hidden = true;
            viewActions.style.display = "none";
            viewActions.classList.add("d-none");
        }
        if (exportActions) {
            exportActions.hidden = false;
            exportActions.style.display = "block";
            exportActions.classList.remove("d-none");
        }
    } else {
        if (modalIcon) modalIcon.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>';
        if (modalTitle) modalTitle.textContent = "View Monthly Report";
        if (modalSubtitle) modalSubtitle.textContent = "Account inception:";
        if (viewActions) {
            viewActions.hidden = false;
            viewActions.style.display = "block";
            viewActions.classList.remove("d-none");
        }
        if (exportActions) {
            exportActions.hidden = true;
            exportActions.style.display = "none";
            exportActions.classList.add("d-none");
        }
    }
}

function openMonthlyReportPeriodModal(initialAction = "view") {
    if (!monthlyReportPeriodModal) return;
    determineAccountInception();
    // Default to current year and month if selected is invalid
    if (!isPeriodMonthValid(selectedReportMonth, selectedReportYear)) {
        selectedReportYear = currentSystemYear;
        selectedReportMonth = currentSystemMonth;
    }
    renderPeriodPickerUI();
    setPeriodModalMode(initialAction === "export" ? "export" : "view");
    openModal(monthlyReportPeriodModal);

    if (initialAction === "export") {
        setTimeout(() => periodDownloadReportBtn?.focus(), 50);
    } else {
        setTimeout(() => periodViewReportBtn?.focus(), 50);
    }
}

document.getElementById("periodSwitchToExportBtn")?.addEventListener("click", () => {
    setPeriodModalMode("export");
});

document.getElementById("periodSwitchToViewBtn")?.addEventListener("click", () => {
    setPeriodModalMode("view");
});

closePeriodModalBtn?.addEventListener("click", () => {
    closeModal(monthlyReportPeriodModal);
});

function applyLuxuryScrollbarToReportFrame(frame) {
    if (!frame) return;
    try {
        const doc = frame.contentDocument || frame.contentWindow?.document;
        if (!doc || !doc.head) return;
        let linkEl = doc.getElementById("custom-report-preview-scrollbars");
        if (!linkEl) {
            linkEl = doc.createElement("link");
            linkEl.id = "custom-report-preview-scrollbars";
            linkEl.rel = "stylesheet";
            linkEl.href = new URL("css/report-frame.css", window.location.href).href;
            doc.head.appendChild(linkEl);
        }
    } catch {
        // Cross-origin safety
    }
}

async function openMonthlyReportPreview(year = selectedReportYear, month = selectedReportMonth) {
    if (!monthlyReportModal) return;
    try {
        viewedReportYear = year;
        viewedReportMonth = month;
        const monthObj = ALL_REPORT_MONTHS.find(m => m.num === viewedReportMonth) || { name: `M${month}`, full: `Month ${month}` };

        setLoading(true, `Compiling financial report for ${monthObj.full} ${viewedReportYear}...`);
        const res = await window.BrowserSession.request(`${API_BASE_URL}/reports/monthly/user/${userId}/html?year=${viewedReportYear}&month=${viewedReportMonth}`, {
            headers: { "Accept": "text/html" }
        });
        if (!res.ok) throw new Error(`Failed to load monthly report (${res.status})`);
        cachedReportHtml = await res.text();
        if (monthlyReportFrame) {
            if (currentReportBlobUrl) {
                try { URL.revokeObjectURL(currentReportBlobUrl); } catch {}
                currentReportBlobUrl = null;
            }
            monthlyReportFrame.removeAttribute("srcdoc");
            let usedSrcdocFallback = false;
            const loadSrcdocFallback = () => {
                if (usedSrcdocFallback) return;
                usedSrcdocFallback = true;
                monthlyReportFrame.removeAttribute("src");
                monthlyReportFrame.srcdoc = cachedReportHtml;
            };
            monthlyReportFrame.onload = () => {
                if (!usedSrcdocFallback) {
                    try {
                        const doc = monthlyReportFrame.contentDocument || monthlyReportFrame.contentWindow?.document;
                        if (!doc || !doc.body || !doc.body.hasChildNodes()) {
                            loadSrcdocFallback();
                            return;
                        }
                    } catch {
                        loadSrcdocFallback();
                        return;
                    }
                }
                applyLuxuryScrollbarToReportFrame(monthlyReportFrame);
            };
            monthlyReportFrame.onerror = loadSrcdocFallback;
            try {
                const blob = new Blob([cachedReportHtml], { type: "text/html;charset=utf-8" });
                currentReportBlobUrl = URL.createObjectURL(blob);
                monthlyReportFrame.src = currentReportBlobUrl;
            } catch {
                loadSrcdocFallback();
            }
            setTimeout(() => applyLuxuryScrollbarToReportFrame(monthlyReportFrame), 50);
            setTimeout(() => applyLuxuryScrollbarToReportFrame(monthlyReportFrame), 250);
        }
        if (monthlyReportMeta) {
            monthlyReportMeta.innerHTML = `<span class="meta-label">Executive Statement</span> <span class="meta-dot">•</span> <strong class="meta-period">${monthObj.full} ${viewedReportYear}</strong>`;
        }
        if (changeReportPeriodBtnLabel) {
            changeReportPeriodBtnLabel.textContent = `${monthObj.name} ${viewedReportYear}`;
        }
        document.body.classList.add("report-preview-active");
        openModal(monthlyReportModal);
    } catch (err) {
        showToast(err.message || "Unable to preview monthly report", "error");
    } finally {
        setLoading(false);
    }
}

async function downloadMonthlyReport(year = selectedReportYear, month = selectedReportMonth) {
    const monthObj = ALL_REPORT_MONTHS.find(m => m.num === month) || { full: `Month ${month}` };
    try {
        setLoading(true, `Preparing ${monthObj.full} ${year} statement download...`);
        let htmlContent = cachedReportHtml;
        if (!htmlContent || viewedReportYear !== year || viewedReportMonth !== month) {
            const res = await window.BrowserSession.request(`${API_BASE_URL}/reports/monthly/user/${userId}/html?year=${year}&month=${month}`, {
                headers: { "Accept": "text/html" }
            });
            if (!res.ok) throw new Error(`Failed to generate report download (${res.status})`);
            htmlContent = await res.text();
        }
        const blob = new Blob([htmlContent], { type: "text/html" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `financial-statement-${year}-${String(month).padStart(2, "0")}.html`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`Financial statement for ${monthObj.full} ${year} saved.`, "success");
    } catch (err) {
        showToast(err.message || "Failed to download report", "error");
    } finally {
        setLoading(false);
    }
}

async function emailMonthlyReport(year = selectedReportYear, month = selectedReportMonth) {
    const monthObj = ALL_REPORT_MONTHS.find(m => m.num === month) || { full: `Month ${month}` };
    try {
        setLoading(true, `Dispatching ${monthObj.full} ${year} report to your email...`);
        const res = await apiRequest(`/reports/monthly/user/${userId}/send-email?year=${year}&month=${month}`, { method: "POST" });
        showToast(res?.message || `Financial statement for ${monthObj.full} ${year} emailed successfully!`, "success");
    } catch {
        showToast("Email is not configured. Starting report download instead...", "warning");
        await downloadMonthlyReport(year, month);
    } finally {
        setLoading(false);
    }
}

async function exportMonthlyCsv(year = selectedReportYear, month = selectedReportMonth) {
    const monthObj = ALL_REPORT_MONTHS.find(m => m.num === month) || { full: `Month ${month}` };
    try {
        setLoading(true, `Exporting CSV transactions for ${monthObj.full} ${year}...`);
        const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
        const lastDay = new Date(year, month, 0).getDate();
        const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

        const monthlyExpenses = (allExpenses || []).filter(e => {
            const d = e.expenseDate || e.date;
            return d && d >= startDate && d <= endDate;
        });
        const monthlyIncomes = (allIncomes || []).filter(i => {
            const d = i.incomeDate || i.date;
            return d && d >= startDate && d <= endDate;
        });

        const sanitizeCsvCell = (val) => {
            if (val === null || val === undefined) return '""';
            let str = String(val);
            if (/^[=+\-@\t\r%]/.test(str)) {
                str = "'" + str;
            }
            return '"' + str.replace(/"/g, '""') + '"';
        };

        let csv = "Type,Date,Description,Category/Source,Amount,Payment Method\n";
        monthlyExpenses.forEach(e => {
            const catName = getCategoryName(e.categoryId) || "Uncategorized";
            csv += `Expense,${e.expenseDate || e.date || ""},${sanitizeCsvCell(e.description || "")},${sanitizeCsvCell(catName)},${e.amount || 0},${sanitizeCsvCell(e.paymentMethod || "CASH")}\n`;
        });
        monthlyIncomes.forEach(i => {
            const catName = i.source || "Income";
            csv += `Income,${i.incomeDate || i.date || ""},${sanitizeCsvCell(i.description || i.source || "")},${sanitizeCsvCell(catName)},${i.amount || 0},${sanitizeCsvCell(i.paymentMethod || "CASH")}\n`;
        });

        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `financial-ledger-${year}-${String(month).padStart(2, "0")}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`Monthly transactions CSV downloaded for ${monthObj.full} ${year}.`, "success");
    } catch (err) {
        showToast(err.message || "Failed to export CSV", "error");
    } finally {
        setLoading(false);
    }
}

async function exportMonthlyJson(year = selectedReportYear, month = selectedReportMonth) {
    const monthObj = ALL_REPORT_MONTHS.find(m => m.num === month) || { full: `Month ${month}` };
    try {
        setLoading(true, `Exporting JSON analytics for ${monthObj.full} ${year}...`);
        const report = await apiRequest(`/reports/monthly/user/${userId}?year=${year}&month=${month}`, { method: "GET" });
        const jsonStr = JSON.stringify(report, null, 2);
        const blob = new Blob([jsonStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `monthly-analytics-${year}-${String(month).padStart(2, "0")}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`Monthly JSON analytics downloaded for ${monthObj.full} ${year}.`, "success");
    } catch (err) {
        showToast(err.message || "Failed to export JSON analytics", "error");
    } finally {
        setLoading(false);
    }
}

// Action button listeners in Period Picker Modal
periodViewReportBtn?.addEventListener("click", () => {
    closeModal(monthlyReportPeriodModal);
    void openMonthlyReportPreview(selectedReportYear, selectedReportMonth);
});

async function downloadMonthlyPdf(year = selectedReportYear, month = selectedReportMonth) {
    if (!userId) {
        showToast("Session expired, please sign in again.", "error");
        return;
    }
    try {
        const targetYear = year || selectedReportYear || new Date().getFullYear();
        const targetMonth = month || selectedReportMonth || (new Date().getMonth() + 1);
        const padMonth = String(targetMonth).padStart(2, "0");
        const lastDay = new Date(targetYear, targetMonth, 0).getDate();
        const from = `${targetYear}-${padMonth}-01`;
        const to = `${targetYear}-${padMonth}-${String(lastDay).padStart(2, "0")}`;
        let curr = (typeof getSelectedCurrency === "function" ? getSelectedCurrency() : null)
            || (typeof userCurrency !== "undefined" && userCurrency ? userCurrency : null)
            || localStorage.getItem("userCurrency")
            || localStorage.getItem("preferredCurrency")
            || "INR";
        if (typeof curr === "string" && curr.includes(",")) {
            curr = curr.split(",")[0].trim();
        }
        const url = `${API_BASE_URL}/reports/user/${userId}/export/range/pdf?from=${from}&to=${to}&currency=${encodeURIComponent(curr)}`;
        const monthObj = (typeof ALL_REPORT_MONTHS !== "undefined" && Array.isArray(ALL_REPORT_MONTHS))
            ? (ALL_REPORT_MONTHS.find(m => m.num === targetMonth) || { name: `Month_${padMonth}` })
            : { name: `Month_${padMonth}` };
        await downloadAuthenticated(
            url,
            `ExpenseTracker_Statement_${monthObj.name}_${targetYear}.pdf`,
            `Generating ${monthObj.name} ${targetYear} Executive PDF Statement...`
        );
    } catch (err) {
        showToast(err.message || "Failed to download PDF report", "error");
    }
}

async function downloadMonthlyExcel(year = selectedReportYear, month = selectedReportMonth) {
    if (!userId) {
        showToast("Session expired, please sign in again.", "error");
        return;
    }
    try {
        const targetYear = year || selectedReportYear || new Date().getFullYear();
        const targetMonth = month || selectedReportMonth || (new Date().getMonth() + 1);
        const padMonth = String(targetMonth).padStart(2, "0");
        const lastDay = new Date(targetYear, targetMonth, 0).getDate();
        const from = `${targetYear}-${padMonth}-01`;
        const to = `${targetYear}-${padMonth}-${String(lastDay).padStart(2, "0")}`;
        let curr = (typeof getSelectedCurrency === "function" ? getSelectedCurrency() : null)
            || (typeof userCurrency !== "undefined" && userCurrency ? userCurrency : null)
            || localStorage.getItem("userCurrency")
            || localStorage.getItem("preferredCurrency")
            || "INR";
        if (typeof curr === "string" && curr.includes(",")) {
            curr = curr.split(",")[0].trim();
        }
        const url = `${API_BASE_URL}/reports/user/${userId}/export/range/excel?from=${from}&to=${to}&currency=${encodeURIComponent(curr)}`;
        const monthObj = (typeof ALL_REPORT_MONTHS !== "undefined" && Array.isArray(ALL_REPORT_MONTHS))
            ? (ALL_REPORT_MONTHS.find(m => m.num === targetMonth) || { name: `Month_${padMonth}` })
            : { name: `Month_${padMonth}` };
        await downloadAuthenticated(
            url,
            `ExpenseTracker_Workbook_${monthObj.name}_${targetYear}.xlsx`,
            `Generating ${monthObj.name} ${targetYear} PowerBI Excel Workbook...`
        );
    } catch (err) {
        showToast(err.message || "Failed to download Excel workbook", "error");
    }
}

periodDownloadReportBtn?.addEventListener("click", () => {
    void downloadMonthlyReport(selectedReportYear, selectedReportMonth);
});

document.getElementById("periodDownloadPdfBtn")?.addEventListener("click", () => {
    void downloadMonthlyPdf(selectedReportYear, selectedReportMonth);
});

document.getElementById("periodDownloadExcelBtn")?.addEventListener("click", () => {
    void downloadMonthlyExcel(selectedReportYear, selectedReportMonth);
});

document.getElementById("periodExportCsvBtn")?.addEventListener("click", () => {
    void exportMonthlyCsv(selectedReportYear, selectedReportMonth);
});

document.getElementById("periodExportJsonBtn")?.addEventListener("click", () => {
    void exportMonthlyJson(selectedReportYear, selectedReportMonth);
});

periodEmailReportBtn?.addEventListener("click", () => {
    void emailMonthlyReport(selectedReportYear, selectedReportMonth);
});

// Profile avatar menu triggers -> open Period Picker Modal
viewMonthlyReportBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    toggleProfileMenu(false);
    openMonthlyReportPeriodModal("view");
});

// Toolbar buttons inside Preview Modal
changeReportPeriodBtn?.addEventListener("click", () => {
    document.body.classList.remove("report-preview-active");
    closeModal(monthlyReportModal);
    selectedReportYear = viewedReportYear;
    selectedReportMonth = viewedReportMonth;
    openMonthlyReportPeriodModal("view");
});

closeMonthlyReportModalBtn?.addEventListener("click", () => {
    document.body.classList.remove("report-preview-active");
    closeModal(monthlyReportModal);
});

function executeMonthlyReportPrint() {
    let htmlToPrint = cachedReportHtml;
    if (!htmlToPrint && monthlyReportFrame && monthlyReportFrame.contentDocument) {
        htmlToPrint = monthlyReportFrame.contentDocument.documentElement.outerHTML;
    }
    if (!htmlToPrint) {
        window.print();
        return;
    }

    let printFrame = document.getElementById("hiddenMonthlyReportPrintFrame");
    if (printFrame) {
        printFrame.remove();
    }

    printFrame = document.createElement("iframe");
    printFrame.id = "hiddenMonthlyReportPrintFrame";
    printFrame.setAttribute("aria-hidden", "true");
    // The report is server-rendered HTML that contains user-supplied text. Without a sandbox, a script in it would
    // run with this page's origin; allow-same-origin (no allow-scripts) keeps document.write/print working only.
    printFrame.setAttribute("sandbox", "allow-same-origin allow-modals");
    printFrame.style.position = "fixed";
    printFrame.style.right = "0";
    printFrame.style.bottom = "0";
    printFrame.style.width = "0";
    printFrame.style.height = "0";
    printFrame.style.border = "0";
    printFrame.style.visibility = "hidden";
    document.body.appendChild(printFrame);

    const frameDoc = printFrame.contentWindow.document;
    frameDoc.open();
    frameDoc.write(htmlToPrint);
    frameDoc.close();

    const doPrint = () => {
        try {
            printFrame.contentWindow.focus();
            printFrame.contentWindow.print();
        } catch (e) {
            console.error("Monthly report print execution error:", e);
            if (monthlyReportFrame && monthlyReportFrame.contentWindow) {
                try {
                    monthlyReportFrame.contentWindow.focus();
                    monthlyReportFrame.contentWindow.print();
                } catch {
                    window.print();
                }
            } else {
                window.print();
            }
        } finally {
            setTimeout(() => {
                if (printFrame && printFrame.parentNode) {
                    printFrame.remove();
                }
            }, 5000);
        }
    };

    if (printFrame.contentWindow.document.readyState === "complete") {
        setTimeout(doPrint, 120);
    } else {
        printFrame.onload = () => setTimeout(doPrint, 120);
    }
}

printReportBtn?.addEventListener("click", () => {
    executeMonthlyReportPrint();
});

// Shortcut: If monthly report modal is active and user presses Ctrl+P / Cmd+P, print the report frame
// Registered in capture phase (true) with stopImmediatePropagation so it cleanly intercepts before browser default print
window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P")) {
        const isReportModalActive = (monthlyReportModal && monthlyReportModal.classList.contains("active")) ||
                                    document.body.classList.contains("report-preview-active");
        if (isReportModalActive) {
            e.preventDefault();
            e.stopImmediatePropagation();
            executeMonthlyReportPrint();
        }
    }
}, true);

downloadHtmlReportBtn?.addEventListener("click", () => {
    void downloadMonthlyReport(viewedReportYear, viewedReportMonth);
});

emailReportBtn?.addEventListener("click", () => {
    void emailMonthlyReport(viewedReportYear, viewedReportMonth);
});


// Dashboard refreshes are event-driven; tab visibility alone does not reset state or clear caches.
// Throttled focus refresh: at most once per 60 seconds to avoid hammering the API on every alt-tab.
let lastFocusRefresh = 0;
window.addEventListener("focus", () => {
    const now = Date.now();
    if (now - lastFocusRefresh < 60000) return;
    lastFocusRefresh = now;
    loadDashboard(true);
});

// Dashboard refreshes are event-driven; idle pages are not re-rendered.
// --- CATEGORY PILLS HORIZONTAL OVERFLOW INDICATOR & SCROLL SYSTEM ---
function bindCategoryPillsScrollCues() {
    const configs = [
        { barId: "categoryPillsBar", wrapperId: "categoryPillsWrapper", cueId: "expensePillsScrollCue" },
        { barId: "incomePillsBar", wrapperId: "incomePillsWrapper", cueId: "incomePillsScrollCue" }
    ];

    configs.forEach(({ barId, wrapperId, cueId }) => {
        const bar = document.getElementById(barId);
        const wrapper = document.getElementById(wrapperId) || (bar ? bar.closest(".category-pills-wrapper") : null);
        const cue = document.getElementById(cueId);
        if (!bar || !wrapper || !cue) return;

        function updateCue() {
            const maxScrollLeft = bar.scrollWidth - bar.clientWidth;
            const hasOverflow = maxScrollLeft > 8;
            if (hasOverflow) {
                wrapper.classList.add("has-overflow-right");
                const atEnd = (maxScrollLeft - bar.scrollLeft) <= 10;
                const cueText = cue.querySelector(".cue-text");
                const cueArrow = cue.querySelector(".cue-arrow");
                if (atEnd) {
                    if (cueText) cueText.textContent = "Start";
                    if (cueArrow) cueArrow.style.transform = "rotate(180deg)";
                    cue.title = "Scroll back to start";
                    cue.setAttribute("aria-label", "Scroll back to start");
                } else {
                    if (cueText) cueText.textContent = "More";
                    if (cueArrow) cueArrow.style.transform = "rotate(0deg)";
                    cue.title = "Scroll to see more";
                    cue.setAttribute("aria-label", "Scroll to see more");
                }
            } else {
                wrapper.classList.remove("has-overflow-right");
            }
        }

        bar.addEventListener("scroll", updateCue, { passive: true });
        window.addEventListener("resize", updateCue, { passive: true });

        if (!cue.dataset.bound) {
            cue.dataset.bound = "true";
            cue.addEventListener("click", () => {
                const maxScrollLeft = bar.scrollWidth - bar.clientWidth;
                if ((maxScrollLeft - bar.scrollLeft) <= 10) {
                    bar.scrollTo({ left: 0, behavior: "smooth" });
                } else {
                    bar.scrollBy({ left: 180, behavior: "smooth" });
                }
            });
        }

        updateCue();
        setTimeout(updateCue, 100);
        setTimeout(updateCue, 400);

        if (!bar.dataset.observed) {
            bar.dataset.observed = "true";
            const obs = new MutationObserver(() => {
                setTimeout(updateCue, 50);
            });
            obs.observe(bar, { childList: true, subtree: true });
        }
    });
}
// Use the standard ready() pattern — dashboard.js is loaded at the end of <body>, so
// readyState is usually already "interactive" or "complete". Running both branches would
// attach MutationObserver twice in some timing scenarios.
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindCategoryPillsScrollCues, { once: true });
} else {
    bindCategoryPillsScrollCues();
}

function updateStreamBadges() {
    const expCount = (allExpenses || []).length;
    const incCount = (allIncomes || []).length;
    const totalCount = expCount + incCount;
    
    const bAll = document.getElementById("badgeAllCount");
    const bExp = document.getElementById("badgeExpensesCount");
    const bInc = document.getElementById("badgeIncomesCount");
    const colExp = document.getElementById("colExpenseCount");
    const colInc = document.getElementById("colIncomeCount");
    
    if (bAll) bAll.textContent = totalCount;
    if (bExp) bExp.textContent = expCount;
    if (bInc) bInc.textContent = incCount;
    if (colExp) colExp.textContent = `${expCount} item${expCount === 1 ? "" : "s"}`;
    if (colInc) colInc.textContent = `${incCount} item${incCount === 1 ? "" : "s"}`;
}
window.updateStreamBadges = updateStreamBadges;

function initLedgerStreamTabs() {
    const tabs = document.querySelectorAll("#ledgerStreamTabs .stream-pill-btn");
    const grid = document.getElementById("unifiedLedgerGrid");
    const incPills = document.getElementById("incomePillsWrapper");
    const expPills = document.getElementById("categoryPillsWrapper");

    tabs.forEach(tab => {
        tab.addEventListener("click", () => {
            tabs.forEach(t => {
                t.classList.remove("active");
                t.style.background = "transparent";
                t.style.color = "var(--text-muted)";
                t.style.borderColor = "transparent";
            });
            tab.classList.add("active");
            tab.style.background = "var(--card-bg, rgba(255,255,255,0.08))";
            tab.style.color = "var(--text-main)";
            tab.style.borderColor = "var(--border)";

            const mode = tab.getAttribute("data-tab");
            const expBtn = elements.toggleFiltersBtn || document.getElementById("toggleFiltersBtn");
            const incBtn = document.getElementById("toggleIncomeFiltersBtn");

            if (expBtn) expBtn.style.display = (mode === "incomes") ? "none" : "";
            if (incBtn) incBtn.style.display = (mode === "expenses") ? "none" : "";

            if (grid) {
                grid.classList.remove("view-expenses", "view-incomes");
                if (mode === "expenses") {
                    grid.classList.add("view-expenses");
                    if (expPills) expPills.style.display = "flex";
                    if (incPills) incPills.style.display = "none";
                } else if (mode === "incomes") {
                    grid.classList.add("view-incomes");
                    if (expPills) expPills.style.display = "none";
                    if (incPills) incPills.style.display = "flex";
                } else {
                    if (expPills) expPills.style.display = "flex";
                    if (incPills) incPills.style.display = "none";
                }
            }
        });
    });
    // Touch gesture swipe support for cycling between stream tabs (All <-> Expenses <-> Incomes)
    const targetSwipeElements = [
        document.getElementById("ledgerStreamTabs"),
        document.getElementById("unifiedLedgerCard"),
        grid,
        document.getElementById("recentTransactionsTable")
    ].filter(Boolean);

    targetSwipeElements.forEach(el => {
        let touchStartX = 0;
        let touchStartY = 0;
        let swiped = false;

        el.addEventListener("touchstart", (e) => {
            if (e.touches.length !== 1 || window._isGlobalRowSwiping) return;
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            swiped = false;
        }, { passive: true });

        el.addEventListener("touchend", (e) => {
            if (swiped || e.changedTouches.length !== 1 || window._isGlobalRowSwiping) return;
            const diffX = e.changedTouches[0].clientX - touchStartX;
            const diffY = e.changedTouches[0].clientY - touchStartY;
            if (Math.abs(diffX) > 45 && Math.abs(diffX) > Math.abs(diffY) * 1.5) {
                swiped = true;
                const modes = ["all", "expenses", "incomes"];
                const activeTab = document.querySelector("#ledgerStreamTabs .stream-pill-btn.active");
                const currentMode = activeTab ? activeTab.getAttribute("data-tab") : "all";
                const currentIndex = modes.indexOf(currentMode);
                if (currentIndex !== -1) {
                    if (diffX < 0 && currentIndex < modes.length - 1) {
                        navigator.vibrate?.(15);
                        const nextTab = document.querySelector(`#ledgerStreamTabs .stream-pill-btn[data-tab="${modes[currentIndex + 1]}"]`);
                        if (nextTab) nextTab.click();
                    } else if (diffX > 0 && currentIndex > 0) {
                        navigator.vibrate?.(15);
                        const prevTab = document.querySelector(`#ledgerStreamTabs .stream-pill-btn[data-tab="${modes[currentIndex - 1]}"]`);
                        if (prevTab) prevTab.click();
                    }
                }
            }
        }, { passive: true });
    });

    updateStreamBadges();
}
window.initLedgerStreamTabs = initLedgerStreamTabs;

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initLedgerStreamTabs);
} else {
    initLedgerStreamTabs();
}


// Security PIN Modal & Account Recovery Management
const securityPinModal = document.getElementById("securityPinModal");
const securityPinBtn = document.getElementById("securityPinBtn");
const closeSecurityPinModalBtn = document.getElementById("closeSecurityPinModalBtn");
const securityPinForm = document.getElementById("securityPinForm");
const pinStatusIndicator = document.getElementById("pinStatusIndicator");

// Changing an existing PIN needs proof of identity: the current PIN, or the account password if it was forgotten.
function setCurrentPinFieldsVisible(visible) {
    ["currentSecurityPinGroup", "currentSecurityPasswordGroup"].forEach((id) => {
        const group = document.getElementById(id);
        if (group) group.style.display = visible ? "" : "none";
    });
}

async function openSecurityPinDialog() {
    toggleProfileMenu(false);
    if (!securityPinModal) return;
    setCurrentPinFieldsVisible(false);
    try {
        const userProf = await apiRequest(`/users/${userId}`);
        const hasPin = !!(userProf && userProf.hasSecurityPin);
        setCurrentPinFieldsVisible(hasPin);
        if (pinStatusIndicator) {
            pinStatusIndicator.style.background = hasPin ? "rgba(76, 122, 120, 0.15)" : "rgba(230, 162, 60, 0.15)";
            pinStatusIndicator.style.border = `1px solid ${hasPin ? "#4C7A78" : "#E6A23C"}`;
            pinStatusIndicator.style.color = hasPin ? "#4C7A78" : "#E6A23C";
            pinStatusIndicator.innerHTML = hasPin
                ? `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><strong>Active:</strong> 6-Digit PIN is set. Enter a new PIN below if you want to update it.</span>`
                : `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><strong>Not Configured:</strong> Set a 6-digit PIN below for zero-email instant recovery.</span>`;
        }
    } catch (err) {
        console.warn("Could not fetch user security status:", err);
    }
    const newPinEl = document.getElementById("newSecurityPin");
    const confirmPinEl = document.getElementById("confirmSecurityPin");
    if (newPinEl) newPinEl.value = "";
    if (confirmPinEl) confirmPinEl.value = "";
    ["currentSecurityPin", "currentSecurityPassword"].forEach((id) => {
        const field = document.getElementById(id);
        if (field) field.value = "";
    });
    openModal(securityPinModal);
}

securityPinBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    void openSecurityPinDialog();
});

closeSecurityPinModalBtn?.addEventListener("click", () => {
    closeModal(securityPinModal);
});

securityPinModal?.addEventListener("click", (e) => {
    if (e.target === securityPinModal) closeModal(securityPinModal);
});

securityPinForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const newPin = (document.getElementById("newSecurityPin")?.value || "").trim();
    const confirmPin = (document.getElementById("confirmSecurityPin")?.value || "").trim();

    if (!/^[0-9]{6}$/.test(newPin)) {
        return showToast("PIN must be exactly 6 numeric digits.", "error");
    }
    if (newPin !== confirmPin) {
        return showToast("PINs do not match.", "error");
    }

    const currentPin = (document.getElementById("currentSecurityPin")?.value || "").trim();
    const currentPassword = document.getElementById("currentSecurityPassword")?.value || "";
    const payload = { pin: newPin };
    if (currentPin) payload.currentPin = currentPin;
    else if (currentPassword) payload.currentPassword = currentPassword;

    const submitBtn = securityPinForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
        await apiRequest(`/users/${userId}/security-pin`, {
            method: "PUT",
            body: JSON.stringify(payload)
        });
        showToast("Security PIN updated successfully!", "success");
        closeModal(securityPinModal);
    } catch (err) {
        // The server is the source of truth for "a PIN already exists": reveal the fields if it asks for them.
        if (/current (security )?pin|current password/i.test(err.message || "")) setCurrentPinFieldsVisible(true);
        showToast(err.message || "Failed to update Security PIN", "error");
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
});

// ─── Biometric Authentication & Passkey Management Modal ───────────────────
const biometricsModal = document.getElementById("biometricsModal");
const biometricAuthBtn = document.getElementById("biometricAuthBtn");
const closeBiometricsModalBtn = document.getElementById("closeBiometricsModalBtn");
const biometricsStatusIndicator = document.getElementById("biometricsStatusIndicator");
const biometricsActionsContainer = document.getElementById("biometricsActionsContainer");

const safeEscapeBio = (str) => String(str || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

async function renderBiometricsModal() {
    if (!biometricsStatusIndicator || !biometricsActionsContainer) return;

    biometricsStatusIndicator.style.background = "rgba(100, 116, 139, 0.1)";
    biometricsStatusIndicator.style.border = "1px solid rgba(100, 116, 139, 0.2)";
    biometricsStatusIndicator.style.color = "var(--text-muted)";
    biometricsStatusIndicator.innerHTML = `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Checking biometric authenticator & passkey status...</span>`;
    biometricsActionsContainer.innerHTML = "";

    if (!window.WebBiometrics) {
        biometricsStatusIndicator.style.background = "rgba(230, 80, 60, 0.15)";
        biometricsStatusIndicator.style.border = "1px solid #E6503C";
        biometricsStatusIndicator.style.color = "#E6503C";
        biometricsStatusIndicator.innerHTML = `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><strong>Module Unavailable:</strong> Biometrics script could not be loaded.</span>`;
        return;
    }

    let diagnostics = null;
    try {
        diagnostics = await window.WebBiometrics.getDiagnostics();
    } catch (err) {
        console.warn("Diagnostics check error:", err);
    }

    let isServerEnabled = false;
    try {
        const statusRes = await window.WebBiometrics.getStatus();
        isServerEnabled = !!(statusRes && statusRes.enabled);
    } catch (err) {
        console.warn("Could not check WebAuthn status on server:", err);
    }

    if (!diagnostics || !diagnostics.available) {
        let msg = "Biometric hardware is not detected or supported on this browser.";
        if (diagnostics?.reason === "secure-context-required") {
            msg = "WebAuthn requires an HTTPS connection or localhost origin.";
        } else if (diagnostics?.reason === "platform-authenticator-unavailable") {
            msg = "No platform biometric authenticator (Touch ID / Face ID / Windows Hello) was found on this device.";
        }
        biometricsStatusIndicator.style.background = "rgba(230, 162, 60, 0.15)";
        biometricsStatusIndicator.style.border = "1px solid #E6A23C";
        biometricsStatusIndicator.style.color = "#E6A23C";
        biometricsStatusIndicator.innerHTML = `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><strong>Device Unsupported:</strong> ${safeEscapeBio(msg)}</span>`;

        if (isServerEnabled) {
            biometricsActionsContainer.innerHTML = `
                <p class="bio-registered-note">Passkeys are currently registered on your account from another device.</p>
                <button type="button" id="removePasskeyBtn" class="btn-danger btn-bio-full">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    Remove Passkeys / Disable Biometrics
                </button>
            `;
            document.getElementById("removePasskeyBtn")?.addEventListener("click", handleDisableBiometrics);
        }
        return;
    }

    if (isServerEnabled) {
        biometricsStatusIndicator.style.background = "rgba(76, 122, 120, 0.15)";
        biometricsStatusIndicator.style.border = "1px solid #4C7A78";
        biometricsStatusIndicator.style.color = "#4C7A78";
        biometricsStatusIndicator.innerHTML = `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><strong>Passkey Active:</strong> Biometric sign-in is active for your account. You can sign in passwordless using Touch ID, Face ID, or Windows Hello.</span>`;

        biometricsActionsContainer.innerHTML = `
            <button type="button" id="registerAnotherPasskeyBtn" class="btn-secondary btn-bio-full">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 0 0-10 10c0 4.42 2.87 8.17 6.84 9.49.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34"/><path d="M21 12a9 9 0 0 0-9-9"/><path d="M12 7a5 5 0 0 1 5 5"/></svg> Register / Update Passkey for This Device
            </button>
            <button type="button" id="removePasskeyBtn" class="btn-danger btn-bio-full">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                Remove Passkeys / Disable Biometrics
            </button>
        `;
        document.getElementById("registerAnotherPasskeyBtn")?.addEventListener("click", handleEnrollBiometrics);
        document.getElementById("removePasskeyBtn")?.addEventListener("click", handleDisableBiometrics);
    } else {
        biometricsStatusIndicator.style.background = "rgba(100, 116, 139, 0.12)";
        biometricsStatusIndicator.style.border = "1px solid rgba(100, 116, 139, 0.25)";
        biometricsStatusIndicator.style.color = "var(--text-muted)";
        biometricsStatusIndicator.innerHTML = `<span class="inline-flex-align-gap6"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/></svg><strong>Not Configured:</strong> No biometric passkeys are linked to your account. Set up biometric unlock to sign in without passwords.</span>`;

        biometricsActionsContainer.innerHTML = `
            <button type="button" id="enablePasskeyBtn" class="btn-primary btn-bio-enable">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 0 0-10 10c0 4.42 2.87 8.17 6.84 9.49.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34"/><path d="M21 12a9 9 0 0 0-9-9"/><path d="M12 7a5 5 0 0 1 5 5"/></svg> Set Up Biometric Sign-In on This Device
            </button>
        `;
        document.getElementById("enablePasskeyBtn")?.addEventListener("click", handleEnrollBiometrics);
    }
}

async function handleEnrollBiometrics() {
    const btn = document.getElementById("registerAnotherPasskeyBtn") || document.getElementById("enablePasskeyBtn");
    if (btn) btn.disabled = true;
    const userEmail = localStorage.getItem("userEmail") || (window.currentUser && window.currentUser.email) || "user";
    try {
        await window.WebBiometrics.enroll(userEmail, null);
        showToast("Biometric passkey registered successfully!", "success");
        await renderBiometricsModal();
    } catch (err) {
        showToast(err.message || "Biometric registration was cancelled.", "info");
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function handleDisableBiometrics() {
    const canConfirm = typeof window.appConfirm === "function" ? window.appConfirm : (msg) => Promise.resolve(window.confirm(msg));
    const confirmed = await canConfirm("Are you sure you want to remove all registered passkeys and disable biometric unlock for your account?");
    if (!confirmed) return;

    const btn = document.getElementById("removePasskeyBtn");
    if (btn) btn.disabled = true;
    try {
        await window.WebBiometrics.disable();
        showToast("Biometric passkeys removed. Biometric unlock is now disabled.", "success");
        await renderBiometricsModal();
    } catch (err) {
        showToast(err.message || "Failed to remove biometric passkeys.", "error");
    } finally {
        if (btn) btn.disabled = false;
    }
}

function openBiometricsDialog() {
    if (typeof toggleProfileMenu === "function") toggleProfileMenu(false);
    if (!biometricsModal) return;
    openModal(biometricsModal);
    void renderBiometricsModal();
}

biometricAuthBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    openBiometricsDialog();
});

closeBiometricsModalBtn?.addEventListener("click", () => {
    if (biometricsModal) closeModal(biometricsModal);
});

biometricsModal?.addEventListener("click", (e) => {
    if (e.target === biometricsModal) closeModal(biometricsModal);
});

// ─── Proactive Server Reconnection Auto-Refresh ──────────────────────
document.addEventListener("serverreconnected", () => {
    console.log("[Dashboard] Server reconnected proactively. Refreshing dashboard data...");
    showToast("Server reconnected. Live data restored.", "success");
    if (typeof loadDashboard === "function") {
        loadDashboard(true);
    }
});

// Help Guide & About Modals
const helpGuideModal = document.getElementById("helpGuideModal");
const aboutSystemModal = document.getElementById("aboutSystemModal");

function openHelpModal() {
    if (typeof toggleProfileMenu === "function") toggleProfileMenu(false);
    if (typeof openModal === "function" && helpGuideModal) openModal(helpGuideModal);
}
function openAboutModal() {
    if (typeof toggleProfileMenu === "function") toggleProfileMenu(false);
    if (typeof openModal === "function" && aboutSystemModal) openModal(aboutSystemModal);
    // Dynamically query architecture spec and update modal version line
    const apiBase = (typeof API_BASE_URL !== "undefined" && API_BASE_URL) ? API_BASE_URL : "/api";
    fetch(`${apiBase}/health/architecture`, { headers: { "Accept": "application/json" } })
        .then((res) => res.ok ? res.json() : null)
        .then((data) => {
            if (!data) return;
            const targetEl = document.querySelector("#aboutSystemModal .about-version-text");
            if (targetEl) {
                const backend = data.backendStack || (`Spring Boot ${data.springBootVersion || '4.1.2'} (Java ${data.javaMajor || '27'})`);
                const mobile = String(data.mobileStack || 'React Native 0.88 (Expo SDK 58 • React 19.3)').replace(/&bull;/g, '•');
                const web = String(data.frontendStack || 'Modern Web ES6+ • Tesseract WebAssembly').replace(/&bull;/g, '•');
                targetEl.textContent = `${backend} • ${mobile} • ${web}`;
            }
        })
        .catch(() => {});
}

document.getElementById("headerHelpBtn")?.addEventListener("click", openHelpModal);
document.getElementById("helpGuideModalBtn")?.addEventListener("click", (e) => { e.preventDefault(); openHelpModal(); });
document.getElementById("closeHelpGuideModal")?.addEventListener("click", () => { if (typeof closeModal === "function" && helpGuideModal) closeModal(helpGuideModal); });
document.getElementById("gotItHelpBtn")?.addEventListener("click", () => { if (typeof closeModal === "function" && helpGuideModal) closeModal(helpGuideModal); });
helpGuideModal?.addEventListener("click", (e) => { if (e.target === helpGuideModal && typeof closeModal === "function") closeModal(helpGuideModal); });

document.getElementById("aboutSystemModalBtn")?.addEventListener("click", (e) => { e.preventDefault(); openAboutModal(); });
document.getElementById("closeAboutModal")?.addEventListener("click", () => { if (typeof closeModal === "function" && aboutSystemModal) closeModal(aboutSystemModal); });
document.getElementById("closeAboutBtn")?.addEventListener("click", () => { if (typeof closeModal === "function" && aboutSystemModal) closeModal(aboutSystemModal); });
aboutSystemModal?.addEventListener("click", (e) => { if (e.target === aboutSystemModal && typeof closeModal === "function") closeModal(aboutSystemModal); });

window.openHelpModal = openHelpModal;
window.openAboutModal = openAboutModal;
