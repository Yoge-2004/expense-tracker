/* Dashboard Workspace Focus Controller */
(function () {
    "use strict";

    const STORAGE_KEY = "et_dash_workspace";
    const VALID_MODES = new Set(["all", "overview", "analytics", "planning"]);
    const MODE_HINTS = {
        all: "Showing KPIs, insights, charts, budgets, goals & ledger",
        overview: "Daily view: KPIs, monthly money flow & ledger",
        analytics: "BI cockpit: executive slicers, insights & 5 charts",
        planning: "Planning view: category budgets, goals & friend IOUs"
    };

    function getSections() {
        return Array.from(document.querySelectorAll("[data-workspace-group]"));
    }

    function applyWorkspaceFocus(mode, options) {
        const opts = options || {};
        const nextMode = VALID_MODES.has(mode) ? mode : "all";
        const body = document.body;
        if (!body) return;

        const prevMode = body.dataset.workspace || "all";
        body.dataset.workspace = nextMode;

        const bar = document.getElementById("workspaceFocusBar");
        if (bar) {
            const buttons = bar.querySelectorAll("[data-workspace]");
            buttons.forEach((btn) => {
                const isActive = btn.getAttribute("data-workspace") === nextMode;
                btn.classList.toggle("active", isActive);
                btn.setAttribute("aria-selected", isActive ? "true" : "false");
                btn.setAttribute("tabindex", isActive ? "0" : "-1");
            });
            const hint = document.getElementById("workspaceFocusHint");
            if (hint) {
                hint.textContent = MODE_HINTS[nextMode] || MODE_HINTS.all;
            }
        }

        getSections().forEach((section) => {
            const group = section.getAttribute("data-workspace-group");
            const visible = nextMode === "all" || group === nextMode;
            section.hidden = !visible;
            section.classList.toggle("is-workspace-hidden", !visible);
        });

        if (opts.persist !== false) {
            try {
                if (nextMode === "all") {
                    sessionStorage.removeItem(STORAGE_KEY);
                } else {
                    sessionStorage.setItem(STORAGE_KEY, nextMode);
                }
            } catch {
                // Ignore storage quota or private browsing errors
            }
        }

        if (opts.animate && prevMode !== nextMode) {
            body.classList.add("workspace-animating");
            window.setTimeout(() => {
                body.classList.remove("workspace-animating");
            }, 260);
        }

        if (nextMode === "all" || nextMode === "analytics") {
            window.requestAnimationFrame(() => {
                window.dispatchEvent(new Event("resize"));
            });
        }
    }

    function initWorkspaceFocus() {
        const bar = document.getElementById("workspaceFocusBar");
        if (!bar) return;

        let initialMode = "all";
        try {
            const saved = sessionStorage.getItem(STORAGE_KEY);
            if (saved && VALID_MODES.has(saved)) {
                initialMode = saved;
            }
        } catch {
            initialMode = "all";
        }

        applyWorkspaceFocus(initialMode, { persist: false, animate: false });

        bar.addEventListener("click", (event) => {
            const button = event.target.closest("[data-workspace]");
            if (!button) return;
            const mode = button.getAttribute("data-workspace");
            applyWorkspaceFocus(mode, { persist: true, animate: true });
        });

        bar.addEventListener("keydown", (event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            const buttons = Array.from(bar.querySelectorAll("[data-workspace]"));
            const currentIndex = buttons.indexOf(document.activeElement);
            if (currentIndex === -1 || buttons.length === 0) return;

            event.preventDefault();
            const delta = event.key === "ArrowRight" ? 1 : -1;
            const nextIndex = (currentIndex + delta + buttons.length) % buttons.length;
            const nextBtn = buttons[nextIndex];
            nextBtn.focus();
            applyWorkspaceFocus(nextBtn.getAttribute("data-workspace"), { persist: true, animate: true });
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initWorkspaceFocus, { once: true });
    } else {
        initWorkspaceFocus();
    }

    window.DashboardWorkspace = {
        setFocus: (mode) => applyWorkspaceFocus(mode, { persist: true, animate: true }),
        getFocus: () => document.body?.dataset?.workspace || "all"
    };
})();
