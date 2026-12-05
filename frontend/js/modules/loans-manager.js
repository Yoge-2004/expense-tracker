/**
 * @file loans-manager.js
 * @description Frontend Client Module for Peer Loans, Friend Adjustments, and Casual Debt Tracking.
 * Keeps casual friend borrowings, bill splits, and repayments separate from personal budgets
 * and living expenses, providing dedicated metrics, filter tabs, 1-click settlements,
 * previous expense bill-split linkage, and customizable collection/repayment reminders.
 * Designed with 100% vector SVG icons, smooth skeleton loading, and automatic "Loan" category migration.
 */

(function (global) {
    "use strict";

    let loansList = [];
    let currentMetrics = null;
    let activeFilter = "ALL";
    let isLoading = false;
    let pendingRefresh = false;
    const remindedThisSession = new Set();

    function getUserId() {
        const id = localStorage.getItem("userId") || sessionStorage.getItem("userId");
        if (id) return id;
        const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
        if (!userStr) return null;
        try {
            const u = JSON.parse(userStr);
            return u.id || null;
        } catch {
            return null;
        }
    }

    function getApiBase() {
        if (typeof window !== "undefined" && window.API_BASE_URL) {
            return window.API_BASE_URL;
        }
        return (typeof window !== "undefined" && window.location.protocol !== "file:")
            ? `${window.location.origin}/api`
            : "http://localhost:8080/api";
    }

    function getAuthHeaders() {
        return window.BrowserSession.headersFor("GET", getApiBase(), { "Content-Type": "application/json" });
    }

    function getCurrencySymbol() {
        if (typeof window.getCurrencySymbol === "function") {
            return window.getCurrencySymbol();
        }
        const savedCur = localStorage.getItem("userCurrency") || sessionStorage.getItem("userCurrency");
        if (savedCur) {
            const cur = savedCur.toUpperCase();
            if (cur === "USD") return "$";
            if (cur === "EUR") return "€";
            if (cur === "GBP") return "£";
            if (cur === "JPY") return "¥";
            return "₹";
        }
        const userStr = localStorage.getItem("user") || sessionStorage.getItem("user");
        if (userStr) {
            try {
                const u = JSON.parse(userStr);
                const cur = (u.currency || "INR").toUpperCase();
                if (cur === "USD") return "$";
                if (cur === "EUR") return "€";
                if (cur === "GBP") return "£";
                if (cur === "JPY") return "¥";
                return "₹";
            } catch (err) { console.debug("[Loans] Curr fallback:", err.message); }
        }
        return "₹";
    }

    function formatAmount(num) {
        const n = Number(num);
        const safe = isNaN(n) ? 0 : n;
        return safe.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function getLoanCategoryExpenses() {
        const expenses = (typeof window !== "undefined" && Array.isArray(window.allExpenses)) ? window.allExpenses : [];
        return expenses.filter(e => {
            const cat = (e.categoryName || "").toLowerCase();
            const desc = (e.description || "").toLowerCase();
            return cat.includes("loan") || cat.includes("borrow") || desc.includes("loan to") || desc.includes("loan from");
        });
    }

    function renderSkeleton() {
        document.querySelectorAll(".loans-metrics-grid .loan-metric-card").forEach(card => {
            card.classList.add("is-loading");
        });
        const lentVal = document.getElementById("loansTotalLent");
        if (lentVal) lentVal.innerHTML = "<span class=\"skeleton skeleton-value skeleton-loan-val\"></span>";
        const borrowedVal = document.getElementById("loansTotalBorrowed");
        if (borrowedVal) borrowedVal.innerHTML = "<span class=\"skeleton skeleton-value skeleton-loan-val\"></span>";
        const netVal = document.getElementById("loansNetBalance");
        if (netVal) netVal.innerHTML = "<span class=\"skeleton skeleton-value skeleton-loan-val\"></span>";
        const pendingCountEl = document.getElementById("loansPendingCount");
        if (pendingCountEl && pendingCountEl.parentElement) {
            pendingCountEl.parentElement.innerHTML = "<span id=\"loansPendingCount\"><span class=\"skeleton skeleton-value skeleton-loan-count\"></span></span> <span class=\"loan-count-open\">open / </span><span id=\"loansSettledCount\"><span class=\"skeleton skeleton-value skeleton-loan-count\"></span></span> <span class=\"loan-count-done\">done</span>";
        }
        const lentPendingSubEl = document.getElementById("loansLentPendingCount");
        if (lentPendingSubEl) lentPendingSubEl.innerHTML = "<span class=\"skeleton skeleton-text short skeleton-loan-text\"></span>";
        const borrowedPendingSubEl = document.getElementById("loansBorrowedPendingCount");
        if (borrowedPendingSubEl) borrowedPendingSubEl.innerHTML = "<span class=\"skeleton skeleton-text short skeleton-loan-text\"></span>";
        const netStatusEl = document.getElementById("loansNetStatus");
        if (netStatusEl) netStatusEl.innerHTML = "<span class=\"skeleton skeleton-text short skeleton-loan-status\"></span>";

        const container = document.getElementById("loansListContainer");
        if (!container) return;
        container.innerHTML = `
            <div class="loans-skeleton-loader">
                <div class="skeleton skeleton-loan-head"></div>
                <div class="skeleton skeleton-loan-row"></div>
                <div class="skeleton skeleton-loan-row"></div>
            </div>
        `;
    }

    function renderOfflineState() {
        document.querySelectorAll(".loans-metrics-grid .loan-metric-card").forEach(card => {
            card.classList.remove("is-loading");
        });
        const lentEl = document.getElementById("loansTotalLent");
        if (lentEl) lentEl.textContent = "--";
        const borrowedEl = document.getElementById("loansTotalBorrowed");
        if (borrowedEl) borrowedEl.textContent = "--";
        const netEl = document.getElementById("loansNetBalance");
        if (netEl) {
            netEl.textContent = "--";
            netEl.style.color = "var(--text-muted)";
        }
        const netStatusEl = document.getElementById("loansNetStatus");
        if (netStatusEl) netStatusEl.textContent = "Offline";
        const pendingCountEl = document.getElementById("loansPendingCount");
        if (pendingCountEl) pendingCountEl.textContent = "--";
        const settledCountEl = document.getElementById("loansSettledCount");
        if (settledCountEl) settledCountEl.textContent = "--";
        const lentPendingSubEl = document.getElementById("loansLentPendingCount");
        if (lentPendingSubEl) lentPendingSubEl.textContent = "--";
        const borrowedPendingSubEl = document.getElementById("loansBorrowedPendingCount");
        if (borrowedPendingSubEl) borrowedPendingSubEl.textContent = "--";

        const container = document.getElementById("loansListContainer");
        if (container && (!loansList || loansList.length === 0)) {
            container.innerHTML = `
                <div class="empty-state-compact connection-error empty-state-compact-connection">
                    <div><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></div>
                    <p class="empty-state-title">Server Connection Failed</p>
                    <span class="empty-state-desc">Could not reach the server to load your peer loan adjustments.</span>
                    <button type="button" class="btn-primary btn-small btn-retry-purple" data-action="fetch-loans">
                        <span>Retry Connection</span>
                    </button>
                </div>`;
        }
    }

    async function mutateLoan(endpoint, options = {}) {
        if (typeof window !== "undefined" && typeof window.apiRequest === "function") {
            return await window.apiRequest(endpoint, options);
        }
        const res = await window.BrowserSession.request(`${getApiBase()}${endpoint}`, {
            ...options,
            headers: {
                ...getAuthHeaders(),
                ...(options.headers || {})
            }
        });
        if (res.status === 401) {
            window.handleSessionExpired?.("Your session has expired. Please sign in again.");
            const authErr = new Error("Your session has expired. Please sign in again.");
            authErr.status = 401;
            throw authErr;
        }
        if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            const msg = errData.detail || errData.message || errData.error || errData.title || `Request failed (${res.status})`;
            const err = new Error(msg);
            err.status = res.status;
            throw err;
        }
        if (res.status === 204) return null;
        const text = await res.text();
        return text ? JSON.parse(text) : null;
    }

    async function fetchLoans(forceRefresh = false) {
        const userId = getUserId();
        if (!userId) return;
        if (isLoading) {
            if (forceRefresh) pendingRefresh = true;
            return;
        }

        if (loansList.length === 0) {
            renderSkeleton();
        }
        isLoading = true;

        try {
            const reqOpts = forceRefresh ? { skipCache: true } : {};
            const fetchFn = (typeof window !== "undefined" && typeof window.apiRequest === "function")
                ? (endpoint) => window.apiRequest(endpoint, reqOpts)
                : (endpoint) => window.BrowserSession.request(`${getApiBase()}${endpoint}`, { headers: getAuthHeaders() }).then(r => r.ok ? r.json() : Promise.reject(r));

            const [loansRes, metricsRes] = await Promise.all([
                fetchFn(`/loans/user/${userId}`),
                fetchFn(`/loans/metrics/user/${userId}`)
            ]);

            loansList = Array.isArray(loansRes) ? loansRes : [];
            currentMetrics = metricsRes || null;

            renderMetrics();
            renderLoanCategoryNotice();
            renderList();
            checkAndTriggerDueReminders();
        } catch (err) {
            console.warn("[LoansManager] Failed to fetch loans:", err);
            renderOfflineState();
        } finally {
            isLoading = false;
            if (pendingRefresh) {
                pendingRefresh = false;
                await fetchLoans(true);
            }
        }
    }

    function parseLocalDate(val) {
        if (typeof window !== "undefined" && window.DashboardUtils && typeof window.DashboardUtils.parseLocalDate === "function") {
            return window.DashboardUtils.parseLocalDate(val);
        }
        if (val instanceof Date) return val;
        if (val == null) return new Date(NaN);
        const datePart = String(val).split("T")[0];
        const parts = datePart.split("-");
        if (parts.length === 3) {
            const y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
            if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
                return new Date(y, m - 1, d);
            }
        }
        return new Date(val);
    }

    function toLocalDateStr(d = new Date()) {
        const dt = d instanceof Date ? d : new Date(d);
        if (isNaN(dt.getTime())) return "";
        const year = dt.getFullYear();
        const month = String(dt.getMonth() + 1).padStart(2, "0");
        const day = String(dt.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }

    function renderLoanCategoryNotice() {
        let noticeBox = document.getElementById("loanCategoryNotice");
        const loanExpenses = getLoanCategoryExpenses();

        if (loanExpenses.length === 0) {
            if (noticeBox) noticeBox.hidden = true;
            return;
        }

        const loansSection = document.getElementById("loansSection");
        if (!loansSection) return;

        if (!noticeBox) {
            noticeBox = document.createElement("div");
            noticeBox.id = "loanCategoryNotice";
            noticeBox.className = "loan-category-notice-card";
            const listWrapper = document.getElementById("loansListContainer");
            if (listWrapper && listWrapper.parentNode) {
                listWrapper.parentNode.insertBefore(noticeBox, listWrapper);
            }
        }

        noticeBox.hidden = false;
        noticeBox.innerHTML = `
            <div class="flex-align-center-gap10">
                <span class="loan-cat-badge-gold">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>
                </span>
                <div>
                    <strong class="loan-cat-bridge-title">Found ${loanExpenses.length} transaction(s) categorized under "Loan"</strong>
                    <div class="loan-cat-bridge-sub">Convert them into dedicated Peer Loans to keep your living expenses accurate.</div>
                </div>
            </div>
            <button type="button" class="btn-small btn-gold-pill" data-action="convert-first-loan">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M8 21H3v-5"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>
                <span>Track as Peer Loan</span>
            </button>
        `;
    }

    function checkAndTriggerDueReminders() {
        if (!Array.isArray(loansList)) return;
        const sym = getCurrencySymbol();
        const todayStr = toLocalDateStr(new Date());
        const now = new Date();
        const dayOfWeek = now.getDay();
        const dayOfMonth = now.getDate();

        loansList.forEach(loan => {
            if (loan.isSettled || !loan.reminderEnabled) return;
            const reminderKey = `loan_remind_${loan.id}_${todayStr}`;
            if (remindedThisSession.has(reminderKey)) return;

            let isDueToday = false;
            const freq = (loan.reminderFrequency || "DAILY").toUpperCase();

            if (freq === "DAILY") {
                isDueToday = true;
            } else if (freq === "WEEKLY") {
                const parsed = loan.reminderDate ? parseLocalDate(loan.reminderDate) : null;
                const targetDay = parsed && !isNaN(parsed.getTime()) ? parsed.getDay() : 1;
                if (dayOfWeek === targetDay) isDueToday = true;
            } else if (freq === "MONTHLY") {
                const parsed = loan.reminderDate ? parseLocalDate(loan.reminderDate) : null;
                const targetDom = parsed && !isNaN(parsed.getTime()) ? parsed.getDate() : 1;
                if (dayOfMonth === targetDom) isDueToday = true;
            } else if (freq === "ONCE") {
                if (loan.reminderDate === todayStr) isDueToday = true;
            }

            if (isDueToday) {
                remindedThisSession.add(reminderKey);
                const isLent = loan.type === "LENT";
                const actionWord = isLent ? "Collect" : "Pay back";
                const directionWord = isLent ? "from" : "to";
                const message = `Reminder to ${actionWord} ${sym}${formatAmount(loan.amount)} ${directionWord} ${loan.counterparty} (scheduled @ ${loan.reminderTime || '10:00'})`;

                if (typeof window.showToast === "function") {
                    setTimeout(() => window.showToast(message, "info"), 800);
                }
            }
        });
    }

    function renderMetrics() {
        const isOffline = document.body.classList.contains("server-offline");
        const lentEl = document.getElementById("loansTotalLent");
        const borrowedEl = document.getElementById("loansTotalBorrowed");
        const netEl = document.getElementById("loansNetBalance");
        const netStatusEl = document.getElementById("loansNetStatus");
        const pendingCountEl = document.getElementById("loansPendingCount");
        const settledCountEl = document.getElementById("loansSettledCount");
        const lentPendingSubEl = document.getElementById("loansLentPendingCount");
        const borrowedPendingSubEl = document.getElementById("loansBorrowedPendingCount");

        if (isOffline || (!currentMetrics && (!loansList || loansList.length === 0))) {
            if (lentEl) lentEl.textContent = "--";
            if (borrowedEl) borrowedEl.textContent = "--";
            if (netEl) {
                netEl.textContent = "--";
                netEl.style.color = "var(--text-muted)";
            }
            if (netStatusEl) netStatusEl.textContent = isOffline ? "Offline" : "--";
            if (pendingCountEl) pendingCountEl.textContent = "--";
            if (settledCountEl) settledCountEl.textContent = "--";
            if (lentPendingSubEl) lentPendingSubEl.textContent = "--";
            if (borrowedPendingSubEl) borrowedPendingSubEl.textContent = "--";
            return;
        }

        document.querySelectorAll(".loans-metrics-grid .loan-metric-card").forEach(c => c.classList.remove("is-loading"));
        const sym = getCurrencySymbol();
        const m = currentMetrics || {
            totalLent: 0,
            totalBorrowed: 0,
            lentPending: 0,
            borrowedPending: 0,
            netBalance: 0,
            totalCount: 0,
            pendingCount: 0,
            settledCount: 0
        };

        if (lentEl) lentEl.textContent = `${sym}${formatAmount(m.lentPending)}`;
        if (borrowedEl) borrowedEl.textContent = `${sym}${formatAmount(m.borrowedPending)}`;

        if (netEl) {
            const net = Number(m.netBalance) || 0;
            if (net > 0) {
                netEl.textContent = `+${sym}${formatAmount(net)}`;
                netEl.style.color = "#10B981";
                if (netStatusEl) {
                    netStatusEl.innerHTML = `<span class="net-status-positive"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17l9.2-9.2M17 17V7H7"/></svg> Friends owe you net ${sym}${formatAmount(net)}</span>`;
                }
            } else if (net < 0) {
                netEl.textContent = `-${sym}${formatAmount(Math.abs(net))}`;
                netEl.style.color = "#EF4444";
                if (netStatusEl) {
                    netStatusEl.innerHTML = `<span class="net-status-negative"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7l-9.2 9.2M7 7v10h10"/></svg> You owe lenders net ${sym}${formatAmount(Math.abs(net))}</span>`;
                }
            } else {
                netEl.textContent = `${sym}0.00`;
                netEl.style.color = "var(--text-main)";
                if (netStatusEl) {
                    netStatusEl.innerHTML = `<span class="net-status-neutral"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 8l9-5 9 5M6 14l-3-6h6l-3 6a3 3 0 0 1-6 0v0zM18 14l-3-6h6l-3 6a3 3 0 0 1-6 0v0z"/></svg> All peer balances settled</span>`;
                }
            }
        }

        if (pendingCountEl) pendingCountEl.textContent = String(m.pendingCount || 0);
        if (settledCountEl) settledCountEl.textContent = String(m.settledCount || 0);

        if (lentPendingSubEl) {
            const openLent = loansList.filter(l => l.type === "LENT" && !l.isSettled).length;
            lentPendingSubEl.textContent = String(openLent);
        }
        if (borrowedPendingSubEl) {
            const openBorrowed = loansList.filter(l => l.type === "BORROWED" && !l.isSettled).length;
            borrowedPendingSubEl.textContent = String(openBorrowed);
        }

        // Update tab count badges
        const countAll = loansList.length;
        const countLent = loansList.filter(l => l.type === "LENT").length;
        const countBorrowed = loansList.filter(l => l.type === "BORROWED").length;
        const countPending = loansList.filter(l => !l.isSettled).length;
        const countSettled = loansList.filter(l => l.isSettled).length;

        const tabAll = document.getElementById("tabCountAll");
        const tabLent = document.getElementById("tabCountLent");
        const tabBorrowed = document.getElementById("tabCountBorrowed");
        const tabPending = document.getElementById("tabCountPending");
        const tabSettled = document.getElementById("tabCountSettled");

        if (tabAll) tabAll.textContent = String(countAll);
        if (tabLent) tabLent.textContent = String(countLent);
        if (tabBorrowed) tabBorrowed.textContent = String(countBorrowed);
        if (tabPending) tabPending.textContent = String(countPending);
        if (tabSettled) tabSettled.textContent = String(countSettled);
    }

    function renderList() {
        const container = document.getElementById("loansListContainer");
        if (!container) return;

        let filtered = loansList;
        if (activeFilter === "LENT") {
            filtered = loansList.filter(l => l.type === "LENT");
        } else if (activeFilter === "BORROWED") {
            filtered = loansList.filter(l => l.type === "BORROWED");
        } else if (activeFilter === "PENDING") {
            filtered = loansList.filter(l => !l.isSettled);
        } else if (activeFilter === "SETTLED") {
            filtered = loansList.filter(l => l.isSettled);
        }

        if (filtered.length === 0) {
            const loanExpenses = getLoanCategoryExpenses();
            const loanConvertCta = loanExpenses.length > 0
                ? `<button type="button" class="btn-secondary btn-small btn-gold-outline" data-action="convert-first-loan">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5"/><path d="M8 21H3v-5"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>
                    <span>Convert "${escapeHtml(loanExpenses[0].description || 'Loan')}" (${getCurrencySymbol()}${formatAmount(loanExpenses[0].amount)})</span>
                   </button>`
                : "";

            container.innerHTML = `
                <div class="empty-state loan-empty-state">
                    <div class="loan-empty-icon-wrap">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                    </div>
                    <p class="loan-empty-title">No peer loans recorded in this view</p>
                    <span class="loan-empty-desc">
                        Track casual bill splits, borrowed cash, or peer loans without distorting your personal living expense budget.
                    </span>
                    <div class="loan-empty-actions">
                        <button type="button" class="btn-primary btn-small btn-purple-shadow" data-action="open-add-loan">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                            <span>Add New Adjustment</span>
                        </button>
                        ${loanConvertCta}
                    </div>
                </div>
            `;
            return;
        }

        const sym = getCurrencySymbol();

        let html = `
            <div class="loans-table-container">
                <table class="data-table loans-table">
                    <thead>
                        <tr class="loans-thead-tr">
                            <th class="loans-th">Date & Reminders</th>
                            <th class="loans-th">Person / Friend</th>
                            <th class="loans-th">Direction</th>
                            <th class="loans-th">Notes & Linked Expense</th>
                            <th class="loans-th loans-th-right">Amount</th>
                            <th class="loans-th loans-th-center">Status</th>
                            <th class="loans-th loans-th-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        for (const item of filtered) {
            const isLent = item.type === "LENT";
            const amtClass = isLent ? "loan-amt-lent" : "loan-amt-borrowed";
            const amtSign = isLent ? "+" : "-";
            const dirLabel = isLent ? "Lent (Receivable)" : "Borrowed (Payable)";
            const dirClass = isLent ? "loan-dir-lent" : "loan-dir-borrowed";
            const dirIcon = isLent
                ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17l9.2-9.2M17 17V7H7"/></svg>`
                : `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#EF4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 7l-9.2 9.2M7 7v10h10"/></svg>`;

            const statusBadge = item.isSettled
                ? `<span class="badge-status-settled"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#10B981" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Settled</span>`
                : `<span class="badge-status-pending"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Pending</span>`;

            const settleActionText = item.isSettled ? "Reopen" : "Mark Settled";

            const dueDateTag = item.dueDate
                ? `<div class="loan-due-text">Due: ${escapeHtml(item.dueDate)}</div>`
                : "";

            const reminderTag = item.reminderEnabled && !item.isSettled
                ? `<div class="loan-reminder-badge">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                    <span>${escapeHtml(item.reminderFrequency || 'DAILY')} @ ${escapeHtml(item.reminderTime || '10:00')}</span>
                   </div>`
                : "";

            const linkedExpenseTag = (item.expenseId || item.expenseDescription)
                ? `<div class="loan-linked-badge">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                    <span>Split from: <strong>${escapeHtml(item.expenseDescription || ('Expense #' + item.expenseId))}</strong> (${sym}${formatAmount(item.expenseAmount || 0)})</span>
                   </div>`
                : "";

            html += `
                <tr class="loans-tr">
                    <td class="loans-td loans-td-date">
                        <div>${escapeHtml(item.adjustmentDate)}</div>
                        ${dueDateTag}
                        ${reminderTag}
                    </td>
                    <td class="loans-td loans-td-person">
                        ${escapeHtml(item.counterparty)}
                    </td>
                    <td class="loans-td loans-td-direction">
                        <span class="loan-dir-badge ${dirClass}">
                            ${dirIcon}
                            ${dirLabel}
                        </span>
                    </td>
                    <td class="loans-td loans-td-notes">
                        <div>${item.notes ? escapeHtml(item.notes) : "<span class=\"opacity-40\">—</span>"}</div>
                        ${linkedExpenseTag}
                    </td>
                    <td class="loans-td loans-td-amount ${amtClass}">
                        <span class="stealth-sensitive">${amtSign}${sym}${formatAmount(item.amount)}</span>
                    </td>
                    <td class="loans-td loans-td-center">
                        ${statusBadge}
                    </td>
                    <td class="loans-td loans-td-right">
                        <button type="button" class="btn-text-icon btn-loan-settle ${item.isSettled ? 'is-settled' : ''}" data-action="toggle-settle" data-id="${item.id}" title="${item.isSettled ? 'Mark pending again' : 'Mark fully repaid'}">
                            ${settleActionText}
                        </button>
                        <button type="button" class="btn-text-icon btn-text-icon--danger btn-loan-delete" data-action="delete-loan" data-id="${item.id}" title="Delete this record">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                        </button>
                    </td>
                </tr>
            `;
        }

        html += `
                    </tbody>
                </table>
            </div>
        `;

        container.innerHTML = html;
    }

    function escapeHtml(str) {
        if (str == null) return "";
        return String(str).replace(/[&<>"']/g, m => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[m]));
    }

    function populateExpenseDropdown(selectedId = null) {
        const select = document.getElementById("loanExpenseId");
        if (!select) return;

        const sym = getCurrencySymbol();
        const currentVal = selectedId != null ? String(selectedId) : select.value;
        const allExpenses = (typeof window !== "undefined" && Array.isArray(window.allExpenses)) ? window.allExpenses : [];

        // Partition into "Loan" category vs general
        const loanCatExpenses = [];
        const otherExpenses = [];

        allExpenses.forEach(exp => {
            const cat = (exp.categoryName || "").toLowerCase();
            const desc = (exp.description || "").toLowerCase();
            if (cat.includes("loan") || cat.includes("borrow") || desc.includes("loan to") || desc.includes("loan from")) {
                loanCatExpenses.push(exp);
            } else {
                otherExpenses.push(exp);
            }
        });

        let html = '<option value="">-- None / Standalone Adjustment --</option>';

        if (loanCatExpenses.length > 0) {
            html += '<optgroup label="Expenses Tagged as \'Loan\' Category">';
            loanCatExpenses.forEach(exp => {
                const isSel = currentVal && String(exp.id) === String(currentVal) ? 'selected' : '';
                html += `<option value="${exp.id}" ${isSel}>${escapeHtml(exp.expenseDate)} · ${escapeHtml(exp.description || 'Loan')} (${sym}${formatAmount(exp.amount)})</option>`;
            });
            html += '</optgroup>';
        }

        if (otherExpenses.length > 0) {
            html += '<optgroup label="Recent Transactions">';
            otherExpenses.slice(0, 40).forEach(exp => {
                const isSel = currentVal && String(exp.id) === String(currentVal) ? 'selected' : '';
                html += `<option value="${exp.id}" ${isSel}>${escapeHtml(exp.expenseDate)} · ${escapeHtml(exp.description || 'Expense')} (${sym}${formatAmount(exp.amount)})</option>`;
            });
            html += '</optgroup>';
        }

        select.innerHTML = html;
    }

    async function toggleSettle(id) {
        const userId = getUserId();
        if (!userId) return;

        try {
            const updated = await mutateLoan(`/loans/${id}/settle/user/${userId}`, {
                method: "PUT"
            });

            if (updated && typeof updated === "object") {
                const idx = loansList.findIndex(l => l.id === id);
                if (idx !== -1) loansList[idx] = updated;
            }

            if (typeof showToast === "function") {
                showToast(updated?.isSettled ? "Marked as settled!" : "Reopened adjustment status.", "success");
            }
            await fetchLoans(true);
        } catch (err) {
            console.error("[LoansManager] Settle error:", err);
            if (typeof showToast === "function") showToast(err.message || "Error updating settlement status.", "error");
        }
    }

    async function deleteLoan(id) {
        const canConfirm = typeof window.appConfirm === "function" ? window.appConfirm : (msg) => Promise.resolve(confirm(msg));
        if (!(await canConfirm("Are you sure you want to delete this loan / adjustment record?"))) return;

        const userId = getUserId();
        if (!userId) return;

        try {
            await mutateLoan(`/loans/${id}/user/${userId}`, {
                method: "DELETE"
            });

            loansList = loansList.filter(l => l.id !== id);
            renderList();
            if (typeof showToast === "function") showToast("Record deleted successfully.", "success");
            await fetchLoans(true);
        } catch (err) {
            console.error("[LoansManager] Delete error:", err);
            if (typeof showToast === "function") showToast(err.message || "Error deleting record.", "error");
        }
    }

    function setupEventListeners() {
        document.addEventListener("click", (e) => {
            const btn = e.target.closest("[data-action]");
            if (!btn) return;
            const action = btn.dataset.action;
            if (action === "fetch-loans") {
                fetchLoans(true);
            } else if (action === "convert-first-loan") {
                convertFirstLoanCategoryExpense();
            } else if (action === "open-add-loan") {
                document.getElementById("addLoanBtn")?.click();
            } else if (action === "toggle-settle") {
                const id = Number(btn.dataset.id);
                if (id) toggleSettle(id);
            } else if (action === "delete-loan") {
                const id = Number(btn.dataset.id);
                if (id) deleteLoan(id);
            }
        });

        const addBtn = document.getElementById("addLoanBtn");
        const modal = document.getElementById("loanModal");
        const closeBtn = document.getElementById("closeLoanModalBtn");
        const cancelBtn = document.getElementById("cancelLoanModalBtn");
        const form = document.getElementById("loanAdjustmentForm");

        const typeLentBtn = document.getElementById("loanTypeLentBtn");
        const typeBorrowedBtn = document.getElementById("loanTypeBorrowedBtn");
        const typeInput = document.getElementById("loanType");

        const expenseSelect = document.getElementById("loanExpenseId");
        const reminderCheckbox = document.getElementById("loanReminderEnabled");
        const reminderOptions = document.getElementById("loanReminderOptions");
        const reminderFreqSelect = document.getElementById("loanReminderFrequency");
        const reminderDateGroup = document.getElementById("loanReminderDateGroup");

        function openModal() {
            if (!modal) return;
            form?.reset();
            populateExpenseDropdown();

            const dateInput = document.getElementById("loanDate");
            if (dateInput) dateInput.value = toLocalDateStr(new Date());

            if (reminderOptions) reminderOptions.style.display = "none";
            if (reminderDateGroup) reminderDateGroup.style.display = "none";

            selectType("LENT");
            if (typeof window.openModal === "function") {
                window.openModal(modal);
            } else {
                modal.removeAttribute("hidden");
                modal.classList.add("active");
                document.body.classList.add("modal-open");
                document.documentElement.classList.add("modal-open");
            }
        }

        function closeModal() {
            if (!modal) return;
            if (typeof window.closeModal === "function") {
                window.closeModal(modal);
            } else {
                modal.classList.remove("active");
                if (!document.querySelector(".modal-overlay.active")) {
                    document.body.classList.remove("modal-open");
                    document.documentElement.classList.remove("modal-open");
                }
            }
        }

        function selectType(t) {
            if (typeInput) typeInput.value = t;
            if (t === "LENT") {
                typeLentBtn?.classList.add("active");
                typeBorrowedBtn?.classList.remove("active");
            } else {
                typeBorrowedBtn?.classList.add("active");
                typeLentBtn?.classList.remove("active");
            }
        }

        addBtn?.addEventListener("click", openModal);
        closeBtn?.addEventListener("click", closeModal);
        cancelBtn?.addEventListener("click", closeModal);
        modal?.addEventListener("click", (e) => {
            if (e.target === modal) closeModal();
        });

        typeLentBtn?.addEventListener("click", () => selectType("LENT"));
        typeBorrowedBtn?.addEventListener("click", () => selectType("BORROWED"));

        // Connect previous expense auto-fill
        expenseSelect?.addEventListener("change", (e) => {
            const val = e.target.value;
            if (!val) return;
            const expId = parseInt(val, 10);
            const expenses = (typeof window !== "undefined" && Array.isArray(window.allExpenses)) ? window.allExpenses : [];
            const found = expenses.find(x => x.id === expId);
            if (found) {
                const amtInput = document.getElementById("loanAmount");
                const notesInput = document.getElementById("loanNotes");
                const dateInput = document.getElementById("loanDate");
                const counterInput = document.getElementById("loanCounterparty");

                if (amtInput && (!amtInput.value || parseFloat(amtInput.value) <= 0)) {
                    amtInput.value = found.amount;
                }
                if (notesInput && (!notesInput.value || notesInput.value.startsWith("Split:"))) {
                    notesInput.value = `Split: ${found.description || 'Expense'}`;
                }
                if (dateInput && found.expenseDate) {
                    dateInput.value = found.expenseDate;
                }
                if (counterInput && !counterInput.value) {
                    counterInput.value = found.description || "Friend";
                }
            }
        });

        // Reminder toggle handlers
        reminderCheckbox?.addEventListener("change", (e) => {
            if (reminderOptions) {
                reminderOptions.style.display = e.target.checked ? "block" : "none";
            }
        });

        reminderFreqSelect?.addEventListener("change", (e) => {
            if (reminderDateGroup) {
                reminderDateGroup.style.display = e.target.value === "ONCE" ? "block" : "none";
            }
        });

        // Tab filters
        document.querySelectorAll(".loan-tab-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".loan-tab-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                activeFilter = btn.dataset.filter || "ALL";
                renderList();
            });
        });

        // Form submit
        form?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const userId = getUserId();
            if (!userId) {
                if (typeof showToast === "function") showToast("Please log in first.", "error");
                return;
            }

            const counterparty = document.getElementById("loanCounterparty")?.value?.trim();
            const type = typeInput?.value || "LENT";
            const amount = parseFloat(document.getElementById("loanAmount")?.value);
            const adjustmentDate = document.getElementById("loanDate")?.value;
            const dueDate = document.getElementById("loanDueDate")?.value || null;
            const notes = document.getElementById("loanNotes")?.value?.trim() || null;
            const isSettled = document.getElementById("loanIsSettled")?.checked || false;

            const expenseIdVal = document.getElementById("loanExpenseId")?.value;
            const expenseId = expenseIdVal ? parseInt(expenseIdVal, 10) : null;

            const reminderEnabled = document.getElementById("loanReminderEnabled")?.checked || false;
            const reminderFrequency = reminderEnabled ? (document.getElementById("loanReminderFrequency")?.value || "DAILY") : null;
            const reminderTime = reminderEnabled ? (document.getElementById("loanReminderTime")?.value || "10:00") : null;
            const reminderDate = reminderEnabled ? (document.getElementById("loanReminderDate")?.value || null) : null;

            if (!counterparty || isNaN(amount) || amount <= 0 || !adjustmentDate) {
                if (typeof showToast === "function") showToast("Please enter all required fields.", "error");
                return;
            }

            const payload = {
                counterparty,
                type,
                amount,
                adjustmentDate,
                dueDate,
                notes,
                isSettled,
                expenseId,
                reminderEnabled,
                reminderFrequency,
                reminderTime,
                reminderDate
            };

            const submitBtn = form.querySelector('button[type="submit"]');
            if (submitBtn?.disabled) return;
            if (submitBtn) submitBtn.disabled = true;

            try {
                await mutateLoan(`/loans/user/${userId}`, {
                    method: "POST",
                    body: JSON.stringify(payload)
                });

                closeModal();
                if (typeof showToast === "function") {
                    showToast(`Recorded ${type === "LENT" ? "lent adjustment" : "loan borrowed"} successfully!`, "success");
                }
                await fetchLoans(true);
            } catch (err) {
                console.error("[LoansManager] Save error:", err);
                if (err?.status !== 401 && typeof showToast === "function") {
                    showToast(err.message || "Error saving record.", "error");
                }
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        });
    }

    function openWithExpense(expenseId, desc, amount, date) {
        if (window.event) window.event.__handled = true;
        const modal = document.getElementById("loanModal");
        const form = document.getElementById("loanAdjustmentForm");
        if (!modal) return;

        form?.reset();
        populateExpenseDropdown(expenseId);

        const typeInput = document.getElementById("loanType");
        if (typeInput) typeInput.value = "LENT";
        document.getElementById("loanTypeLentBtn")?.classList.add("active");
        document.getElementById("loanTypeBorrowedBtn")?.classList.remove("active");

        const amtInput = document.getElementById("loanAmount");
        if (amtInput && amount) amtInput.value = amount;

        const dateInput = document.getElementById("loanDate");
        if (dateInput) dateInput.value = date || toLocalDateStr(new Date());

        const notesInput = document.getElementById("loanNotes");
        if (notesInput && desc) notesInput.value = `Split for: ${desc}`;

        const counterInput = document.getElementById("loanCounterparty");
        if (counterInput && !counterInput.value) counterInput.value = desc || "Friend";

        const reminderOptions = document.getElementById("loanReminderOptions");
        if (reminderOptions) reminderOptions.style.display = "none";

        if (typeof window.openModal === "function") {
            window.openModal(modal);
        } else {
            modal.removeAttribute("hidden");
            modal.classList.add("active");
            document.body.classList.add("modal-open");
            document.documentElement.classList.add("modal-open");
        }

        setTimeout(() => {
            document.getElementById("loanCounterparty")?.focus();
        }, 150);
    }

    function convertFirstLoanCategoryExpense() {
        const loanExpenses = getLoanCategoryExpenses();
        if (loanExpenses.length === 0) {
            if (typeof showToast === "function") showToast("No expenses tagged with category 'Loan' found.", "info");
            return;
        }
        const first = loanExpenses[0];
        openWithExpense(first.id, first.description || "Loan Expense", first.amount, first.expenseDate);
    }

    function init() {
        setupEventListeners();
        fetchLoans();

        // Refresh whenever currency or ledger updates
        window.addEventListener("currencyChanged", () => {
            renderMetrics();
            renderList();
        });
    }

    if (typeof document !== "undefined" && document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

    global.LoansManager = {
        fetchLoans,
        toggleSettle,
        deleteLoan,
        renderMetrics,
        renderSkeleton,
        renderOfflineState,
        renderList,
        populateExpenseDropdown,
        openWithExpense,
        convertFirstLoanCategoryExpense
    };

})(typeof window !== "undefined" ? window : globalThis);
