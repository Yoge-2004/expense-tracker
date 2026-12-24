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

export function createAdminTabRegistry(tabsContainerId = "adminTabs") {
  const loaders = new Map();

  function register(tabName, loaderFn) {
    if (tabName && typeof loaderFn === "function") loaders.set(tabName, loaderFn);
    return registry;
  }

  function bind() {
    document.getElementById(tabsContainerId)?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adm-tab]");
      if (!btn) return;
      const tab = btn.dataset.admTab;
      document.querySelectorAll(`#${tabsContainerId} [data-adm-tab]`).forEach(b => b.classList.toggle("active", b === btn));
      document.querySelectorAll("[data-adm-panel]").forEach(p => {
        const show = p.dataset.admPanel === tab;
        p.hidden = !show;
        if (show) { p.classList.remove("tab-panel-enter"); void p.offsetWidth; p.classList.add("tab-panel-enter"); }
      });
      const loader = loaders.get(tab);
      if (loader) loader();
    });
  }

  const registry = { register, bind };
  return registry;
}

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
