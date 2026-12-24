/**
 * Expense Tracker Pro - Enterprise Command Center Engine
 * Multi-role RBAC, Telemetry HUD, Deep Security Drawer, ML Governance & Broadcast Studio
 */

(function () {
    "use strict";

    // ── Authentication & Security Guard ──────────────────────────────────────
    if (!localStorage.getItem("userId")) {
        window.location.replace("index.html");
        return;
    }

    let permissions = null;
    let autoRefreshTimer = null;
    let flowChart = null;
    let currentFlowDays = 30;

    let userPage = 0;
    const userPageSize = 15;
    let auditPage = 0;
    const auditPageSize = 15;

    let selectedDrawerUserId = null;
    let pendingStepUpAction = null;
    let searchTimer = null;
    const inflightRequests = new Map();

    function nextRequestSignal(key) {
        const prev = inflightRequests.get(key);
        if (prev) prev.abort();
        const controller = new AbortController();
        inflightRequests.set(key, controller);
        return controller.signal;
    }

    function isAbortError(err) {
        return Boolean(err && (err.isAborted || err.name === "AbortError"));
    }

    // ── Initialization ───────────────────────────────────────────────────────
    async function initAdminDashboard() {
        setupNavigation();
        setupAutoRefresh();
        setupInteractiveMockup();
        setupEventListeners();

        // Enhance native select elements with custom select controls
        if (typeof window.initAllCustomSelects === "function") {
            window.initAllCustomSelects();
        }

        // Listen for global theme or currency changes so charts & labels update dynamically
        document.addEventListener("themechange", () => {
            if (flowChart) loadFlowChart(currentFlowDays);
        });
        document.addEventListener("currencyChanged", () => {
            if (flowChart) loadFlowChart(currentFlowDays);
        });

        try {
            await loadPermissions();
            if (!permissions) return;
            const isAdminOrSuper = permissions.role === "ROLE_ADMIN" || permissions.role === "ROLE_SUPER_ADMIN";
            await loadMissionControl();
            if (isAdminOrSuper) {
                await loadTelemetryHud();
            }
            await loadFlowChart(30);
            if (isAdminOrSuper) {
                await loadDatabaseTopology();
            }
        } catch (err) {
            console.error("Initial load failure:", err);
            handleUnauthorized(err);
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initAdminDashboard);
    } else {
        void initAdminDashboard();
    }

    function hasCapability(flag, fallback) {
        return permissions && typeof permissions[flag] === "boolean" ? permissions[flag] : Boolean(fallback);
    }

    function setControlHidden(el, hidden) {
        if (!el) return;
        el.classList.toggle("d-none", hidden);
    }

    function filterRoleDropdowns() {
        const isSuper = permissions?.role === "ROLE_SUPER_ADMIN";
        ["createUserRole", "editUserRole", "drawerRoleSelect"].forEach(id => {
            const sel = document.getElementById(id);
            if (!sel) return;
            Array.from(sel.options).forEach(opt => {
                if (opt.value === "ROLE_ADMIN" || opt.value === "ROLE_SUPER_ADMIN") {
                    opt.hidden = !isSuper;
                    opt.disabled = !isSuper;
                }
            });
        });
    }

    // ── RBAC & Permissions ───────────────────────────────────────────────────
    async function loadPermissions() {
        try {
            permissions = await apiRequest("/admin/me/permissions");
            const allowedRoles = ["ROLE_SUPPORT", "ROLE_ADMIN", "ROLE_SUPER_ADMIN"];
            if (!permissions || !allowedRoles.includes(permissions.role)) {
                handleUnauthorized({ status: 403 });
                return;
            }

            const isSuper = permissions.role === "ROLE_SUPER_ADMIN";
            const isAdminOrSuper = isSuper || permissions.role === "ROLE_ADMIN";

            const nameEl = document.getElementById("sidebarOperatorName");
            const roleEl = document.getElementById("sidebarOperatorRole");
            const avatarEl = document.getElementById("sidebarAvatar");

            if (nameEl) nameEl.textContent = permissions.username || "Operator";
            if (roleEl) roleEl.textContent = permissions.role || "ROLE_ADMIN";
            if (avatarEl) avatarEl.textContent = (permissions.username || "A").charAt(0).toUpperCase();

            const canProvision = hasCapability("canProvisionUsers", isSuper);
            const canDelete = hasCapability("canDeleteUsers", isSuper);
            const canManage = hasCapability("canManageUsers", isAdminOrSuper);
            const canModifyRoles = hasCapability("canModifyRoles", isSuper);
            const canBroadcast = hasCapability("canBroadcastNotifications", isSuper);
            const canModerateMl = hasCapability("canModerateMl", isAdminOrSuper);
            const canFailover = hasCapability("canTriggerFailover", isSuper);
            const canClearCache = hasCapability("canClearCache", isAdminOrSuper);
            const canExportAudit = hasCapability("canExportAudit", isSuper);
            const canExportDb = hasCapability("canExportDatabase", isSuper);
            const canRetrain = hasCapability("canTriggerMlRetrain", isSuper);
            const canViewData = hasCapability("canViewPlatformData", isSuper);
            const canViewLogs = hasCapability("canViewSystemLogs", isAdminOrSuper);
            const canViewAudit = hasCapability("canViewAuditLogs", isAdminOrSuper);

            // Provisioning, editing, deleting, role changes, broadcasts, retraining, platform DB & exports are SUPER_ADMIN only
            setControlHidden(document.getElementById("openCreateUserModalBtn"), !canProvision);
            setControlHidden(document.getElementById("drawerRoleChangeGroup"), !canModifyRoles);
            setControlHidden(document.getElementById("drawerDeleteUserBtn"), !canDelete);
            setControlHidden(document.getElementById("drawerRevokeSessionsBtn"), !canManage);
            setControlHidden(document.getElementById("drawerToggleLockBtn"), !canManage);
            setControlHidden(document.getElementById("drawerResetPinLockoutBtn"), !hasCapability("canUnlockSecurityPin", true));
            setControlHidden(document.getElementById("drawerSuperAdminSection"), !canManage && !canModifyRoles && !canDelete);

            const navTabPermissions = {
                logsTab: canViewLogs,
                broadcastTab: canBroadcast,
                resilienceTab: isAdminOrSuper,
                databaseTab: canViewData,
                auditTab: canViewAudit
            };
            Object.entries(navTabPermissions).forEach(([tabId, allowed]) => {
                const navBtn = document.querySelector(`.admin-nav-item[data-tab="${tabId}"]`);
                setControlHidden(navBtn, !allowed);
            });

            const failoverBtn = document.getElementById("triggerFailoverSnapshotBtn");
            if (failoverBtn) {
                failoverBtn.disabled = !canFailover;
                setControlHidden(failoverBtn, !canFailover);
            }
            const broadcastBtn = document.getElementById("sendBroadcastBtn");
            if (broadcastBtn) broadcastBtn.disabled = !canBroadcast;

            const retrainBtn = document.getElementById("triggerManualRetrainBtn");
            if (retrainBtn) {
                retrainBtn.disabled = !canRetrain;
                setControlHidden(retrainBtn, !canRetrain);
            }

            const exportAuditBtn = document.getElementById("exportAuditCsvBtn");
            if (exportAuditBtn) {
                exportAuditBtn.disabled = !canExportAudit;
                setControlHidden(exportAuditBtn, !canExportAudit);
            }

            setControlHidden(document.getElementById("exportLedgerJsonBtn"), !canExportDb);
            setControlHidden(document.getElementById("downloadSnapshotSqliteBtn"), !canExportDb);
            setControlHidden(document.getElementById("quickPurgeCacheBtn"), !canClearCache);

            const sandboxBtn = document.getElementById("runSandboxInferenceBtn");
            if (sandboxBtn) sandboxBtn.disabled = !canModerateMl;

            filterRoleDropdowns();
        } catch (e) {
            handleUnauthorized(e);
        }
    }

    function handleUnauthorized(err) {
        if (err?.status === 401 || err?.isSessionExpired) {
            if (typeof window.handleSessionExpired === "function") {
                void window.handleSessionExpired("Your session has expired. Please sign in again.");
            } else {
                ["token", "userId", "userName", "userEmail", "userRole", "userUsername", "userProfilePicture"].forEach((key) => {
                    try { localStorage.removeItem(key); } catch {}
                });
                window.location.replace("index.html");
            }
            return;
        }
        if (err?.status === 403) {
            alert("Access Denied: You do not possess the required administrative clearance to access this console.");
            window.location.replace("dashboard.html");
        }
    }

    let lastAdminSessionCheckAt = Date.now();
    function verifyAdminSessionOnResume() {
        if (document.hidden || Date.now() - lastAdminSessionCheckAt < 30000) return;
        lastAdminSessionCheckAt = Date.now();
        if (typeof apiRequest === "function") {
            apiRequest("/auth/session", { skipCache: true, retry: false }).catch((err) => {
                if (err?.status === 401 || err?.isSessionExpired) {
                    handleUnauthorized(err);
                }
            });
        }
    }
    document.addEventListener("visibilitychange", verifyAdminSessionOnResume);
    window.addEventListener("focus", verifyAdminSessionOnResume);

    // ── Navigation & Tabs ────────────────────────────────────────────────────
    function setupNavigation() {
        const navItems = document.querySelectorAll(".admin-nav-item");
        const views = document.querySelectorAll(".admin-content-view");
        const topbarTitle = document.getElementById("topbarTitle");
        const topbarSubtitle = document.getElementById("topbarSubtitle");

        const tabMetadata = {
            overviewTab: { title: "Mission Control", sub: "Platform KPIs, live telemetry, and cash flow velocity" },
            usersTab: { title: "User Security & Directory", sub: "Search, moderate, inspect PIN lockouts, and manage account privileges" },
            logsTab: { title: "Application Logs & Observability", sub: "Live server event stream, error diagnostics, and kernel buffer inspection" },
            mlTab: { title: "ML & AI Governance", sub: "Model accuracy, interactive inference sandbox, and user correction queue" },
            broadcastTab: { title: "Broadcast Studio", sub: "Compose platform-wide push alerts with real-time mobile preview" },
            resilienceTab: { title: "Resilience & Ops", sub: "3-tier database cluster state, failover snapshots & cache oversight" },
            databaseTab: { title: "Platform Database & Financial Ledgers", sub: "Inspect all user expenses, incomes, and multi-tenant ledger data" },
            auditTab: { title: "Compliance Audit Trail", sub: "Immutable non-repudiation records and CSV export for regulatory oversight" }
        };

        navItems.forEach(item => {
            item.addEventListener("click", () => {
                const targetId = item.getAttribute("data-tab");
                navItems.forEach(i => i.classList.remove("active"));
                views.forEach(v => {
                    v.classList.remove("active");
                    v.classList.add("d-none");
                    v.style.display = "";
                });

                item.classList.add("active");
                const targetView = document.getElementById(targetId);
                if (targetView) {
                    targetView.classList.add("active");
                    targetView.classList.remove("d-none");
                    targetView.style.display = "";
                }

                if (tabMetadata[targetId] && topbarTitle && topbarSubtitle) {
                    topbarTitle.textContent = tabMetadata[targetId].title;
                    topbarSubtitle.textContent = tabMetadata[targetId].sub;
                }

                // Lazy load
                if (targetId === "usersTab") loadUsersDirectory();
                if (targetId === "logsTab") loadApplicationLogs();
                if (targetId === "mlTab") { loadMlStats(); loadMlFeedbackQueue(); loadMlRetrainingLogs(); }
                if (targetId === "resilienceTab") { loadResilienceDiagnostics(); loadDatabaseTopology(); }
                if (targetId === "databaseTab") loadPlatformDatabase();
                if (targetId === "auditTab") loadAuditLogs();

                // Keep clicked tab in view
                item.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });

                // Re-initialize custom dropdown selects whenever views become visible
                setTimeout(() => {
                    if (typeof window.initAllCustomSelects === "function") {
                        window.initAllCustomSelects();
                    }
                }, 40);
            });
        });

        // Initialize taskbar horizontal scroll controls & chevrons
        const tabsNav = document.getElementById("adminStreamTabs");
        const scrollLeftBtn = document.getElementById("adminNavScrollLeft");
        const scrollRightBtn = document.getElementById("adminNavScrollRight");

        function updateScrollButtons() {
            if (!tabsNav) return;
            const scrollLeft = Math.ceil(tabsNav.scrollLeft);
            const maxScroll = Math.max(0, tabsNav.scrollWidth - tabsNav.clientWidth);

            if (maxScroll <= 4) {
                // All tabs comfortably fit within view
                if (scrollLeftBtn) scrollLeftBtn.style.display = "none";
                if (scrollRightBtn) scrollRightBtn.style.display = "none";
                return;
            }

            if (scrollLeftBtn) {
                scrollLeftBtn.style.display = "inline-flex";
                scrollLeftBtn.disabled = scrollLeft <= 4;
            }
            if (scrollRightBtn) {
                scrollRightBtn.style.display = "inline-flex";
                scrollRightBtn.disabled = scrollLeft >= (maxScroll - 4);
            }
        }

        if (tabsNav) {
            tabsNav.addEventListener("scroll", updateScrollButtons, { passive: true });
            window.addEventListener("resize", updateScrollButtons);
            setTimeout(updateScrollButtons, 50);
            setTimeout(updateScrollButtons, 200);
            setTimeout(updateScrollButtons, 600);

            // Smooth wheel scroll (handling both deltaX and deltaY)
            tabsNav.addEventListener("wheel", (e) => {
                if (tabsNav.scrollWidth > tabsNav.clientWidth) {
                    const delta = e.deltaX !== 0 ? e.deltaX : e.deltaY;
                    if (delta !== 0) {
                        e.preventDefault();
                        tabsNav.scrollLeft += (delta * 1.25);
                        updateScrollButtons();
                    }
                }
            }, { passive: false });

            const scrollStep = 240;
            scrollLeftBtn?.addEventListener("click", () => {
                if (typeof tabsNav.scrollBy === "function") {
                    tabsNav.scrollBy({ left: -scrollStep, behavior: "smooth" });
                } else {
                    tabsNav.scrollLeft -= scrollStep;
                }
                setTimeout(updateScrollButtons, 320);
            });
            scrollRightBtn?.addEventListener("click", () => {
                if (typeof tabsNav.scrollBy === "function") {
                    tabsNav.scrollBy({ left: scrollStep, behavior: "smooth" });
                } else {
                    tabsNav.scrollLeft += scrollStep;
                }
                setTimeout(updateScrollButtons, 320);
            });

            // Desktop mouse drag-to-scroll support
            let isDragging = false;
            let startMouseX = 0;
            let initialScroll = 0;

            tabsNav.addEventListener("mousedown", (e) => {
                if (e.target.closest("button")) return;
                isDragging = true;
                startMouseX = e.pageX - tabsNav.offsetLeft;
                initialScroll = tabsNav.scrollLeft;
                tabsNav.style.cursor = "grabbing";
            });

            window.addEventListener("mouseup", () => {
                if (isDragging) {
                    isDragging = false;
                    tabsNav.style.cursor = "";
                    updateScrollButtons();
                }
            });

            tabsNav.addEventListener("mousemove", (e) => {
                if (!isDragging) return;
                e.preventDefault();
                const x = e.pageX - tabsNav.offsetLeft;
                const walk = (x - startMouseX) * 1.4;
                tabsNav.scrollLeft = initialScroll - walk;
                updateScrollButtons();
            });
        }
    }

    // ── Auto-Refresh Orchestrator ────────────────────────────────────────────
    function setupAutoRefresh() {
        const sel = document.getElementById("autoRefreshSelector");
        if (!sel) return;

        sel.addEventListener("change", (e) => {
            const intervalMs = parseInt(e.target.value, 10);
            if (autoRefreshTimer) clearInterval(autoRefreshTimer);

            if (intervalMs > 0) {
                autoRefreshTimer = setInterval(pollTelemetry, intervalMs);
                showToast(`Live polling active (${intervalMs / 1000}s)`, "info");
            } else {
                showToast("Live polling paused", "info");
            }
        });

        // Default 30s
        autoRefreshTimer = setInterval(pollTelemetry, 30000);
        window.addEventListener("pagehide", () => {
            if (autoRefreshTimer) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
        }, { once: true });
    }

    let telemetryInFlight = false;
    async function pollTelemetry() {
        if (document.hidden || telemetryInFlight) return;
        telemetryInFlight = true;
        try {
            const pill = document.getElementById("heartbeatPill");
            const text = document.getElementById("heartbeatText");
            if (pill) pill.className = "status-badge badge-netflow";
            if (text) text.textContent = "Syncing…";

            const isAdminOrSuper = permissions?.role === "ROLE_ADMIN" || permissions?.role === "ROLE_SUPER_ADMIN";
            await Promise.all([
                loadMissionControl(),
                isAdminOrSuper ? loadTelemetryHud() : Promise.resolve()
            ]);

            const activeTab = document.querySelector(".admin-nav-item.active")?.getAttribute("data-tab");
            if (activeTab === "logsTab") {
                loadApplicationLogs();
            }

            if (pill) pill.className = "status-badge badge-success";
            if (text) text.textContent = "Telemetry Online";
        } catch {
            const pill = document.getElementById("heartbeatPill");
            const text = document.getElementById("heartbeatText");
            if (pill) pill.className = "status-badge badge-warning";
            if (text) text.textContent = "Telemetry Degraded";
        }
    }

    // ── Mission Control KPI Metrics ──────────────────────────────────────────
    async function loadMissionControl() {
        try {
            const summary = await apiRequest("/admin/metrics/summary");
            if (!summary) return;

            document.getElementById("metricTotalUsers").textContent = (summary.totalUsers || 0).toLocaleString();
            document.getElementById("metricActiveUsersSub").textContent = `${(summary.activeUsers || 0).toLocaleString()} Active`;
            document.getElementById("metricLockedUsers").textContent = (summary.lockedUsers || 0).toLocaleString();

            // Field names mirror AdminSummaryMetricsDto (totalExpensesAmount / totalExpensesCount / totalIncomesAmount).
            document.getElementById("metricExpenseAmount").textContent = formatCurrency(summary.totalExpensesAmount);
            document.getElementById("metricExpenseCountSub").textContent = `${(summary.totalExpensesCount || 0).toLocaleString()} debits`;

            document.getElementById("metricIncomeAmount").textContent = formatCurrency(summary.totalIncomesAmount);

            // Update badge on nav tab
            const userBadge = document.getElementById("navUsersCount");
            if (userBadge) userBadge.textContent = summary.totalUsers || 0;

        } catch (e) {
            console.error("Mission control error:", e);
        } finally {
            telemetryInFlight = false;
        }
    }

    async function loadTelemetryHud() {
        try {
            const tel = await apiRequest("/admin/system/telemetry");
            if (!tel) return;

            // Process & System CPU
            const procCpu = Math.round(Number(tel.processCpuPercent ?? 0));
            const sysCpu = Math.round(Number(tel.systemCpuPercent ?? 0));
            const cpuProcEl = document.getElementById("hudCpuProcess");
            const cpuSysEl = document.getElementById("hudCpuSystem");
            const cpuBarEl = document.getElementById("hudCpuBar");
            if (cpuProcEl) cpuProcEl.textContent = `${procCpu}%`;
            if (cpuSysEl) cpuSysEl.textContent = `${sysCpu}%`;
            if (cpuBarEl) cpuBarEl.style.width = `${Math.min(100, Math.max(3, procCpu))}%`;

            // System Physical RAM
            const ramUsed = Number(tel.physicalRamUsedMb ?? 0);
            const ramTotal = Number(tel.physicalRamTotalMb ?? 0);
            const ramUsedEl = document.getElementById("hudRamUsed");
            const ramTotalEl = document.getElementById("hudRamTotal");
            const ramBarEl = document.getElementById("hudRamBar");
            if (ramUsedEl) ramUsedEl.textContent = ramUsed.toLocaleString();
            if (ramTotalEl) ramTotalEl.textContent = ramTotal.toLocaleString();
            if (ramBarEl && ramTotal > 0) {
                const ramPct = Math.min(100, Math.round((ramUsed / ramTotal) * 100));
                ramBarEl.style.width = `${Math.max(3, ramPct)}%`;
            }

            // JVM Heap Allocation
            const heapUsed = Number(tel.heapUsedMb ?? 0);
            const heapMax = Number(tel.heapMaxMb ?? 0);
            const heapUsedEl = document.getElementById("hudHeapUsed");
            const heapMaxEl = document.getElementById("hudHeapMax");
            const heapBarEl = document.getElementById("hudHeapBar");
            if (heapUsedEl) heapUsedEl.textContent = heapUsed.toLocaleString();
            if (heapMaxEl) heapMaxEl.textContent = heapMax.toLocaleString();
            if (heapBarEl && heapMax > 0) {
                const heapPercent = Math.min(100, Math.round((heapUsed / heapMax) * 100));
                heapBarEl.style.width = `${Math.max(3, heapPercent)}%`;
            }

            // Disk Storage Capacity
            const diskUsed = Number(tel.diskUsedGb ?? 0);
            const diskTotal = Number(tel.diskTotalGb ?? 0);
            const diskFree = Number(tel.diskFreeGb ?? 0);
            const diskUsedEl = document.getElementById("hudDiskUsed");
            const diskTotalEl = document.getElementById("hudDiskTotal");
            const diskFreeEl = document.getElementById("hudDiskFree");
            const diskBarEl = document.getElementById("hudDiskBar");
            if (diskUsedEl) diskUsedEl.textContent = diskUsed;
            if (diskTotalEl) diskTotalEl.textContent = diskTotal;
            if (diskFreeEl) diskFreeEl.textContent = diskFree;
            if (diskBarEl && diskTotal > 0) {
                const diskPct = Math.min(100, Math.round((diskUsed / diskTotal) * 100));
                diskBarEl.style.width = `${Math.max(3, diskPct)}%`;
            }

            // HikariCP Saturation
            const activeConns = Number(tel.hikariActiveConnections ?? 0);
            const totalConns = Number(tel.hikariTotalConnections ?? 10);
            const maxPool = Number(tel.hikariMaxPoolSize ?? totalConns ?? 20);
            const activeConnsEl = document.getElementById("hudActiveConns");
            const totalConnsEl = document.getElementById("hudTotalConns");
            const maxPoolEl = document.getElementById("hudMaxPool");
            const connBarEl = document.getElementById("hudHikariBar");
            if (activeConnsEl) activeConnsEl.textContent = activeConns;
            if (totalConnsEl) totalConnsEl.textContent = totalConns;
            if (maxPoolEl) maxPoolEl.textContent = maxPool;
            if (connBarEl && maxPool > 0) {
                const connPercent = Math.min(100, Math.round((activeConns / maxPool) * 100));
                connBarEl.style.width = `${Math.max(5, connPercent)}%`;
            }

            // Engine & Host details
            const dbProductEl = document.getElementById("hudDbProduct");
            if (dbProductEl) dbProductEl.textContent = tel.databaseProductName || "PostgreSQL";

            const osNameEl = document.getElementById("hudOsName");
            if (osNameEl) osNameEl.textContent = tel.osName || "Linux";

            const threadsDetailEl = document.getElementById("hudThreadsDetail");
            if (threadsDetailEl) {
                const live = tel.liveThreadCount ?? "--";
                const peak = tel.peakThreadCount ?? "--";
                threadsDetailEl.textContent = `${live} live (${peak} peak)`;
            }

            const uptimeSec = Number(tel.uptimeSeconds || 0);
            const hours = Math.floor(uptimeSec / 3600);
            const minutes = Math.floor((uptimeSec % 3600) / 60);
            const uptimeEl = document.getElementById("hudUptime");
            if (uptimeEl) {
                uptimeEl.textContent = hours > 0 ? `Uptime: ${hours}h ${minutes}m` : `Uptime: ${minutes}m`;
            }
        } catch (e) {
            console.error("Telemetry HUD error:", e);
        }
    }

    // ── Volume Trends Chart ──────────────────────────────────────────────────
    window.switchTrendsDays = async function (days) {
        currentFlowDays = days;
        await loadFlowChart(days);
    };

    async function loadFlowChart(days) {
        try {
            const params = new URLSearchParams({ days: String(days) });
            const data = await apiRequest(`/admin/metrics/trends?${params.toString()}`, {
                signal: nextRequestSignal("flowChart")
            });
            if (!Array.isArray(data)) return;

            const labels = data.map(d => d.date);
            const outflows = data.map(d => Number(d.expenseAmount || 0));
            const inflows = data.map(d => Number(d.incomeAmount || 0));

            const canvas = document.getElementById("adminFlowChart");
            if (!canvas) return;

            if (flowChart) flowChart.destroy();

            const isLight = document.documentElement.getAttribute("data-theme") === "light";
            const gridColor = isLight ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.05)";
            const textColor = isLight ? "#475569" : "#A8A395";
            const tooltipBg = isLight ? "#FFFFFF" : "#171A14";
            const tooltipTitleColor = isLight ? "#0F172A" : "#ECE7D8";
            const tooltipBorder = isLight ? "rgba(212, 175, 55, 0.35)" : "rgba(199, 154, 62, 0.35)";
            const currencyCode = typeof window.getSelectedCurrency === "function" ? window.getSelectedCurrency() : "INR";
            const currencySymbol = typeof window.getCurrencySymbol === "function" ? window.getCurrencySymbol() : currencyCode;

            flowChart = new Chart(canvas, {
                type: "line",
                data: {
                    labels: labels,
                    datasets: [
                        {
                            label: `Platform Outflow (${currencySymbol})`,
                            data: outflows,
                            borderColor: isLight ? "#DC2626" : "#EF4444",
                            backgroundColor: isLight ? "rgba(220, 38, 38, 0.08)" : "rgba(239, 68, 68, 0.08)",
                            borderWidth: 2,
                            fill: true,
                            tension: 0.35,
                            pointRadius: 4,
                            pointHoverRadius: 6
                        },
                        {
                            label: `Platform Inflow (${currencySymbol})`,
                            data: inflows,
                            borderColor: isLight ? "#059669" : "#10B981",
                            backgroundColor: isLight ? "rgba(5, 150, 105, 0.08)" : "rgba(16, 185, 129, 0.08)",
                            borderWidth: 2,
                            fill: true,
                            tension: 0.35,
                            pointRadius: 4,
                            pointHoverRadius: 6
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            labels: {
                                color: textColor,
                                font: { family: "'Hanken Grotesk', sans-serif", weight: 600 }
                            }
                        },
                        tooltip: {
                            backgroundColor: tooltipBg,
                            borderColor: tooltipBorder,
                            borderWidth: 1,
                            titleColor: tooltipTitleColor,
                            bodyColor: isLight ? "#B45309" : "#C79A3E",
                            callbacks: {
                                label: ctx => `${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}`
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { color: gridColor },
                            ticks: { color: textColor, maxTicksLimit: 12 }
                        },
                        y: {
                            grid: { color: gridColor },
                            ticks: {
                                color: textColor,
                                callback: val => {
                                    if (typeof window.formatGlobalCompactCurrency === "function") {
                                        return window.formatGlobalCompactCurrency(val);
                                    }
                                    return new Intl.NumberFormat(undefined, {
                                        style: "currency",
                                        currency: currencyCode,
                                        notation: "compact",
                                        maximumFractionDigits: 1
                                    }).format(Number(val || 0));
                                }
                            }
                        }
                    }
                }
            });
        } catch (e) {
            if (isAbortError(e)) return;
            console.error("Chart load error:", e);
        }
    }

    // ── User Directory & Security Moderation (Full CRUD) ──────────────────────
    async function loadUsersDirectory() {
        const query = document.getElementById("userDirectorySearch")?.value?.trim() || "";
        const role = document.getElementById("userRoleFilterSelect")?.value || "";
        const tbody = document.getElementById("userTableBody");
        if (!tbody) return;

        tbody.innerHTML = `<tr><td colspan="8" class="table-msg-row">Querying secured user registry…</td></tr>`;

        try {
            const params = new URLSearchParams({
                page: String(userPage),
                size: String(userPageSize)
            });
            if (query) params.set("query", query);
            if (role) params.set("role", role);

            const data = await apiRequest(`/admin/users?${params.toString()}`, {
                signal: nextRequestSignal("usersDirectory")
            });
            if (!data || !Array.isArray(data.content) || data.content.length === 0) {
                tbody.innerHTML = `<tr><td colspan="8" class="table-msg-row">No users match the search criteria.</td></tr>`;
                return;
            }

            tbody.innerHTML = "";
            populateDbUserFilter(data.content);
            data.content.forEach(u => {
                const tr = document.createElement("tr");

                // A locked account outranks a disabled one; both outrank "Active".
                const isLocked = u.accountLocked;
                const isDisabled = u.enabled === false;
                const statusHtml = isLocked
                    ? `<span class="status-badge badge-subs">● Locked</span>`
                    : isDisabled
                        ? `<span class="status-badge badge-warning">● Disabled</span>`
                        : `<span class="status-badge badge-success">● Active</span>`;

                const dateStr = u.createdAt
                    ? new Date(u.createdAt).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })
                    : "—";

                const isSuper = permissions?.role === "ROLE_SUPER_ADMIN";
                const isAdminOrSuper = isSuper || permissions?.role === "ROLE_ADMIN";
                const canInspect = hasCapability("canManageUsers", isAdminOrSuper);
                const canEdit = hasCapability("canEditUsers", isSuper);
                const canDelete = hasCapability("canDeleteUsers", isSuper);

                const actionButtonsHtml = [
                    canInspect ? `<button class="btn-secondary admin-btn-action" data-action="inspect" data-id="${u.id}" title="Inspect Details & Security">Inspect</button>` : "",
                    canEdit ? `<button class="btn-secondary admin-btn-action" data-action="edit" data-id="${u.id}" title="Edit Account">Edit</button>` : "",
                    canDelete ? `<button class="btn-danger admin-btn-danger" data-action="delete" data-id="${u.id}" data-name="${escapeHtml(u.name || u.username)}" title="Delete User">Delete</button>` : "",
                    (!canInspect && !canEdit && !canDelete && hasCapability("canUnlockSecurityPin", true))
                        ? `<button class="btn-secondary admin-btn-action" data-action="reset-pin" data-id="${u.id}" data-name="${escapeHtml(u.name || u.username)}" title="Reset Failed PIN Lockout">Reset PIN</button>`
                        : ""
                ].join("");

                tr.innerHTML = `
                    <td class="admin-td-mono" data-label="User ID">#${escapeHtml(u.id)}</td>
                    <td data-label="Account Name">
                        <div class="admin-td-stack">
                            <strong class="admin-user-title">${escapeHtml(u.name || "Unnamed")}</strong>
                            <div class="admin-user-handle">@${escapeHtml(u.username || "—")}</div>
                        </div>
                    </td>
                    <td class="admin-user-email" data-label="Email Address">${escapeHtml(u.email)}</td>
                    <td data-label="Privilege Tier"><span class="status-badge badge-netflow">${escapeHtml(u.role)}</span></td>
                    <td data-label="Security State">${statusHtml}</td>
                    <td class="admin-td-mono-main" data-label="Expenses">${u.expenseCount || 0}</td>
                    <td class="text-muted-xs" data-label="Registered">${dateStr}</td>
                    <td class="text-right admin-td-actions" data-label="Actions">
                        <div class="admin-user-actions">
                            ${actionButtonsHtml}
                        </div>
                    </td>
                `;

                // Row action dispatch
                tr.addEventListener("click", (e) => {
                    const btn = e.target.closest("button[data-action]");
                    if (btn) {
                        e.stopPropagation();
                        const action = btn.dataset.action;
                        const uid = Number(btn.dataset.id);
                        if (action === "inspect") {
                            openUserDrawer(uid);
                        } else if (action === "edit") {
                            openEditUserModal(uid);
                        } else if (action === "delete") {
                            const name = btn.dataset.name || `User #${uid}`;
                            confirmDeleteUser(uid, name);
                        } else if (action === "reset-pin") {
                            apiRequest(`/admin/users/${uid}/reset-pin-lockout`, { method: "POST" })
                                .then(() => showToast("User PIN lockout reset successfully", "success"))
                                .catch(err => showToast(err.message || "Failed to reset PIN lockout", "error"));
                        }
                        return;
                    }
                    if (canInspect) {
                        openUserDrawer(u.id);
                    }
                });

                tbody.appendChild(tr);
            });

            // Pagination Controls
            const totalPages = data.totalPages || 1;
            document.getElementById("userPaginationLabel").textContent =
                `Page ${userPage + 1} of ${totalPages} (${data.totalElements || 0} accounts)`;
            document.getElementById("userPrevBtn").disabled = userPage <= 0;
            document.getElementById("userNextBtn").disabled = userPage >= totalPages - 1;

        } catch (e) {
            if (isAbortError(e)) return;
            console.error("User directory load error:", e);
            tbody.innerHTML = `<tr><td colspan="8" class="table-msg-row text-accent">Failed to load user directory.</td></tr>`;
        }
    }

    async function openUserDrawer(userId) {
        selectedDrawerUserId = userId;
        const drawer = document.getElementById("userDrawer");
        const overlay = document.getElementById("drawerOverlay");

        try {
            const d = await apiRequest(`/admin/users/${userId}/details`);
            if (!d) return;

            document.getElementById("drawerName").textContent = d.name || "Unnamed User";
            document.getElementById("drawerEmail").textContent = `${d.email} (@${d.username || "—"})`;
            document.getElementById("drawerAvatar").textContent = (d.name || "U").charAt(0).toUpperCase();

            const roleBadge = document.getElementById("drawerRoleBadge");
            roleBadge.textContent = d.role;

            const statusBadge = document.getElementById("drawerStatusBadge");
            const drawerDisabled = d.enabled === false;
            statusBadge.className = d.accountLocked
                ? "status-badge badge-subs"
                : drawerDisabled ? "status-badge badge-warning" : "status-badge badge-success";
            statusBadge.textContent = d.accountLocked
                ? "● Account Locked"
                : drawerDisabled ? "● Account Disabled" : "● Account Active";

            document.getElementById("drawerHasPin").textContent = d.hasSecurityPin ? "Configured & Active" : "Not Set";
            document.getElementById("drawerFailedPin").textContent = `${d.failedPinAttempts || 0} / 5 attempts`;

            document.getElementById("drawerExpenseCount").textContent = (d.expenseCount || 0).toLocaleString();
            document.getElementById("drawerExpenseSum").textContent = formatCurrency(d.totalExpenseSum || 0);
            document.getElementById("drawerIncomeCount").textContent = (d.incomeCount || 0).toLocaleString();
            document.getElementById("drawerIncomeSum").textContent = formatCurrency(d.totalIncomeSum || 0);

            const toggleLockBtn = document.getElementById("drawerToggleLockBtn");
            toggleLockBtn.textContent = d.accountLocked ? "Unlock Account" : "Lock Account";
            toggleLockBtn.className = (d.accountLocked ? "btn-primary" : "btn-danger") + " admin-drawer-btn";

            const roleSelect = document.getElementById("drawerRoleSelect");
            if (roleSelect) roleSelect.value = d.role;

            drawer.classList.add("open");
            overlay.classList.add("open");
            overlay.classList.add("active");

            setTimeout(() => {
                if (typeof window.initAllCustomSelects === "function") window.initAllCustomSelects();
            }, 30);

            // Fetch this user specific real-time transactions into drawer table
            loadUserDrawerLedger(userId, "expenses");
        } catch (e) {
            console.error("Open drawer error:", e);
            showToast("Failed to fetch user security details", "error");
        }
    }

    async function loadUserDrawerLedger(userId, type) {
        const tbody = document.getElementById("drawerLedgerTableBody");
        if (!tbody) return;
        tbody.innerHTML = `<tr><td colspan="4" class="table-msg-row pad-16">Loading transactions…</td></tr>`;

        document.getElementById("drawerTabExpensesBtn")?.classList.toggle("active", type === "expenses");
        document.getElementById("drawerTabIncomesBtn")?.classList.toggle("active", type === "incomes");

        try {
            const endpoint = type === "incomes" ? `/admin/data/incomes?userId=${userId}&size=25` : `/admin/data/expenses?userId=${userId}&size=25`;
            const data = await apiRequest(endpoint);
            const items = Array.isArray(data) ? data : (data?.content || []);

            if (items.length === 0) {
                tbody.innerHTML = `<tr><td colspan="4" class="table-msg-row pad-16">No records found for this user.</td></tr>`;
                return;
            }

            tbody.innerHTML = "";
            items.forEach(it => {
                const tr = document.createElement("tr");
                const dateStr = it.date || it.expenseDate || it.incomeDate || "—";
                const dClean = dateStr !== "—" ? new Date(dateStr).toLocaleDateString() : "—";
                const cat = escapeHtml(it.categoryName || it.category || it.source || "General");
                const amt = formatCurrency(it.amount || 0);
                const desc = escapeHtml(it.description || it.note || "—");

                tr.innerHTML = `
                    <td class="text-muted" data-label="Date">${dClean}</td>
                    <td data-label="Category"><span class="status-badge badge-netflow">${cat}</span></td>
                    <td class="${type === 'incomes' ? 'admin-td-inflow' : 'admin-td-outflow'}" data-label="Amount">
                        ${type === 'incomes' ? '+' : '-'}${amt}
                    </td>
                    <td class="admin-desc-cell" data-label="Description">${desc}</td>
                `;
                tbody.appendChild(tr);
            });
        } catch {
            tbody.innerHTML = `<tr><td colspan="4" class="table-msg-row pad-16 text-danger">Error loading transactions</td></tr>`;
        }
    }

    // ── Platform Database Multi-Tenant Ledger Inspection ─────────────────────
    let dbPage = 0;
    const dbPageSize = 25;
    let dbStreamType = "expenses";
    let dbSelectedUserId = "";

    function populateDbUserFilter(users) {
        const sel = document.getElementById("dbUserFilterSelect");
        if (!sel || !Array.isArray(users)) return;
        const currentVal = sel.value;
        sel.innerHTML = `<option value="">All Platform Users</option>`;
        users.forEach(u => {
            const opt = document.createElement("option");
            opt.value = u.id;
            opt.textContent = `User #${u.id} - ${u.name || u.username} (${u.email})`;
            sel.appendChild(opt);
        });
        sel.value = currentVal;
    }

    async function loadPlatformDatabase() {
        const tbody = document.getElementById("databaseTableBody");
        if (!tbody) return;

        tbody.innerHTML = `<tr><td colspan="7" class="table-msg-row">Querying platform database…</td></tr>`;

        try {
            const endpoint = dbStreamType === "incomes" ? "/admin/data/incomes" : "/admin/data/expenses";
            const params = new URLSearchParams({
                page: String(dbPage),
                size: String(dbPageSize)
            });
            if (dbSelectedUserId) {
                params.set("userId", String(dbSelectedUserId));
            }

            const data = await apiRequest(`${endpoint}?${params.toString()}`, {
                signal: nextRequestSignal("platformDatabase")
            });
            const items = Array.isArray(data) ? data : (data?.content || []);

            if (items.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" class="table-msg-row">No records found in this stream.</td></tr>`;
                document.getElementById("dbPaginationLabel").textContent = `Showing page ${dbPage + 1}`;
                document.getElementById("dbPrevBtn").disabled = dbPage === 0;
                document.getElementById("dbNextBtn").disabled = true;
                return;
            }

            tbody.innerHTML = "";
            items.forEach(item => {
                const tr = document.createElement("tr");
                const isExpense = dbStreamType === "expenses";
                const amountFormatted = formatCurrency(item.amount || 0);
                const dateStr = item.date || item.expenseDate || item.incomeDate || item.createdAt || "—";
                const dateClean = dateStr !== "—" ? new Date(dateStr).toLocaleDateString() : "—";
                const categoryOrSource = escapeHtml(item.categoryName || item.category || item.source || "General");
                const desc = escapeHtml(item.description || item.note || "—");
                const method = escapeHtml(item.paymentMethod || item.incomeType || (item.recurring ? "Subscription" : "One-off"));
                const userDisplay = item.userId ? `#${item.userId} (${escapeHtml(item.userName || item.username || item.userEmail || "User")})` : "System";

                tr.innerHTML = `
                    <td class="admin-td-mono" data-label="Txn ID">#${escapeHtml(item.id)}</td>
                    <td class="text-bold-main text-xs" data-label="User">${userDisplay}</td>
                    <td class="text-muted-xs" data-label="Date">${dateClean}</td>
                    <td data-label="Category / Source"><span class="status-badge badge-netflow">${categoryOrSource}</span></td>
                    <td class="${isExpense ? 'admin-td-outflow' : 'admin-td-inflow'}" data-label="Amount">
                        ${isExpense ? '-' : '+'}${amountFormatted}
                    </td>
                    <td class="admin-desc-cell-wide" data-label="Description">${desc}</td>
                    <td data-label="Method / Type"><span class="admin-method-badge">${method}</span></td>
                `;
                tbody.appendChild(tr);
            });

            document.getElementById("dbPaginationLabel").textContent = `Showing page ${dbPage + 1} (${items.length} records)`;
            document.getElementById("dbPrevBtn").disabled = dbPage === 0;
            const totalPages = data?.totalPages !== undefined ? data.totalPages : (items.length < dbPageSize ? dbPage + 1 : dbPage + 2);
            document.getElementById("dbNextBtn").disabled = (dbPage + 1) >= totalPages;
        } catch (e) {
            if (isAbortError(e)) return;
            console.error("Database load error:", e);
            tbody.innerHTML = `<tr><td colspan="7" class="table-msg-row text-danger">Failed to load platform database: ${escapeHtml(e.message)}</td></tr>`;
        }
    }

    function closeUserDrawer() {
        document.getElementById("userDrawer")?.classList.remove("open");
        const overlay = document.getElementById("drawerOverlay");
        if (overlay) {
            overlay.classList.remove("open");
            overlay.classList.remove("active");
        }
        selectedDrawerUserId = null;
    }

    // ── User Edit Modal Logic ────────────────────────────────────────────────
    async function openEditUserModal(userId) {
        try {
            const d = await apiRequest(`/admin/users/${userId}/details`);
            if (!d) return;

            document.getElementById("editUserId").value = d.id;
            document.getElementById("editUserSubtitle").textContent = `Updating record for #${d.id} (${d.username || "—"})`;
            document.getElementById("editUserName").value = d.name || "";
            document.getElementById("editUserUsername").value = d.username || "";
            document.getElementById("editUserEmail").value = d.email || "";
            document.getElementById("editUserRole").value = d.role;
            document.getElementById("editUserStatus").value = d.accountLocked ? "LOCKED" : "ACTIVE";
            document.getElementById("editUserPassword").value = "";
            document.getElementById("editUserPin").value = "";
            document.getElementById("editUserAdminPin").value = "";

            const modal = document.getElementById("editUserModal");
            modal.classList.add("active");
                modal.querySelectorAll(".sandbox-bar-fill[data-pct]").forEach(el => { el.style.width = el.dataset.pct + "%"; });
            modal.classList.add("open");

            setTimeout(() => {
                if (typeof window.initAllCustomSelects === "function") window.initAllCustomSelects();
                document.getElementById("editUserName")?.focus();
            }, 50);
        } catch (e) {
            showToast("Failed to fetch user details for editing: " + e.message, "error");
        }
    }

    function closeEditUserModal() {
        const modal = document.getElementById("editUserModal");
        if (modal) {
            modal.classList.remove("active");
            modal.classList.remove("open");
        }
        document.getElementById("editUserForm")?.reset();
    }

    // ── User Deletion Confirmation with Step-Up PIN ──────────────────────────
    function confirmDeleteUser(userId, userName) {
        if (permissions && permissions.username && userName === permissions.username) {
            showToast("Self-deletion of your active administrator account is prohibited", "error");
            return;
        }

        triggerStepUpVerification({
            title: `Permanently Delete User #${userId}`,
            desc: `Are you sure you want to permanently delete user "${userName}"? This purges all transactions, tokens, and records. Action cannot be undone. Requires 6-digit Security PIN.`,
            onConfirm: async (pin) => {
                const res = await apiRequest(`/admin/users/${userId}`, {
                    method: "DELETE",
                    headers: { "X-Step-Up-Pin": pin }
                });
                showToast(res.message || `User #${userId} deleted`, "success");
                loadUsersDirectory();
                loadMissionControl();
            }
        });
    }

    // ── 3-Tier Multi-Cloud Database Topology ─────────────────────────────────
    async function loadDatabaseTopology(isManualProbe = false) {
        const sStatusEl = document.getElementById("dbServerStatus");
        const nStatusEl = document.getElementById("dbNeonStatus");
        const hStatusEl = document.getElementById("dbHfStatus");

        if (isManualProbe) {
            if (sStatusEl) { sStatusEl.className = "status-badge badge-warning"; sStatusEl.innerHTML = '<span class="pulse-dot pulse-dot-probing"></span>PROBING...'; }
            if (nStatusEl) { nStatusEl.className = "status-badge badge-warning"; nStatusEl.innerHTML = '<span class="pulse-dot pulse-dot-probing"></span>PROBING...'; }
            if (hStatusEl) { hStatusEl.className = "status-badge badge-warning"; hStatusEl.innerHTML = '<span class="pulse-dot pulse-dot-probing"></span>PROBING...'; }
            const lat1 = document.getElementById("dbServerLatency");
            const lat2 = document.getElementById("dbNeonLatency");
            const lat3 = document.getElementById("dbHfLatency");
            if (lat1) lat1.textContent = "Pinging…";
            if (lat2) lat2.textContent = "Pinging…";
            if (lat3) lat3.textContent = "Pinging…";
        }

        try {
            const data = await apiRequest("/admin/resilience/database-state");
            if (!data) throw new Error("No database state returned by server");

            // Server Primary Engine
            const s = data.server || data.serverDatabase;
            if (s) {
                if (sStatusEl) {
                    const status = (s.healthStatus || s.status || "ONLINE").toUpperCase();
                    sStatusEl.textContent = status.includes("ONLINE") ? "ONLINE" : (status.includes("DEGRADED") ? "DEGRADED" : status);
                    sStatusEl.className = status.includes("ONLINE") ? "status-badge badge-success" : (status.includes("DEGRADED") ? "status-badge badge-warning" : "status-badge badge-netflow");
                }
                const vendorEl = document.getElementById("dbServerVendor");
                if (vendorEl) vendorEl.textContent = s.engine || s.vendor || "PostgreSQL";
                const latEl = document.getElementById("dbServerLatency");
                if (latEl) latEl.textContent = `${s.latencyMs ?? 1} ms`;
                const connEl = document.getElementById("dbServerConns");
                if (connEl) connEl.textContent = `${s.activeConnections ?? 1} / ${s.maxConnections ?? 10} pool`;
                const catEl = document.getElementById("dbServerCatalog");
                if (catEl) catEl.textContent = s.databaseName || s.catalog || "expensetracker";
                const noteEl = document.getElementById("dbServerNotes");
                if (noteEl) noteEl.textContent = s.routingMode ? `Routing Mode: ${s.routingMode}` : (s.notes || "Primary high-throughput transactional engine");
            }

            // Neon Serverless PostgreSQL
            const n = data.neon || data.neonCloudDatabase;
            if (n) {
                if (nStatusEl) {
                    const status = (n.status || "STANDBY").toUpperCase();
                    nStatusEl.textContent = status.includes("ONLINE") ? "ONLINE" : "STANDBY";
                    nStatusEl.className = status.includes("ONLINE") ? "status-badge badge-success" : "status-badge badge-netflow";
                }
                const vendorEl = document.getElementById("dbNeonVendor");
                if (vendorEl) vendorEl.textContent = n.host ? `Serverless (${n.host.split('.')[0]})` : (n.vendor || "Serverless Neon PG");
                const latEl = document.getElementById("dbNeonLatency");
                if (latEl) latEl.textContent = `${n.latencyMs ?? 28} ms`;
                const connEl = document.getElementById("dbNeonConns");
                if (connEl) connEl.textContent = `${n.activeConnections ?? 1} / ${n.maxPoolSize ?? n.maxConnections ?? 10} active`;
                const catEl = document.getElementById("dbNeonCatalog");
                if (catEl) catEl.textContent = n.host || n.databaseName || "neon-expensetracker";
                const noteEl = document.getElementById("dbNeonNotes");
                if (noteEl) noteEl.textContent = n.lastProbeStatus ? `${n.lastProbeStatus} • SSL: ${n.sslMode || 'require'}` : (n.notes || "Cloud serverless tier configured for multi-zone durability");
            }

            // Hugging Face Spaces Failover
            const h = data.huggingFace || data.huggingFaceSpaces;
            if (h) {
                if (hStatusEl) {
                    const status = (h.status || (h.isConfigured ? "ONLINE" : "STANDBY")).toUpperCase();
                    hStatusEl.textContent = status.includes("ONLINE") ? "ONLINE" : "STANDBY";
                    hStatusEl.className = status.includes("ONLINE") ? "status-badge badge-success" : "status-badge badge-subs";
                }
                const vendorEl = document.getElementById("dbHfVendor");
                if (vendorEl) vendorEl.textContent = h.cipherAlgorithm ? `Git LFS + ${h.cipherAlgorithm}` : (h.vendor || "Git LFS + SQLite Cipher");
                const latEl = document.getElementById("dbHfLatency");
                if (latEl) latEl.textContent = `${h.latencyMs ?? 45} ms`;
                const connEl = document.getElementById("dbHfConns");
                if (connEl) connEl.textContent = (h.status?.toUpperCase().includes("ONLINE") || h.isConfigured) ? "Ready & Synced" : "Standby";
                const catEl = document.getElementById("dbHfCatalog");
                if (catEl) catEl.textContent = h.spaceName || h.databaseName || "Yoge-2004/expense-tracker-backend";
                const noteEl = document.getElementById("dbHfNotes");
                if (noteEl) noteEl.textContent = h.tokenScopeDiagnosis ? `${h.tokenScopeDiagnosis}` : (h.notes || "Secondary failover replica with AES-256-GCM snapshot sync");
            }

            if (isManualProbe) {
                document.querySelectorAll("#databaseTopologyGrid .card").forEach(c => {
                    c.style.transition = "box-shadow 0.35s ease, transform 0.2s ease";
                    c.style.boxShadow = "0 0 16px rgba(199, 154, 62, 0.45)";
                    setTimeout(() => { c.style.boxShadow = ""; }, 1000);
                });
            }

            return data;
        } catch (e) {
            console.error("Database topology query error:", e);
            if (isManualProbe) {
                if (sStatusEl) { sStatusEl.className = "status-badge badge-warning"; sStatusEl.textContent = "UNREACHABLE"; }
                if (nStatusEl) { nStatusEl.className = "status-badge badge-warning"; nStatusEl.textContent = "STANDBY"; }
                if (hStatusEl) { hStatusEl.className = "status-badge badge-warning"; hStatusEl.textContent = "STANDBY"; }
                throw e;
            }
        }
    }

    // ── ML Governance & Feedback Queue ───────────────────────────────────────
    async function loadMlStats() {
        try {
            const stats = await apiRequest("/admin/ml/stats");
            if (!stats) return;

            const activeModelEl = document.getElementById("mlActiveModel");
            if (activeModelEl) activeModelEl.textContent = stats.activeModelVersion || stats.activeModel || "TF-IDF";

            const pendingEl = document.getElementById("mlPendingFeedback");
            if (pendingEl) pendingEl.textContent = `${stats.pendingFeedbackCount ?? stats.pendingFeedback ?? 0} Pending Review`;

            const totalEl = document.getElementById("mlTotalFeedback");
            if (totalEl) totalEl.textContent = (stats.totalFeedbackCount ?? stats.totalFeedback ?? 0).toLocaleString();

            const reviewedEl = document.getElementById("mlReviewedFeedback");
            if (reviewedEl) reviewedEl.textContent = `${(stats.reviewedFeedbackCount ?? 0).toLocaleString()} reviewed corrections`;
        } catch (e) {
            console.error("ML stats error:", e);
        }
    }

    async function loadMlFeedbackQueue() {
        const queueList = document.getElementById("feedbackQueueList");
        if (!queueList) return;

        try {
            const raw = await apiRequest("/admin/ml/feedback/pending");
            const data = Array.isArray(raw) ? raw : (raw?.content || []);
            if (data.length === 0) {
                queueList.innerHTML = `<div class="admin-viewport-msg">All feedback items reviewed. Queue clear!</div>`;
                return;
            }

            queueList.innerHTML = "";
            const isSuper = permissions?.role === "ROLE_SUPER_ADMIN";
            const isAdminOrSuper = isSuper || permissions?.role === "ROLE_ADMIN";
            const canModerate = hasCapability("canModerateMl", isAdminOrSuper);

            data.forEach(item => {
                const card = document.createElement("div");
                card.className = "card ml-feedback-item-card";

                const desc = escapeHtml(item.text || item.expenseDescription || "Category feedback");
                const predicted = escapeHtml(item.predictedCategory || item.suggestedCategory || "—");
                const corrected = escapeHtml(item.correctedCategory || item.userSelectedCategory || "—");
                const user = escapeHtml(item.userEmail ? `by ${item.userEmail}` : "");
                const status = String(item.trainingStatus || item.status || "eligible").toLowerCase();
                const isPending = status === "pending" || status === "eligible";

                card.innerHTML = `
                    <div class="ml-feedback-card-header">
                        <strong class="ml-feedback-desc">"${desc}"</strong>
                        <span class="ml-feedback-user">${user} · <span class="status-badge badge-netflow">${escapeHtml(status)}</span></span>
                    </div>
                    <div class="ml-feedback-comparison">
                        <span class="ml-feedback-pred">Model: ${predicted}</span>
                        <span class="ml-feedback-arrow">➔</span>
                        <span class="ml-feedback-corr">User: ${corrected}</span>
                    </div>
                    ${canModerate && isPending ? `
                    <div class="ml-feedback-actions">
                        <button class="btn-primary btn-ml-review" data-action="review-ml" data-id="${item.id}" data-decision="approved">
                            Accept Correction
                        </button>
                        <button class="btn-secondary btn-ml-review" data-action="review-ml" data-id="${item.id}" data-decision="dismissed">
                            Reject
                        </button>
                    </div>` : ""}
                `;
                queueList.appendChild(card);
            });

            if (!queueList.dataset.bound) {
                queueList.dataset.bound = "true";
                queueList.addEventListener("click", (e) => {
                    const btn = e.target.closest("[data-action='review-ml']");
                    if (!btn) return;
                    const id = Number(btn.dataset.id);
                    const decision = btn.dataset.decision;
                    if (id && decision) {
                        reviewMlFeedback(id, decision);
                    }
                });
            }

        } catch (e) {
            console.error("ML queue error:", e);
        }
    }

    window.reviewMlFeedback = async function (id, decision) {
        try {
            const normalizedDecision =
                decision === "ACCEPT" || decision === "approved" ? "approved" : "dismissed";
            await apiRequest(`/admin/ml/feedback/${id}/review`, {
                method: "POST",
                body: JSON.stringify({ decision: normalizedDecision })
            });
            showToast(`Correction marked as ${normalizedDecision}`, "success");
            loadMlStats();
            loadMlFeedbackQueue();
            loadMlRetrainingLogs();
        } catch (e) {
            showToast(e.message || "Failed to submit review", "error");
        }
    };

    // ── Continuous ML Retraining Observability ────────────────────────────────
    async function loadMlRetrainingLogs() {
        const tbody = document.getElementById("retrainingRunsTbody");
        const logsEl = document.getElementById("retrainTerminalLogs");
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="6" class="table-msg-row pad-16">Syncing automated retraining logs…</td></tr>`;
        }

        try {
            const data = await apiRequest("/admin/ml/retrain/logs");
            if (!data) return;

            // Dynamically populate the 5 Production Models from backend fleet
            const fleetList = Array.isArray(data.fleet) ? data.fleet : (Array.isArray(data.activeFleet) ? data.activeFleet : (Array.isArray(data.models) ? data.models : []));
            window.ACTIVE_ML_FLEET = fleetList;

            if (fleetList.length >= 5) {
                const m1 = fleetList[0];
                if (m1) {
                    const st = document.getElementById("mlModel1_status");
                    if (st) {
                        st.textContent = m1.status === "ONLINE_ACTIVE" ? "● ONLINE" : "● OFFLINE";
                        st.className = m1.status === "ONLINE_ACTIVE" ? "status-badge badge-success" : "status-badge badge-secondary";
                    }
                    const activeModelEl = document.getElementById("mlActiveModel");
                    if (activeModelEl) activeModelEl.textContent = m1.modelName || m1.name;
                    const meta1 = document.getElementById("mlModel1_meta");
                    if (meta1) meta1.textContent = `${m1.accuracy || "Real-time SGD"} · ${m1.version || "v2.5.0"}`;
                }

                const m2 = fleetList[1];
                if (m2) {
                    const st = document.getElementById("mlModel2_status");
                    if (st) {
                        st.textContent = m2.status === "ONLINE_ACTIVE" ? "● ONLINE" : "● OFFLINE";
                        st.className = m2.status === "ONLINE_ACTIVE" ? "status-badge badge-success" : "status-badge badge-secondary";
                    }
                    const name2 = document.getElementById("mlModel2_name");
                    if (name2) name2.textContent = m2.modelName || m2.name;
                    const meta2 = document.getElementById("mlModel2_meta");
                    if (meta2) meta2.textContent = `${m2.accuracy || "N-Gram Matcher"} · ${m2.version || "v1.4.0"}`;
                }

                const m3 = fleetList[2];
                if (m3) {
                    const st = document.getElementById("mlModel3_status");
                    if (st) {
                        st.textContent = m3.status === "ONLINE_ACTIVE" ? "● ONLINE" : "● OFFLINE";
                        st.className = m3.status === "ONLINE_ACTIVE" ? "status-badge badge-success" : "status-badge badge-secondary";
                    }
                    const name3 = document.getElementById("mlModel3_name");
                    if (name3) name3.textContent = m3.modelName || m3.name;
                    const meta3 = document.getElementById("mlModel3_meta");
                    if (meta3) meta3.textContent = `${m3.accuracy || "Cosine Sim"} · ${m3.version || "v2.1.0"}`;
                }

                const m4 = fleetList[3];
                if (m4) {
                    const st = document.getElementById("mlModel4_status");
                    if (st) {
                        st.textContent = m4.status === "ONLINE_ACTIVE" ? "● ONLINE" : "● OFFLINE";
                        st.className = m4.status === "ONLINE_ACTIVE" ? "status-badge badge-success" : "status-badge badge-secondary";
                    }
                    const name4 = document.getElementById("mlModel4_name");
                    if (name4) name4.textContent = m4.modelName || m4.name;
                    const meta4 = document.getElementById("mlModel4_meta");
                    if (meta4) meta4.textContent = `${m4.accuracy || "Dynamic Z-Score"} · ${m4.version || "v1.2.0"}`;
                }

                const m5 = fleetList[4];
                if (m5) {
                    const st = document.getElementById("mlModel5_status");
                    if (st) {
                        st.textContent = m5.status === "ONLINE_ACTIVE" ? "● ONLINE" : "● OFFLINE";
                        st.className = m5.status === "ONLINE_ACTIVE" ? "status-badge badge-success" : "status-badge badge-secondary";
                    }
                    const name5 = document.getElementById("mlModel5_name");
                    if (name5) name5.textContent = m5.modelName || m5.name;
                    const meta5 = document.getElementById("mlModel5_meta");
                    if (meta5) meta5.textContent = `${m5.accuracy || "Holt-Winters"} · ${m5.version || "v1.3.0"}`;
                }
            }

            // Continuous Training Progress Bar
            if (data.automation) {
                const approved = Number(data.automation.currentApprovedFeedback || 0);
                const threshold = Number(data.automation.feedbackThreshold || 500);
                const pct = Math.min(100, Math.round((approved / threshold) * 100));
                const label = document.getElementById("mlRetrainProgressLabel");
                if (label) label.textContent = `${approved.toLocaleString()} / ${threshold.toLocaleString()} Approved Samples (${pct}%)`;
                const bar = document.getElementById("mlRetrainProgressBar");
                if (bar) bar.style.width = pct + "%";
            }

            if (tbody) {
                const runs = Array.isArray(data.runs) ? data.runs : [];
                if (runs.length === 0) {
                    tbody.innerHTML = `<tr><td colspan="6" class="table-msg-row pad-16">No retraining runs recorded yet.</td></tr>`;
                } else {
                    tbody.innerHTML = "";
                    runs.forEach(r => {
                        const tr = document.createElement("tr");
                        const isSuccess = (r.status || "").includes("COMPLETED") || (r.status || "").includes("PROMOTED");
                        const isWarning = (r.status || "").includes("SKIPPED") || (r.status || "").includes("RUNNING");
                        const badgeClass = isSuccess ? "badge-success" : (isWarning ? "badge-warning" : "badge-subs");

                        let samplesCount = "0";
                        if (r.feedbackConsumed !== undefined && r.feedbackConsumed !== null) {
                            samplesCount = Number(r.feedbackConsumed).toLocaleString();
                        } else if (r.feedbackCount !== undefined && r.feedbackCount !== null) {
                            samplesCount = Number(r.feedbackCount).toLocaleString();
                        } else if (r.metrics && r.metrics.samples !== undefined && r.metrics.samples !== null) {
                            samplesCount = Number(r.metrics.samples).toLocaleString();
                        }

                        let metricsStr = "";
                        if (r.metrics && typeof r.metrics === "object") {
                            const f1 = Number(r.metrics.macroF1 ?? r.metrics.test_macro_f1 ?? 0).toFixed(3);
                            const acc = Number(r.metrics.accuracy ?? r.metrics.test_accuracy ?? 0).toFixed(3);
                            const samples = Number(r.metrics.samples ?? r.feedbackConsumed ?? r.feedbackCount ?? 0).toLocaleString();
                            metricsStr = `Macro F1: ${f1} | Acc: ${acc} (${samples} samples)`;
                        } else if (r.details) {
                            metricsStr = escapeHtml(r.details);
                        } else if (r.message) {
                            metricsStr = escapeHtml(r.message);
                        } else if (r.status && r.status.includes("SKIPPED")) {
                            metricsStr = `Feedback count (${samplesCount}) below 500-sample threshold. Baseline maintained.`;
                        } else {
                            metricsStr = "Baseline maintained (no drift detected)";
                        }

                        const timeClean = r.timestamp ? new Date(r.timestamp).toLocaleString() : "—";

                        tr.innerHTML = `
                            <td class="admin-td-pad admin-td-mono-primary" data-label="Run ID">${escapeHtml(r.runId || "—")}</td>
                            <td class="admin-td-pad text-muted-xs text-nowrap" data-label="Timestamp">${timeClean}</td>
                            <td class="admin-td-pad text-xs text-nowrap" data-label="Trigger"><span class="status-badge badge-netflow admin-badge-flex">${escapeHtml(r.trigger || "CRON")}</span></td>
                            <td class="admin-td-pad text-nowrap" data-label="Status"><span class="status-badge ${badgeClass} admin-badge-flex-gap">● ${escapeHtml(r.status || "UNKNOWN")}</span></td>
                            <td class="admin-td-pad font-mono text-nowrap" data-label="Feedback Consumed">${samplesCount}</td>
                            <td class="admin-td-pad admin-metrics-cell" data-label="Details / Metrics" title="${escapeHtml(r.message || r.details || "")}">${metricsStr}</td>
                        `;
                        tbody.appendChild(tr);
                    });
                }
            }

            if (logsEl && data.terminalLogs) {
                const rawLogs = Array.isArray(data.terminalLogs) ? data.terminalLogs.join("\n") : data.terminalLogs;
                logsEl.textContent = collapseTqdm(rawLogs);
                logsEl.scrollTop = logsEl.scrollHeight;
            }
        } catch (e) {
            console.error("Retraining logs query error:", e);
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="6" class="table-msg-row pad-16 text-danger">Failed to load retraining logs: ${escapeHtml(e.message)}</td></tr>`;
            }
        }
    }

    // ── Live Broadcast Mockup ────────────────────────────────────────────────
    function setupInteractiveMockup() {
        const titleInput = document.getElementById("broadcastTitle");
        const bodyInput = document.getElementById("broadcastBody");
        const previewTitle = document.getElementById("previewTitle");
        const previewBody = document.getElementById("previewBody");
        const clock = document.getElementById("phoneMockupClock");

        if (clock) {
            const now = new Date();
            clock.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }

        if (titleInput && previewTitle) {
            titleInput.addEventListener("input", () => {
                previewTitle.textContent = titleInput.value.trim() || "System Notice Headline";
            });
        }

        if (bodyInput && previewBody) {
            bodyInput.addEventListener("input", () => {
                previewBody.textContent = bodyInput.value.trim() || "Announcement message text will update in real time as you compose.";
            });
        }
    }

    // ── Application Logs & Observability ─────────────────────────────
    let cachedLogs = [];
    let logSearchDebounceTimer = null;

    function collapseTqdm(text) {
        if (!text) return "";
        const lines = text.split(/\r?\n/);
        const result = [];
        let inProgress = false;
        for (const line of lines) {
            const isTqdm = line.includes("%|") || (line.includes("it/s") && line.includes("[")) || (line.includes("s/it") && line.includes("["));
            if (isTqdm) {
                if (inProgress && result.length > 0) {
                    result[result.length - 1] = line;
                } else {
                    result.push(line);
                    inProgress = true;
                }
            } else {
                inProgress = false;
                result.push(line);
            }
        }
        return result.join("\n");
    }

    async function loadApplicationLogs() {
        const viewport = document.getElementById("logsTerminalViewport");
        const countEl = document.getElementById("logEntriesCount");
        const level = document.getElementById("logLevelSelect")?.value || "ALL";
        const lines = document.getElementById("logLinesSelect")?.value || "150";
        const query = document.getElementById("logFilterSearch")?.value?.trim() || "";

        try {
            const params = new URLSearchParams({ lines: String(lines) });
            if (level && level !== "ALL") params.set("level", level);
            if (query) params.set("query", query);

            const logs = await apiRequest(`/admin/system/logs?${params.toString()}`, {
                signal: nextRequestSignal("appLogs")
            });
            if (!Array.isArray(logs)) return;
            cachedLogs = logs;

            if (countEl) countEl.textContent = `${logs.length} events`;
            if (!viewport) return;

            if (logs.length === 0) {
                viewport.innerHTML = `<div class="admin-viewport-msg">No matching log events recorded in buffer.</div>`;
                return;
            }

            // Deduplicate consecutive tqdm progress entries across the log stream
            const dedupedLogs = [];
            let lastProgressLogger = null;
            for (const entry of logs) {
                const msg = entry.message || "";
                const isTqdm = msg.includes("%|") || (msg.includes("it/s") && msg.includes("[")) || (msg.includes("s/it") && msg.includes("["));
                const loggerVal = entry.logger || entry.loggerName || "";
                if (isTqdm && lastProgressLogger === loggerVal && dedupedLogs.length > 0) {
                    dedupedLogs[dedupedLogs.length - 1] = entry;
                } else {
                    dedupedLogs.push(entry);
                    lastProgressLogger = isTqdm ? loggerVal : null;
                }
            }

            const html = dedupedLogs.map(entry => {
                const ts = entry.timestamp ? entry.timestamp.replace("T", " ").replace("Z", "") : "";
                let lvl = (entry.level || "INFO").toUpperCase();
                if (lvl === "WARNING") lvl = "WARN";
                if (lvl === "CRITICAL" || lvl === "FATAL") lvl = "ERROR";

                const threadVal = entry.thread || entry.threadName || "";
                const thread = threadVal ? `[${escapeHtml(threadVal)}]` : "";
                const loggerVal = entry.logger || entry.loggerName || "";
                const isPython = loggerVal.startsWith("expense_ml") || loggerVal.startsWith("uvicorn") || loggerVal.includes("python");
                const serviceBadge = isPython ? `<span class="status-badge badge-warning text-2xs mr-2">PYTHON</span>` : `<span class="status-badge badge-netflow text-2xs mr-2">SPRING</span>`;
                const logger = loggerVal ? escapeHtml(loggerVal) : "";
                const msg = escapeHtml(entry.message || "");
                const isProgressLine = msg.includes("%|") || (msg.includes("it/s") && msg.includes("["));

                return `<div class="log-line log-${lvl.toLowerCase()}${isProgressLine ? ' log-progress' : ''}">` +
                    `<span class="log-ts">${escapeHtml(ts)}</span>` +
                    serviceBadge +
                    `<span class="log-badge ${lvl}">${lvl}</span>` +
                    (thread ? `<span class="log-thread">${thread}</span>` : "") +
                    (logger ? `<span class="log-logger">${logger}:</span>` : "") +
                    `<span class="log-msg log-msg-${lvl.toLowerCase()}${isProgressLine ? ' font-mono text-cyan' : ''}">${msg}</span>` +
                `</div>`;
            }).join("");

            viewport.innerHTML = html;

            const autoScroll = document.getElementById("logAutoScrollCheck")?.checked;
            if (autoScroll) {
                viewport.scrollTop = viewport.scrollHeight;
            }
        } catch (err) {
            if (isAbortError(err)) return;
            console.error("Failed to load application logs:", err);
            if (viewport) {
                viewport.innerHTML = `<div class="admin-viewport-err">Failed to retrieve logs: ${escapeHtml(err.message || "Unknown error")}</div>`;
            }
        }
    }

    // ── Resilience & Storage Diagnostics ─────────────────────────────────────
    async function loadResilienceDiagnostics() {
        const box = document.getElementById("resilienceConsoleOutput");
        const badge = document.getElementById("hfStatusBadge");
        const spaceSub = document.getElementById("hfSpaceNameSub");

        try {
            const diag = await apiRequest("/admin/resilience/status");
            if (!diag) return;

            const configured = diag.isConfigured ?? diag.configured;
            badge.textContent = configured ? "ONLINE & SYNCHRONIZED" : "NOT CONFIGURED";
            badge.style.color = configured ? "var(--metric-inflow)" : "var(--metric-outflow)";
            spaceSub.textContent = `Space: ${diag.space || "Not Configured"}`;
            box.textContent = JSON.stringify(diag, null, 2);
        } catch (e) {
            box.textContent = "Error inspecting resilience telemetry: " + e.message;
        }
    }

    // ── Compliance Audit Trail ───────────────────────────────────────────────
    async function loadAuditLogs() {
        const query = document.getElementById("auditLogSearch")?.value?.trim() || "";
        const tbody = document.getElementById("auditTableBody");
        if (!tbody) return;

        tbody.innerHTML = `<tr><td colspan="7" class="table-msg-row">Streaming audit trail…</td></tr>`;

        try {
            const params = new URLSearchParams({
                page: String(auditPage),
                size: String(auditPageSize)
            });
            if (query) params.set("query", query);

            const data = await apiRequest(`/admin/audit-logs?${params.toString()}`, {
                signal: nextRequestSignal("auditLogs")
            });
            if (!data || !Array.isArray(data.content) || data.content.length === 0) {
                tbody.innerHTML = `<tr><td colspan="7" class="table-msg-row">No audit records found matching parameters.</td></tr>`;
                return;
            }

            tbody.innerHTML = "";
            data.content.forEach(log => {
                const tr = document.createElement("tr");
                const dateStr = log.createdAt ? new Date(log.createdAt).toLocaleString() : "—";

                tr.innerHTML = `
                    <td class="text-muted-xs font-mono text-nowrap" data-label="Timestamp">${dateStr}</td>
                    <td data-label="Actor Email"><strong class="text-primary">${escapeHtml(log.actorUsername)}</strong></td>
                    <td data-label="Action"><span class="status-badge badge-netflow">${escapeHtml(log.action)}</span></td>
                    <td class="text-muted" data-label="Target Resource">${escapeHtml(log.targetResource)}</td>
                    <td class="admin-td-mono" data-label="Target ID">${escapeHtml(log.targetId || "—")}</td>
                    <td class="admin-td-mono text-xs" data-label="Client IP">${escapeHtml(log.ipAddress || "—")}</td>
                    <td class="admin-details-cell" data-label="Audit Diff / Reason">${escapeHtml(log.details || "—")}</td>
                `;

                tbody.appendChild(tr);
            });

            const totalPages = data.totalPages || 1;
            document.getElementById("auditPaginationLabel").textContent =
                `Page ${auditPage + 1} of ${totalPages} (${data.totalElements || 0} events logged)`;
            document.getElementById("auditPrevBtn").disabled = auditPage <= 0;
            document.getElementById("auditNextBtn").disabled = auditPage >= totalPages - 1;

        } catch (e) {
            if (isAbortError(e)) return;
            console.error("Audit trail load error:", e);
            tbody.innerHTML = `<tr><td colspan="7" class="table-msg-row text-accent">Failed to load audit logs.</td></tr>`;
        }
    }

    // ── Helper: Doherty Threshold Async Button State Feedback ────────────────
    async function withButtonLoading(btn, asyncFn) {
        if (!btn) return asyncFn();
        const origHtml = btn.innerHTML;
        btn.classList.add("btn-loading");
        btn.disabled = true;
        try {
            return await asyncFn();
        } finally {
            btn.classList.remove("btn-loading");
            btn.disabled = false;
            btn.innerHTML = origHtml;
        }
    }

    // ── AI Model Specifications & Deep Telemetry ─────────────────────────────
    const MODEL_SPECS = {
        "1": {
            id: 1,
            name: "Category Classifier (Dual-Gram TF-IDF)",
            category: "Transaction Natural Language Understanding",
            version: "v2.5.0-production",
            architecture: "Dual-Gram (Word 1-2 & Char 3-5) TF-IDF Vectorizer with Calibrated Softmax Classifier",
            status: "ONLINE",
            latency: "8ms - 14ms (P99: 18ms)",
            memory: "38 MB resident RAM",
            accuracy: "99.3% validation accuracy",
            f1Score: "0.988 Macro F1",
            retrainTrigger: "Automatic daily at 02:00 UTC (hf://Yoge-2004/expense-intelligence-model) upon 500 validated user corrections",
            features: "Transaction raw narration, merchant tokens, lowercase unigrams, dual character n-grams, stopword elimination",
            utilTab: "utilTabClassifier",
            description: "Production transformer-calibrated text classification engine that analyzes freeform transaction memos, payment gateway receipts, and bank narration to map transactions into 10 canonical spend taxonomies with confidence score calibration."
        },
        "2": {
            id: 2,
            name: "Merchant Entity Matcher (N-Gram Vector Index)",
            category: "Entity Resolution & Normalization",
            version: "v1.4.0-production",
            architecture: "Sub-token Character N-Gram Inverted Index with Levenshtein-Damerau Distance Fallback",
            status: "ONLINE",
            latency: "6ms - 11ms (P99: 15ms)",
            memory: "24 MB resident RAM",
            accuracy: "98.1% top-1 entity recall",
            f1Score: "0.976 F1",
            retrainTrigger: "Incremental indexing on new verified merchant patterns",
            features: "Cleaned merchant string, stripping VPA/UPI prefixes, terminal IDs (POS, ATM), city identifiers, and payment networks",
            utilTab: "utilTabMerchant",
            description: "Decouples noisy payment gateway strings (e.g. 'POS 4921 UBER *TRIP AID82 SAN FRANCISCO') into canonical global brand entities ('Uber') and links them directly to their default spend categories."
        },
        "3": {
            id: 3,
            name: "Duplicate Transaction Detector (Vector Cosine Sim)",
            category: "Fraud Prevention & Financial Integrity",
            version: "v2.1.0-production",
            architecture: "Dense Cosine Vector Similarity with Temporal Sliding Window (±72h) & Exact Amount Matching",
            status: "ONLINE",
            latency: "12ms - 16ms (P99: 22ms)",
            memory: "32 MB resident RAM",
            accuracy: "99.4% precision against accidental double-charges",
            f1Score: "0.991 F1",
            retrainTrigger: "Production rule & similarity weights refreshed monthly",
            features: "Pairwise token overlap, character n-gram cosine similarity, delta timestamp, absolute and percentage currency variance",
            utilTab: "utilTabDuplicates",
            description: "Prevents duplicate expense logging by performing semantic vector comparisons across newly submitted transactions against recent historical activity, warning the user or administrator when similarity exceeds 0.70."
        },
        "4": {
            id: 4,
            name: "Transaction Anomaly Scorer (Dynamic Z-Score Filter)",
            category: "Financial Risk & Statistical Outlier Engine",
            version: "v1.2.0-production",
            architecture: "Dynamic Z-Score Standard Deviation Filter & Isolation Forest Outlier Contamination (0.05)",
            status: "ONLINE",
            latency: "9ms - 15ms (P99: 20ms)",
            memory: "28 MB resident RAM",
            accuracy: "93.7% precision across verified extreme surges",
            f1Score: "0.924 F1",
            retrainTrigger: "Continuous statistical rolling recalculation per user category baseline",
            features: "Historical mean, rolling variance, time of month, category baseline, seasonal spend velocity, logarithmic amount ratio",
            utilTab: "utilTabAnomaly",
            description: "Continuously models user cash outflows per category. Outliers exceeding +2.5σ are tagged with cautionary SURGE indicators, while transactions exceeding +3.5σ trigger anomaly alerts for administrative audit."
        },
        "5": {
            id: 5,
            name: "Forward Spending Forecaster (Holt-Winters Model)",
            category: "Time-Series Predictive Budgeting",
            version: "v1.3.0-production",
            architecture: "Triple Exponential Smoothing (Holt-Winters) with Additive Seasonality & Trend Damping",
            status: "ONLINE",
            latency: "14ms - 22ms (P99: 30ms)",
            memory: "34 MB resident RAM",
            accuracy: "89.4% mean absolute percentage accuracy (MAPE < 10.6%)",
            f1Score: "N/A (Continuous Regression)",
            retrainTrigger: "Nightly historical cadence refresh across 30-day, 60-day, and 90-day time horizons",
            features: "Daily net burn rate, day-of-week seasonality, recurring subscription billing dates, pay-cycle velocity",
            utilTab: "utilTabForecast",
            description: "Projects future cashflow trajectories over 7, 14, and 30 day forward horizons. Identifies end-of-month budget overrun risks before they occur, allowing users to proactively adjust discretionary spending."
        }
    };

    let activeModelSpecIdx = "1";

    function showModelSpecsModal(idx) {
        const spec = MODEL_SPECS[String(idx)];
        if (!spec) return;
        activeModelSpecIdx = String(idx);

        const liveModel = window.ACTIVE_ML_FLEET ? window.ACTIVE_ML_FLEET[Number(idx) - 1] : null;
        const isOnline = liveModel ? liveModel.status === "ONLINE_ACTIVE" : spec.status === "ONLINE";
        const statusText = isOnline ? "ONLINE" : "STANDBY / OFFLINE";
        const statusBadgeClass = isOnline ? "badge-success" : "badge-secondary";
        const accuracyText = (liveModel && liveModel.accuracy) ? liveModel.accuracy : spec.accuracy;
        const versionText = (liveModel && liveModel.version) ? liveModel.version : spec.version;

        const modal = document.getElementById("modelSpecsModal");
        const titleEl = document.getElementById("modelSpecTitle");
        const catEl = document.getElementById("modelSpecCategory");
        const bodyEl = document.getElementById("modelSpecBody");

        if (titleEl) titleEl.textContent = (liveModel && liveModel.name) ? liveModel.name : spec.name;
        if (catEl) catEl.textContent = `${spec.category} • ${versionText}`;

        if (bodyEl) {
            bodyEl.innerHTML = `
                <div class="ml-spec-badges">
                    <span class="status-badge ${statusBadgeClass}">● ${escapeHtml(statusText)}</span>
                    <span class="status-badge ml-spec-badge-primary">${escapeHtml(accuracyText)}</span>
                    <span class="status-badge ml-spec-badge-info">${escapeHtml(spec.latency)}</span>
                    <span class="status-badge ml-spec-badge-neutral">${escapeHtml(spec.memory)}</span>
                </div>
                <div class="ml-spec-arch-box">
                    <div class="ml-spec-heading">Algorithm Architecture & Formulation</div>
                    <div class="ml-spec-arch-value">${escapeHtml(spec.architecture)}</div>
                </div>
                <div class="ml-spec-section">
                    <div class="ml-spec-heading">Operational Role & Description</div>
                    <div class="ml-spec-desc">${escapeHtml(spec.description)}</div>
                </div>
                <div class="ml-spec-meta-grid">
                    <div class="ml-spec-meta-card">
                        <span class="ml-spec-meta-label">Feature Pipeline</span>
                        <div class="ml-spec-meta-value">${escapeHtml(spec.features)}</div>
                    </div>
                    <div class="ml-spec-meta-card">
                        <span class="ml-spec-meta-label">Continuous Retraining</span>
                        <div class="ml-spec-meta-value">${escapeHtml(spec.retrainTrigger)}</div>
                    </div>
                </div>
            `;
        }

        if (modal) {
            modal.classList.add("active");
            modal.classList.add("open");
        }
    }

    function closeModelSpecsModal() {
        const modal = document.getElementById("modelSpecsModal");
        if (modal) {
            modal.classList.remove("active");
            modal.classList.remove("open");
        }
    }

    // ── Global Event Listeners & Step-Up Handler ─────────────────────────────
    function setupEventListeners() {
        // Operator Profile Menu Toggle
        const adminProfileTrigger = document.getElementById("adminProfileTrigger");
        const adminProfileMenu = document.getElementById("adminProfileMenu");
        const closeAdminProfileMenuBtn = document.getElementById("closeAdminProfileMenuBtn");

        function toggleAdminProfileMenu(open) {
            if (!adminProfileTrigger || !adminProfileMenu) return;
            const isOpen = open !== undefined ? open : !adminProfileMenu.classList.contains("active");
            adminProfileMenu.classList.toggle("active", isOpen);
            adminProfileTrigger.classList.toggle("active", isOpen);
            adminProfileTrigger.setAttribute("aria-expanded", String(isOpen));
        }

        adminProfileTrigger?.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleAdminProfileMenu();
        });

        closeAdminProfileMenuBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleAdminProfileMenu(false);
        });

        document.addEventListener("click", (e) => {
            if (adminProfileTrigger && adminProfileMenu && !adminProfileTrigger.contains(e.target) && !adminProfileMenu.contains(e.target)) {
                toggleAdminProfileMenu(false);
            }
        });

        // Logout
        document.getElementById("sidebarLogoutBtn")?.addEventListener("click", async () => {
            const canConfirm = typeof window.appConfirm === "function" ? window.appConfirm : (msg) => Promise.resolve(confirm(msg));
            if (await canConfirm("Sign out of the Admin Command Center?")) {
                await window.BrowserSession.logout().catch(() => {});
                window.location.replace("index.html");
            }
        });

        // Cache purge
        document.getElementById("quickPurgeCacheBtn")?.addEventListener("click", async () => {
            try {
                await apiRequest("/admin/metrics/purge-cache", { method: "POST" });
                showToast("In-memory metrics cache cleared!", "success");
                loadMissionControl();
            } catch (e) {
                showToast("Failed to purge cache: " + e.message, "error");
            }
        });

        // User Directory Search & Filters
        document.getElementById("userDirectorySearch")?.addEventListener("input", () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                userPage = 0;
                loadUsersDirectory();
            }, 300);
        });

        document.getElementById("userRoleFilterSelect")?.addEventListener("change", () => {
            userPage = 0;
            loadUsersDirectory();
        });

        document.getElementById("refreshUserTableBtn")?.addEventListener("click", () => loadUsersDirectory());

        document.getElementById("userPrevBtn")?.addEventListener("click", () => {
            if (userPage > 0) {
                userPage--;
                loadUsersDirectory();
            }
        });

        document.getElementById("userNextBtn")?.addEventListener("click", () => {
            userPage++;
            loadUsersDirectory();
        });

        // Drawer Close Handlers
        document.getElementById("closeDrawerBtn")?.addEventListener("click", closeUserDrawer);
        document.getElementById("drawerOverlay")?.addEventListener("click", closeUserDrawer);

        // Account Lock / Unlock Toggle
        document.getElementById("drawerToggleLockBtn")?.addEventListener("click", () => {
            if (!selectedDrawerUserId) return;
            const currentLocked = document.getElementById("drawerStatusBadge").textContent.includes("Locked");
            const newLockedState = !currentLocked;

            triggerStepUpVerification({
                title: newLockedState ? "Confirm Account Lockdown" : "Confirm Account Reactivation",
                desc: `Are you sure you want to ${newLockedState ? "suspend and lockout" : "reinstate access for"} this user? Requires 6-digit PIN.`,
                onConfirm: async (pin) => {
                    await apiRequest(`/admin/users/${selectedDrawerUserId}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({
                            accountLocked: newLockedState,
                            reason: newLockedState ? "Administrative security enforcement" : "Reinstatement by admin",
                            stepUpPin: pin
                        })
                    });
                    showToast(`Account successfully ${newLockedState ? "locked" : "reinstated"}`, "success");
                    openUserDrawer(selectedDrawerUserId);
                    loadUsersDirectory();
                    loadMissionControl();
                }
            });
        });

        // PIN Lockout Reset
        document.getElementById("drawerResetPinLockoutBtn")?.addEventListener("click", async () => {
            if (!selectedDrawerUserId) return;
            try {
                await apiRequest(`/admin/users/${selectedDrawerUserId}/reset-pin-lockout`, {
                    method: "POST"
                });
                showToast("User PIN lockout attempts reset to 0!", "success");
                openUserDrawer(selectedDrawerUserId);
            } catch (e) {
                showToast(e.message || "Failed to reset PIN lockout", "error");
            }
        });

        // Role Promotion
        document.getElementById("drawerApplyRoleBtn")?.addEventListener("click", () => {
            if (!selectedDrawerUserId) return;
            const selectedRole = document.getElementById("drawerRoleSelect")?.value;

            triggerStepUpVerification({
                title: `Elevate User Privilege Tier to ${selectedRole}`,
                desc: "Altering administrative authorities is an audited operation requiring Super Admin PIN verification.",
                onConfirm: async (pin) => {
                    await apiRequest(`/admin/users/${selectedDrawerUserId}/role`, {
                        method: "POST",
                        body: JSON.stringify({
                            role: selectedRole,
                            stepUpPin: pin
                        })
                    });
                    showToast(`User role elevated to ${selectedRole}`, "success");
                    openUserDrawer(selectedDrawerUserId);
                    loadUsersDirectory();
                }
            });
        });

        // Invalidate JWT Sessions
        document.getElementById("drawerRevokeSessionsBtn")?.addEventListener("click", async () => {
            if (!selectedDrawerUserId) return;
            try {
                await apiRequest(`/admin/users/${selectedDrawerUserId}/revoke-sessions`, {
                    method: "POST"
                });
                showToast("Active user sessions successfully revoked!", "success");
            } catch (e) {
                showToast("Failed to revoke sessions: " + e.message, "error");
            }
        });

        // Delete User Account from Drawer
        document.getElementById("drawerDeleteUserBtn")?.addEventListener("click", () => {
            if (!selectedDrawerUserId) return;
            const userName = document.getElementById("drawerName")?.textContent || `User #${selectedDrawerUserId}`;
            closeUserDrawer();
            confirmDeleteUser(selectedDrawerUserId, userName);
        });

        // Provision User Modal Handlers
        const createUserModal = document.getElementById("createUserModal");
        const openCreateUserModalBtn = document.getElementById("openCreateUserModalBtn");
        const closeCreateUserModalBtn = document.getElementById("closeCreateUserModalBtn");
        const cancelCreateUserBtn = document.getElementById("cancelCreateUserBtn");
        const createUserForm = document.getElementById("createUserForm");

        function openCreateUserModal() {
            createUserForm.reset();
            createUserModal.classList.add("active");
            createUserModal.classList.add("open");
            setTimeout(() => {
                if (typeof window.initAllCustomSelects === "function") window.initAllCustomSelects();
                document.getElementById("createUserName")?.focus();
            }, 50);
        }

        function closeCreateUserModal() {
            createUserModal.classList.remove("active");
            createUserModal.classList.remove("open");
            createUserForm.reset();
        }

        openCreateUserModalBtn?.addEventListener("click", openCreateUserModal);
        closeCreateUserModalBtn?.addEventListener("click", closeCreateUserModal);
        cancelCreateUserBtn?.addEventListener("click", closeCreateUserModal);

        createUserForm?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const name = document.getElementById("createUserName")?.value.trim();
            const username = document.getElementById("createUserUsername")?.value.trim();
            const email = document.getElementById("createUserEmail")?.value.trim();
            const password = document.getElementById("createUserPassword")?.value;
            const role = document.getElementById("createUserRole")?.value || "ROLE_USER";
            const initialPin = document.getElementById("createUserPin")?.value.trim() || "";
            const stepUpPin = document.getElementById("createUserAdminPin")?.value.trim();

            if (!password || password.length < 8) {
                showToast("Initial password must be at least 8 characters long", "error");
                document.getElementById("createUserPassword")?.focus();
                return;
            }
            if (initialPin && !/^\d{6}$/.test(initialPin)) {
                showToast("User Security PIN must be 6 numeric digits (or leave blank)", "error");
                document.getElementById("createUserPin")?.focus();
                return;
            }
            if (!/^\d{4,6}$/.test(stepUpPin)) {
                showToast("Admin Step-Up PIN must be 4 to 6 numeric digits", "error");
                document.getElementById("createUserAdminPin")?.focus();
                return;
            }

            const submitBtn = document.getElementById("submitCreateUserBtn");
            submitBtn.disabled = true;
            submitBtn.textContent = "Provisioning…";

            try {
                const res = await apiRequest("/admin/users", {
                    method: "POST",
                    body: JSON.stringify({
                        name,
                        username,
                        email,
                        password,
                        role,
                        initialPin,
                        stepUpPin
                    })
                });

                showToast(`User ${res.username || username} successfully provisioned!`, "success");
                closeCreateUserModal();
                loadUsersDirectory();
                loadMissionControl();
            } catch (err) {
                showToast(err.message || "Failed to provision user", "error");
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = "Provision User";
            }
        });

        // Edit User Modal Handlers
        const closeEditUserModalBtn = document.getElementById("closeEditUserModalBtn");
        const cancelEditUserBtn = document.getElementById("cancelEditUserBtn");
        const editUserForm = document.getElementById("editUserForm");

        closeEditUserModalBtn?.addEventListener("click", closeEditUserModal);
        cancelEditUserBtn?.addEventListener("click", closeEditUserModal);

        editUserForm?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const userId = document.getElementById("editUserId")?.value;
            const name = document.getElementById("editUserName")?.value.trim();
            const username = document.getElementById("editUserUsername")?.value.trim();
            const email = document.getElementById("editUserEmail")?.value.trim();
            const role = document.getElementById("editUserRole")?.value || "ROLE_USER";
            const accountLocked = document.getElementById("editUserStatus")?.value === "LOCKED";
            const newPassword = document.getElementById("editUserPassword")?.value.trim() || null;
            const newPin = document.getElementById("editUserPin")?.value.trim() || "";
            const stepUpPin = document.getElementById("editUserAdminPin")?.value.trim();

            if (!username || username.length < 3) {
                showToast("Username must be at least 3 characters", "error");
                document.getElementById("editUserUsername")?.focus();
                return;
            }
            if (newPassword && newPassword.length < 8) {
                showToast("New password must be at least 8 characters", "error");
                document.getElementById("editUserPassword")?.focus();
                return;
            }
            if (newPin && !/^\d{6}$/.test(newPin)) {
                showToast("Reset PIN must be exactly 6 digits", "error");
                document.getElementById("editUserPin")?.focus();
                return;
            }
            if (!/^\d{4,6}$/.test(stepUpPin)) {
                showToast("Admin Step-Up PIN must be 4 to 6 numeric digits", "error");
                document.getElementById("editUserAdminPin")?.focus();
                return;
            }

            const submitBtn = document.getElementById("submitEditUserBtn");
            submitBtn.disabled = true;
            submitBtn.textContent = "Saving…";

            try {
                const res = await apiRequest(`/admin/users/${userId}`, {
                    method: "PUT",
                    body: JSON.stringify({
                        name,
                        username,
                        email,
                        role,
                        accountLocked,
                        newPassword,
                        newPin,
                        stepUpPin
                    })
                });

                showToast(`User ${res.username || userId} successfully updated!`, "success");
                closeEditUserModal();
                loadUsersDirectory();
                loadMissionControl();
            } catch (err) {
                showToast(err.message || "Failed to update user", "error");
            } finally {
                submitBtn.disabled = false;
                submitBtn.textContent = "Save Changes";
            }
        });

        // 3-Tier Database Cluster Probe
        document.getElementById("btnProbeTopology")?.addEventListener("click", async () => {
            const btn = document.getElementById("btnProbeTopology");
            const svg = btn?.querySelector("svg");
            if (btn) btn.disabled = true;
            if (svg) svg.style.animation = "spin 0.8s linear infinite";

            showToast("Probing multi-cloud cluster latency & storage states…", "info");
            try {
                await loadDatabaseTopology(true);
                await loadResilienceDiagnostics();
                showToast("Database cluster state refreshed in real time!", "success");
            } catch (err) {
                console.error("Cluster probe failed:", err);
                showToast("Failed to probe cluster: " + (err.message || "Request failed"), "error");
            } finally {
                if (btn) btn.disabled = false;
                if (svg) svg.style.animation = "";
            }
        });

        // ML Sandbox Test Inference
        document.getElementById("runSandboxInferenceBtn")?.addEventListener("click", async () => {
            const btn = document.getElementById("runSandboxInferenceBtn");
            const input = document.getElementById("sandboxTextInput")?.value?.trim();
            if (!input) {
                showToast("Please enter an expense description to test", "warning");
                return;
            }

            await withButtonLoading(btn, async () => {
                try {
                    const res = await apiRequest("/admin/ml/test-prediction", {
                        method: "POST",
                        body: JSON.stringify({ description: input })
                    });

                    if (res) {
                        const stage = document.getElementById("sandboxOutputStage");
                        stage.style.display = "block";
                        document.getElementById("sandboxTopCategory").textContent = res.category || res.predictedCategory || "General";
                        document.getElementById("sandboxTopScore").textContent = `${Math.round((res.confidence || 0) * 100)}% confidence`;

                        const barsStage = document.getElementById("sandboxCandidateBars");
                        barsStage.innerHTML = "";

                        const ranked = res.topK || res.top_k || res.candidates;
                        if (Array.isArray(ranked)) {
                            ranked.slice(0, 4).forEach(cand => {
                                const pct = Math.round((cand.confidence ?? cand.score ?? 0) * 100);
                                const wrap = document.createElement("div");
                                wrap.className = "sandbox-cand-row";
                                wrap.innerHTML = `
                                    <div class="sandbox-cand-meta">
                                        <span>${escapeHtml(cand.category)}</span>
                                        <span>${pct}%</span>
                                    </div>
                                    <div class="sandbox-bar-track">
                                        <div class="sandbox-bar-fill" data-pct="${pct}"></div>
                                    </div>
                                `;
                                barsStage.appendChild(wrap);
                            });
                        }
                    }
                } catch (e) {
                    showToast(e.message || "Inference failed", "error");
                }
            });
        });

        // AI Testing Utilities Tabs Selector
        document.querySelectorAll(".ml-util-tab-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".ml-util-tab-btn").forEach(b => b.classList.remove("active"));
                btn.classList.add("active");
                const targetId = btn.dataset.target;
                document.querySelectorAll(".ml-util-panel").forEach(p => p.classList.add("d-none"));
                document.getElementById(targetId)?.classList.remove("d-none");
            });
        });

        // Production Model Fleet Interactive Spec Inspectors
        document.querySelectorAll(".ml-model-fleet-card").forEach(card => {
            card.addEventListener("click", () => {
                const idx = card.getAttribute("data-model-idx") || "1";
                showModelSpecsModal(idx);
            });
        });

        document.getElementById("closeModelSpecsBtn")?.addEventListener("click", closeModelSpecsModal);
        document.getElementById("modelSpecCloseBtn2")?.addEventListener("click", closeModelSpecsModal);
        document.getElementById("modelSpecTestInSandboxBtn")?.addEventListener("click", () => {
            closeModelSpecsModal();
            const spec = MODEL_SPECS[activeModelSpecIdx];
            if (spec && spec.utilTab) {
                const tabBtn = document.querySelector(`[data-target='${spec.utilTab}']`);
                if (tabBtn) tabBtn.click();
                document.getElementById("mlEvaluationSection")?.scrollIntoView({ behavior: "smooth" });
            }
        });

        // Utility 2: Merchant Matcher
        document.getElementById("runMerchantMatcherBtn")?.addEventListener("click", async () => {
            const btn = document.getElementById("runMerchantMatcherBtn");
            const raw = document.getElementById("merchantTestInput")?.value?.trim();
            if (!raw) {
                showToast("Please enter a raw narration or merchant string", "warning");
                return;
            }
            await withButtonLoading(btn, async () => {
                try {
                    const res = await apiRequest("/ml/merchants/match", {
                        method: "POST",
                        body: JSON.stringify({ raw_merchant: raw, query: raw })
                    });

                    const stage = document.getElementById("merchantOutputStage");
                    if (stage) stage.style.display = "block";

                    const resolved = res?.canonical_merchant || res?.merchant || (res?.matches?.[0]?.merchant) || raw;
                    const confidenceVal = res?.confidence ?? (res?.matches?.[0]?.similarity);
                    const score = (confidenceVal != null) ? Math.round(Number(confidenceVal) * 100) : null;
                    const cat = res?.category || "Spend Entity";

                    document.getElementById("merchantResolvedName").textContent = resolved;
                    document.getElementById("merchantMatchScore").textContent = (score !== null)
                        ? `${score}% Match Confidence`
                        : "Canonical Match Processed";
                    document.getElementById("merchantCleanDetails").textContent = `Canonical Entity: ${resolved} • Associated Category: ${cat}`;
                } catch (err) {
                    const stage = document.getElementById("merchantOutputStage");
                    if (stage) stage.style.display = "block";
                    document.getElementById("merchantResolvedName").textContent = "Service Offline / Unavailable";
                    document.getElementById("merchantMatchScore").textContent = "0% Confidence";
                    document.getElementById("merchantCleanDetails").textContent = `Entity Resolver failed: ${err.message}`;
                    showToast("Merchant Matcher service is currently unavailable", "error");
                }
            });
        });

        // Utility 3: Duplicate Detector
        document.getElementById("runDuplicateCheckBtn")?.addEventListener("click", async () => {
            const btn = document.getElementById("runDuplicateCheckBtn");
            const amt1Str = document.getElementById("dupAmount1")?.value?.trim();
            const desc1 = document.getElementById("dupDesc1")?.value?.trim() || "";
            const amt2Str = document.getElementById("dupAmount2")?.value?.trim();
            const desc2 = document.getElementById("dupDesc2")?.value?.trim() || "";

            if (!amt1Str || isNaN(parseFloat(amt1Str)) || !amt2Str || isNaN(parseFloat(amt2Str))) {
                showToast("Please enter valid amounts for both transactions", "warning");
                return;
            }
            if (!desc1 && !desc2) {
                showToast("Please enter transaction descriptions to compare", "warning");
                return;
            }

            const amt1 = parseFloat(amt1Str);
            const amt2 = parseFloat(amt2Str);

            await withButtonLoading(btn, async () => {
                try {
                    const res = await apiRequest("/ml/duplicates/check", {
                        method: "POST",
                        body: JSON.stringify({
                            candidate_a: { amount: amt1, description: desc1 },
                            candidate_b: { amount: amt2, description: desc2 }
                        })
                    });

                    const stage = document.getElementById("duplicateOutputStage");
                    if (stage) stage.style.display = "block";

                    const isDup = Boolean(res?.is_duplicate);
                    const simVal = res?.similarity != null ? Number(res.similarity) : 0;
                    const score = Math.round(simVal * 100);

                    const badge = document.getElementById("duplicateResultBadge");
                    badge.textContent = isDup ? "● Likely Duplicate Transaction" : "● Distinct Transaction";
                    badge.className = isDup ? "admin-adm-34 text-warning" : "admin-adm-34 text-success";

                    document.getElementById("duplicateScore").textContent = `${score}% Vector Similarity`;
                    document.getElementById("duplicateExplanation").textContent = isDup
                        ? `Vector cosine similarity of ${score}% exceeds the duplicate threshold (70%).`
                        : `Vector cosine similarity of ${score}% indicates distinct transaction signatures.`;
                } catch (err) {
                    const stage = document.getElementById("duplicateOutputStage");
                    if (stage) stage.style.display = "block";
                    const badge = document.getElementById("duplicateResultBadge");
                    badge.textContent = "● Check Failed";
                    badge.className = "admin-adm-34 text-danger";
                    document.getElementById("duplicateScore").textContent = "N/A";
                    document.getElementById("duplicateExplanation").textContent = `Duplicate check unavailable: ${err.message}`;
                    showToast("Duplicate Detection engine is unreachable", "error");
                }
            });
        });

        // Utility 4: Anomaly Scorer
        document.getElementById("runAnomalyScoreBtn")?.addEventListener("click", async () => {
            const btn = document.getElementById("runAnomalyScoreBtn");
            const cat = document.getElementById("anomalyCategory")?.value?.trim();
            const amtStr = document.getElementById("anomalyAmount")?.value?.trim();

            if (!cat) {
                showToast("Please enter an expense category", "warning");
                return;
            }
            if (!amtStr || isNaN(parseFloat(amtStr))) {
                showToast("Please enter a valid expense amount", "warning");
                return;
            }
            const amt = parseFloat(amtStr);

            await withButtonLoading(btn, async () => {
                try {
                    const res = await apiRequest("/ml/anomalies/score", {
                        method: "POST",
                        body: JSON.stringify({ amount: amt, category: cat })
                    });

                    const stage = document.getElementById("anomalyOutputStage");
                    if (stage) stage.style.display = "block";

                    const isAnom = Boolean(res?.is_anomaly);
                    const zScore = res?.z_score != null ? Number(res.z_score).toFixed(1) : "0.0";
                    const score = res?.anomaly_score != null ? Number(res.anomaly_score).toFixed(2) : "0.00";

                    const badge = document.getElementById("anomalyTierBadge");
                    badge.textContent = isAnom ? "● Outlier Anomaly Detected" : "● Normal Transaction Range";
                    badge.className = isAnom ? "admin-adm-34 text-danger" : "admin-adm-34 text-success";

                    document.getElementById("anomalyScoreVal").textContent = `Z-Score: ${zScore}σ (${score})`;
                    document.getElementById("anomalyDetails").textContent = isAnom
                        ? `Amount ${formatCurrency(amt)} exceeds category '${cat}' historical statistical threshold.`
                        : `Amount ${formatCurrency(amt)} is within normal expected spending distribution for '${cat}'.`;
                } catch (err) {
                    const stage = document.getElementById("anomalyOutputStage");
                    if (stage) stage.style.display = "block";
                    const badge = document.getElementById("anomalyTierBadge");
                    badge.textContent = "● Outlier Engine Offline";
                    badge.className = "admin-adm-34 text-danger";
                    document.getElementById("anomalyScoreVal").textContent = "N/A";
                    document.getElementById("anomalyDetails").textContent = `Statistical scoring unavailable: ${err.message}`;
                    showToast("Anomaly Scorer is currently unreachable", "error");
                }
            });
        });

        // Utility 5: Spending Forecaster
        document.getElementById("runForecastBtn")?.addEventListener("click", async () => {
            const btn = document.getElementById("runForecastBtn");
            const days = parseInt(document.getElementById("forecastHorizon")?.value || "30", 10);
            const baseStr = document.getElementById("forecastBase")?.value?.trim();

            if (!baseStr || isNaN(parseFloat(baseStr))) {
                showToast("Please enter a historical monthly run-rate amount", "warning");
                return;
            }
            const base = parseFloat(baseStr);

            await withButtonLoading(btn, async () => {
                try {
                    const res = await apiRequest("/ml/forecast/spending", {
                        method: "POST",
                        body: JSON.stringify({ horizon_days: days, historical_base: base })
                    });

                    const stage = document.getElementById("forecastOutputStage");
                    if (stage) stage.style.display = "block";

                    const projected = Number(res?.projected_total || (base * (days / 30)));
                    const trend = res?.trend || "Neutral Trajectory";

                    document.getElementById("forecastProjectedTotal").textContent = `${formatCurrency(projected)} Projected (${days}d)`;
                    document.getElementById("forecastTrendDir").textContent = `Trend: ${trend}`;
                    document.getElementById("forecastConfidence").textContent = `Holt-Winters time-series forecast generated across ${days} forward days.`;
                } catch (err) {
                    const stage = document.getElementById("forecastOutputStage");
                    if (stage) stage.style.display = "block";
                    document.getElementById("forecastProjectedTotal").textContent = "Forecast Unavailable";
                    document.getElementById("forecastTrendDir").textContent = "N/A";
                    document.getElementById("forecastConfidence").textContent = `Predictive engine is offline: ${err.message}`;
                    showToast("Spending Forecaster is currently unreachable", "error");
                }
            });
        });

        // Automated ML Retraining Engine Controls
        document.getElementById("refreshRetrainLogsBtn")?.addEventListener("click", async () => {
            const btn = document.getElementById("refreshRetrainLogsBtn");
            if (btn) btn.disabled = true;
            try {
                await loadMlRetrainingLogs();
                showToast("Retraining execution history and logs refreshed", "success");
            } finally {
                if (btn) btn.disabled = false;
            }
        });

        document.getElementById("copyRetrainLogsBtn")?.addEventListener("click", () => {
            const logsText = document.getElementById("retrainTerminalLogs")?.textContent || "";
            if (!logsText || logsText.includes("Listening for retraining")) {
                showToast("No active retraining logs to copy", "info");
                return;
            }
            navigator.clipboard.writeText(logsText).then(() => {
                showToast("Retraining logs copied to clipboard", "success");
            }).catch(() => {
                showToast("Failed to copy logs to clipboard", "error");
            });
        });

        document.getElementById("triggerManualRetrainBtn")?.addEventListener("click", () => {
            triggerStepUpVerification({
                title: "Trigger ML Retraining Evaluation",
                desc: "This procedure inspects all pending user corrections against the 500-sample quality gate, trains candidate models on Hugging Face if threshold is met, and auto-promotes to production if validation metrics pass. Requires 6-digit Security PIN.",
                onConfirm: async (pin) => {
                    const res = await apiRequest("/admin/ml/retrain/trigger", {
                        method: "POST",
                        body: JSON.stringify({ stepUpPin: pin })
                    });
                    showToast(res.message || "Retraining evaluation executed", res.success ? "success" : "info");
                    await loadMlRetrainingLogs();
                    await loadMlStats();
                }
            });
        });

        // Broadcast Announcement Dispatch
        document.getElementById("sendBroadcastBtn")?.addEventListener("click", () => {
            const title = document.getElementById("broadcastTitle")?.value?.trim();
            const body = document.getElementById("broadcastBody")?.value?.trim();
            const audience = document.getElementById("broadcastAudience")?.value;
            const pin = document.getElementById("broadcastPin")?.value?.trim();

            if (!title || !body) {
                showToast("Headline and message body are required", "error");
                return;
            }
            if (!/^\d{4,6}$/.test(pin)) {
                showToast("Please enter a valid 4 to 6 digit Security PIN", "error");
                document.getElementById("broadcastPin")?.focus();
                return;
            }

            const sendBtn = document.getElementById("sendBroadcastBtn");
            sendBtn.disabled = true;
            sendBtn.textContent = "Broadcasting…";

            apiRequest("/admin/notifications/broadcast", {
                method: "POST",
                body: JSON.stringify({
                    title,
                    message: body,
                    targetAudience: audience,
                    route: "/dashboard",
                    stepUpPin: pin
                })
            }).then(res => {
                showToast(`Broadcast dispatched! Reached ${res.successCount} users.`, "success");
                document.getElementById("broadcastTitle").value = "";
                document.getElementById("broadcastBody").value = "";
                document.getElementById("broadcastPin").value = "";
                document.getElementById("previewTitle").textContent = "System Notice Headline";
                document.getElementById("previewBody").textContent = "Announcement message text will update in real time as you compose.";
            }).catch(e => {
                showToast(e.message || "Broadcast dispatch failed", "error");
            }).finally(() => {
                sendBtn.disabled = false;
                sendBtn.textContent = "Dispatch Broadcast Announcement";
            });
        });

        // Failover Snapshot Trigger
        document.getElementById("triggerFailoverSnapshotBtn")?.addEventListener("click", () => {
            triggerStepUpVerification({
                title: "Confirm Hugging Face Disaster Recovery Push",
                desc: "This procedure encrypts the transactional database and pushes a disaster-recovery snapshot to Hugging Face. Requires Super Admin PIN.",
                onConfirm: async (pin) => {
                    const res = await apiRequest("/admin/resilience/hf-backup", {
                        method: "POST",
                        body: JSON.stringify({ stepUpPin: pin })
                    });
                    showToast(res.message || "Snapshot procedure completed", res.success ? "success" : "error");
                    loadResilienceDiagnostics();
                    loadDatabaseTopology();
                }
            });
        });

        // Platform Database Tab Controls
        document.getElementById("dbStreamTypeSelect")?.addEventListener("change", (e) => {
            dbStreamType = e.target.value;
            dbPage = 0;
            loadPlatformDatabase();
        });

        document.getElementById("dbUserFilterSelect")?.addEventListener("change", (e) => {
            dbSelectedUserId = e.target.value;
            dbPage = 0;
            loadPlatformDatabase();
        });

        document.getElementById("refreshDatabaseBtn")?.addEventListener("click", () => {
            loadPlatformDatabase();
            showToast("Platform database view refreshed", "info");
        });

        document.getElementById("dbPrevBtn")?.addEventListener("click", () => {
            if (dbPage > 0) {
                dbPage--;
                loadPlatformDatabase();
            }
        });

        document.getElementById("dbNextBtn")?.addEventListener("click", () => {
            dbPage++;
            loadPlatformDatabase();
        });

        // Bulk exports copy every user's data, so the server requires a Super Admin, the
        // operator's PIN, and writes an audit entry. They are POSTs and are saved from a Blob.
        document.getElementById("exportLedgerJsonBtn")?.addEventListener("click", () => {
            triggerStepUpVerification({
                title: "Export Full Platform Ledger",
                desc: "Downloads every user's expenses, incomes and categories as one JSON file. The export is recorded in the compliance audit trail. Requires 6-digit Security PIN.",
                onConfirm: async (pin) => {
                    showToast("Generating multi-tenant ledger export…", "info");
                    await downloadProtectedExport("/admin/database/export/json", pin, `platform-ledger-export-${Date.now()}.json`);
                    showToast("Full platform ledger JSON exported!", "success");
                }
            });
        });

        document.getElementById("downloadSnapshotSqliteBtn")?.addEventListener("click", () => {
            triggerStepUpVerification({
                title: "Download Database Snapshot",
                desc: "Downloads a portable SQLite copy of the entire platform database. The download is recorded in the compliance audit trail. Requires 6-digit Security PIN.",
                onConfirm: async (pin) => {
                    showToast("Preparing database snapshot…", "info");
                    await downloadProtectedExport("/admin/database/snapshot/download", pin, "expense_tracker_snapshot.sqlite");
                    showToast("Database snapshot downloaded", "success");
                }
            });
        });

        // Drawer Ledger Tab Switchers
        document.getElementById("drawerTabExpensesBtn")?.addEventListener("click", () => {
            if (selectedDrawerUserId) loadUserDrawerLedger(selectedDrawerUserId, "expenses");
        });
        document.getElementById("drawerTabIncomesBtn")?.addEventListener("click", () => {
            if (selectedDrawerUserId) loadUserDrawerLedger(selectedDrawerUserId, "incomes");
        });

        // Audit Log Search & Pagination
        document.getElementById("auditLogSearch")?.addEventListener("input", () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                auditPage = 0;
                loadAuditLogs();
            }, 300);
        });

        document.getElementById("refreshAuditTableBtn")?.addEventListener("click", () => loadAuditLogs());

        document.getElementById("auditPrevBtn")?.addEventListener("click", () => {
            if (auditPage > 0) {
                auditPage--;
                loadAuditLogs();
            }
        });

        document.getElementById("auditNextBtn")?.addEventListener("click", () => {
            auditPage++;
            loadAuditLogs();
        });

        // Audit CSV Export
        document.getElementById("exportAuditCsvBtn")?.addEventListener("click", () => {
            const apiBase = window.API_BASE_URL || (typeof window !== "undefined" && window.location.protocol !== "file:" ? `${window.location.origin}/api` : "http://localhost:8080/api");
            const url = `${apiBase}/admin/audit-logs/export`;

            window.BrowserSession.request(url)
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.blob();
            })
            .then(blob => {
                const downloadUrl = window.URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = downloadUrl;
                a.download = `compliance-audit-${Date.now()}.csv`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.URL.revokeObjectURL(downloadUrl);
                showToast("Audit trail CSV downloaded", "success");
            })
            .catch(e => showToast("Export failed: " + e.message, "error"));
        });

        // Application Logs Controls
        document.getElementById("refreshLogsBtn")?.addEventListener("click", () => {
            loadApplicationLogs();
            showToast("Application logs refreshed", "info");
        });

        document.getElementById("logLevelSelect")?.addEventListener("change", () => loadApplicationLogs());
        document.getElementById("logLinesSelect")?.addEventListener("change", () => loadApplicationLogs());

        document.getElementById("logFilterSearch")?.addEventListener("input", () => {
            clearTimeout(logSearchDebounceTimer);
            logSearchDebounceTimer = setTimeout(() => {
                loadApplicationLogs();
            }, 300);
        });

        document.getElementById("clearLogsViewBtn")?.addEventListener("click", () => {
            const viewport = document.getElementById("logsTerminalViewport");
            if (viewport) {
                viewport.innerHTML = '<div class="admin-viewport-msg">Console view cleared. Click Refresh to reload stream.</div>';
            }
            const countEl = document.getElementById("logEntriesCount");
            if (countEl) countEl.textContent = "0 events";
            showToast("Log viewport cleared", "info");
        });

        document.getElementById("copyLogsBtn")?.addEventListener("click", async () => {
            if (!cachedLogs || cachedLogs.length === 0) {
                showToast("No log events to copy", "warning");
                return;
            }
            const text = cachedLogs.map(l => `${l.timestamp} [${l.level}] [${l.thread || l.threadName || "-"}] ${l.logger || l.loggerName || "-"}: ${l.message}`).join("\n");
            try {
                await navigator.clipboard.writeText(text);
                showToast(`Copied ${cachedLogs.length} log lines to clipboard`, "success");
            } catch (err) {
                showToast("Clipboard copy failed: " + err.message, "error");
            }
        });

        // Server Reconnection Listener (automatic sync after waking up server)
        document.addEventListener("serverreconnected", async () => {
            try {
                const isAdminOrSuper = permissions?.role === "ROLE_ADMIN" || permissions?.role === "ROLE_SUPER_ADMIN";
                const canViewLogs = hasCapability("canViewSystemLogs", isAdminOrSuper);
                const tasks = [loadMissionControl()];
                if (isAdminOrSuper) {
                    tasks.push(loadTelemetryHud(), loadDatabaseTopology());
                }
                await Promise.all(tasks);
                const activeTab = document.querySelector(".admin-nav-item.active")?.getAttribute("data-tab");
                if (activeTab === "logsTab" && canViewLogs) {
                    loadApplicationLogs();
                }
            } catch (e) {
                console.warn("Reconnection reload warning:", e);
            }
        });

        // Step-Up Modal Handlers
        const stepUpModal = document.getElementById("stepUpModal");
        const cancel1 = document.getElementById("stepUpCancelBtn");
        const cancel2 = document.getElementById("stepUpCancelBtn2");
        const confirmBtn = document.getElementById("stepUpConfirmBtn");
        const pinInput = document.getElementById("stepUpModalPinInput");

        function closeStepUp() {
            stepUpModal.classList.remove("open");
            stepUpModal.classList.remove("active");
            pinInput.value = "";
            pendingStepUpAction = null;
        }

        cancel1?.addEventListener("click", closeStepUp);
        cancel2?.addEventListener("click", closeStepUp);

        confirmBtn?.addEventListener("click", async () => {
            const pin = pinInput.value.trim();
            if (!/^\d{4,6}$/.test(pin)) {
                showToast("Please enter a valid 4 to 6 digit numeric PIN", "error");
                pinInput.focus();
                return;
            }

            if (pendingStepUpAction?.onConfirm) {
                confirmBtn.disabled = true;
                confirmBtn.textContent = "Verifying…";
                try {
                    await pendingStepUpAction.onConfirm(pin);
                    closeStepUp();
                } catch (e) {
                    showToast(e.message || "Verification failed", "error");
                } finally {
                    confirmBtn.disabled = false;
                    confirmBtn.textContent = "Verify & Execute";
                }
            }
        });

        // ── Jakob's Law: Escape Key Global Modal & Drawer Dismissal ─────────
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                closeUserDrawer();
                closeEditUserModal();
                closeCreateUserModal();
                closeStepUp();
                closeModelSpecsModal();
            }
        });

        // ── Jakob's Law: Backdrop Click Dismissal ───────────────────────────
        document.querySelectorAll(".modal-overlay").forEach(overlay => {
            overlay.addEventListener("click", (e) => {
                if (e.target === overlay) {
                    overlay.classList.remove("active");
                    overlay.classList.remove("open");
                    if (overlay.id === "stepUpModal") closeStepUp();
                    if (overlay.id === "editUserModal") closeEditUserModal();
                    if (overlay.id === "createUserModal") closeCreateUserModal();
                    if (overlay.id === "modelSpecsModal") closeModelSpecsModal();
                }
            });
        });
    }

    /**
     * POSTs the operator's PIN to a protected export endpoint and saves the response as a file.
     * Throws an Error carrying the server's message when the request is refused, so the PIN
     * dialog can show it instead of saving an error body as if it were the export.
     */
    async function downloadProtectedExport(path, pin, filename) {
        const apiBase = window.API_BASE_URL || (typeof window !== "undefined" && window.location.protocol !== "file:" ? `${window.location.origin}/api` : "http://localhost:8080/api");
        const res = await window.BrowserSession.request(`${apiBase}${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stepUpPin: pin })
        });
        if (!res.ok) {
            let message = `Export failed (HTTP ${res.status})`;
            try {
                const err = await res.json();
                message = err.message || err.error || message;
            } catch (_ignored) { /* the error body was not JSON */ }
            throw new Error(message);
        }
        const blob = await res.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = downloadUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(downloadUrl);
    }

    function triggerStepUpVerification(opts) {
        pendingStepUpAction = opts;
        document.getElementById("stepUpModalTitle").textContent = opts.title || "Step-Up Security Verification";
        document.getElementById("stepUpModalDesc").textContent = opts.desc || "";
        const pinInput = document.getElementById("stepUpModalPinInput");
        pinInput.value = "";

        const modal = document.getElementById("stepUpModal");
        modal.classList.add("open");
        modal.classList.add("active");
                modal.querySelectorAll(".sandbox-bar-fill[data-pct]").forEach(el => { el.style.width = el.dataset.pct + "%"; });
        pinInput.focus();
    }

    // ── Utilities ────────────────────────────────────────────────────────────
    function formatCurrency(amount) {
        if (typeof window.formatGlobalCurrency === "function") {
            return window.formatGlobalCurrency(amount);
        }
        const code = typeof window.getSelectedCurrency === "function" ? window.getSelectedCurrency() : "INR";
        try {
            return new Intl.NumberFormat(undefined, {
                style: "currency",
                currency: code,
                maximumFractionDigits: 2
            }).format(Number(amount || 0));
        } catch {
            return Number(amount || 0).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        }
    }

    function escapeHtml(str) {
        if (!str) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

})();
