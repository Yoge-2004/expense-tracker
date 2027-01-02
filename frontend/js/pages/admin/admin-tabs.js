/**
 * @module pages/admin/admin-tabs
 * @description Open/Closed tab loader registry and RBAC capability matrix applier for the Admin Console.
 */

const RBAC_CONTROL_RULES = [
  ["#openCreateUserBtn", "canProvisionUsers"],
  ["#purgeCacheBtn", "canClearCache"],
  ["#exportAuditBtn", "canExportAudit"],
  ["#triggerRetrainBtn", "canTriggerMlRetrain"],
  ["#exportLedgerJsonBtn", "canExportDatabase"],
  ["#hfBackupBtn", "canTriggerFailover"],
  ["#triggerSnapshotBtn", "canTriggerFailover"],
  ["#dbSnapshotBtn", "canExportDatabase"],
  ['[data-adm-tab="ledger"]', "canViewPlatformData"],
  ['[data-adm-tab="audit"]', "canViewAuditLogs"],
  ['[data-adm-tab="telemetry"]', "canViewSystemLogs"],
  ['[data-adm-tab="broadcast"]', "canBroadcastNotifications"],
];

/**
 * Creates a keyboard-accessible tab controller for the Admin Console navigation bar.
 *
 * @param {string} [tabsContainerId="adminTabs"] - DOM ID of the tablist container element.
 * @returns {{register: Function, bind: Function, getActiveTab: Function}} Tab registry API.
 */
export function createAdminTabRegistry(tabsContainerId = "adminTabs") {
  const loaders = new Map();
  let activeTab = "users";

  function register(tabName, loaderFn) {
    if (tabName && typeof loaderFn === "function") loaders.set(tabName, loaderFn);
    return registry;
  }

  function getActiveTab() {
    return activeTab;
  }

  function activateTab(btn) {
    const tab = btn.dataset.admTab;
    if (tab) activeTab = tab;
    document.querySelectorAll(`#${tabsContainerId} [data-adm-tab]`).forEach(b => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
      b.setAttribute("tabindex", active ? "0" : "-1");
    });
    document.querySelectorAll("[data-adm-panel]").forEach(p => {
      const show = p.dataset.admPanel === tab;
      p.hidden = !show;
      if (show) {
        p.classList.remove("tab-panel-enter");
        requestAnimationFrame(() => p.classList.add("tab-panel-enter"));
      }
    });
    const loader = loaders.get(tab);
    if (loader) loader();
  }

  function bind() {
    const host = document.getElementById(tabsContainerId);
    if (!host) return;
    host.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adm-tab]");
      if (btn) activateTab(btn);
    });
    host.addEventListener("keydown", (e) => {
      const tabs = Array.from(host.querySelectorAll('[role="tab"]:not([hidden]):not([disabled])'));
      const current = e.target?.closest?.('[role="tab"]') || document.activeElement;
      const idx = tabs.indexOf(current);
      if (idx < 0 || !tabs.length) return;
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        tabs[nextIdx].focus();
        activateTab(tabs[nextIdx]);
      }
    });
  }

  const registry = { register, bind, getActiveTab };
  return registry;
}

/**
 * Applies role-based access controls to Admin Console DOM sections based on server-granted permissions.
 *
 * @param {object|null|undefined} perm - Permissions DTO returned by `/api/admin/permissions`.
 * @param {string} [fallbackRole="ADMIN"] - Fallback role used when explicit permission flags are omitted.
 * @returns {void}
 */
export function applyRbacMatrix(perm, fallbackRole = "ADMIN") {
  const rb = document.getElementById("admRoleBadge");
  const pb = document.getElementById("admPermBadge");
  if (rb && perm?.role) rb.textContent = String(perm.role).replace(/^ROLE_/i, "");
  const capKeys = Object.entries(perm || {}).filter(([k, v]) => k.startsWith("can") && v === true);
  const perms = Array.isArray(perm?.permissions) ? perm.permissions : capKeys;
  if (pb) pb.textContent = perms.length ? `${perms.length} active clearances` : (perm ? "Verified Admin" : fallbackRole);

  if (!perm) return;
  for (const [selector, flag] of RBAC_CONTROL_RULES) {
    if (perm[flag] === false) {
      const node = document.querySelector(selector);
      if (node) {
        node.hidden = true;
        if ("disabled" in node) node.disabled = true;
      }
    }
  }
}
