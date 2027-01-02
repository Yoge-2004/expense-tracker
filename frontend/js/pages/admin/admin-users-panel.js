/**
 * @module pages/admin/admin-users-panel
 * @description Renders the admin user directory table, handles role/search filtering,
 * and dispatches row-level governance actions (status, role, PIN reset, sessions, delete).
 */
import { esc } from "../../core/formatters.js";

function renderUserRow(u) {
  const active = u.enabled !== false && u.accountLocked !== true;
  const isAdmin = String(u.role || "USER").toUpperCase().includes("ADMIN");
  const label = u.name || u.username || `user ${u.id}`;
  const uname = String(u.username || "").trim();
  const metaLine = [uname ? `@${uname}` : null, u.currency || "INR", `${u.expenseCount ?? 0} exp`].filter(Boolean).join(" · ");
  return `
      <tr data-user-row="true">
        <td class="mono">${esc(u.id)}</td>
        <td><strong>${esc(u.name || uname || "User")}</strong><div style="font-size:0.72rem;color:var(--muted);">${esc(metaLine)}</div></td>
        <td>${esc(u.email || "")}</td>
        <td><span class="badge">${esc(u.role || "USER")}</span></td>
        <td>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:nowrap;">
            <span class="badge ${active ? "badge-inflow" : "badge-outflow"}">${u.accountLocked ? "Locked" : (active ? "Active" : "Disabled")}</span>
            <button type="button" class="btn btn-xs" data-inspect-uid="${esc(u.id)}" title="Inspect account forensics" aria-label="Inspect ${esc(label)}">Inspect</button>
            <div class="adm-act-wrap" style="position:relative;">
              <button type="button" class="btn btn-xs" data-adm-menu-btn="${esc(u.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Actions for ${esc(label)}">Actions &#9662;</button>
              <div class="adm-act-menu" hidden style="display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:80;min-width:186px;padding:6px;border-radius:12px;border:1px solid rgba(212,174,109,0.38);box-shadow:0 18px 40px -10px rgba(0,0,0,0.78);gap:4px;">
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-toggle-user="${esc(u.id)}" data-next="${!active}">${active ? "Disable Account" : "Enable Account"}</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-role-user="${esc(u.id)}" data-next-role="${isAdmin ? "ROLE_USER" : "ROLE_ADMIN"}">${isAdmin ? "Demote to User" : "Promote to Admin"}</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-reset-pin="${esc(u.id)}">Reset PIN Lockout</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-revoke-sess="${esc(u.id)}">Revoke Sessions</button>
                <div style="height:1px;background:var(--border);margin:2px 4px;"></div>
                <button type="button" class="btn btn-xs btn-danger" style="justify-content:flex-start;display:inline-flex;align-items:center;gap:6px;" data-del-user="${esc(u.id)}" title="Permanently delete user"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg><span>Delete User</span></button>
              </div>
            </div>
          </div>
        </td>
      </tr>`;
}

export function createAdminUsersPanel({ admin, toast, askStepUpPin, onReload }) {
  let activeRole = "ALL";

  function applyUserFilter() {
    const tbody = document.getElementById("adminUsersBody");
    if (!tbody) return;
    const q = (document.getElementById("adminUserSearch")?.value || "").trim().toLowerCase();
    const rows = typeof tbody.querySelectorAll === "function"
      ? Array.from(tbody.querySelectorAll("tr[data-user-row]"))
      : Array.from(document.querySelectorAll("#adminUsersBody tr"));
    let visible = 0;
    rows.forEach((tr) => {
      const txt = tr.textContent.toLowerCase();
      const roleTxt = (tr.children[3]?.textContent || "").trim().toUpperCase();
      const statusTxt = (tr.children[4]?.querySelector(".badge")?.textContent || "").trim().toUpperCase();
      const isAdm = roleTxt.includes("ADMIN");
      const isDis = statusTxt === "DISABLED" || statusTxt === "LOCKED";
      const matchQ = !q || txt.includes(q);
      const matchR = activeRole === "ALL"
        || (activeRole === "ADMIN" && isAdm)
        || (activeRole === "USER" && !isAdm)
        || (activeRole === "DISABLED" && isDis);
      const show = matchQ && matchR;
      tr.style.display = show ? "" : "none";
      if (show) visible += 1;
    });
    tbody.querySelector?.("tr[data-empty-filter]")?.remove();
    if (rows.length > 0 && visible === 0 && typeof tbody.insertAdjacentHTML === "function") {
      const msg = activeRole === "DISABLED" && !q
        ? "No disabled or locked users found."
        : "No users match the current search and role filter.";
      tbody.insertAdjacentHTML("beforeend", `<tr data-empty-filter="true"><td colspan="5" class="plan-sub" style="text-align:center;padding:18px 12px;">${esc(msg)}</td></tr>`);
    }
  }

  function renderRestricted() {
    const pb = document.getElementById("admPermBadge");
    if (pb) pb.textContent = "Restricted (USER)";
    const meta = document.getElementById("admTrendsMeta");
    if (meta) meta.textContent = "Admin role required";
    const tbody = document.getElementById("adminUsersBody");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="5" class="plan-sub">Access restricted — sign in with an ADMIN or SUPER_ADMIN account to view governance data. <a href="dashboard.html" class="badge badge-sec" style="margin-left:8px;">Return to Cockpit &rarr;</a></td></tr>`;
    }
  }

  function renderUsers(users) {
    const tbody = document.getElementById("adminUsersBody");
    if (!tbody) return;
    tbody.innerHTML = users.length
      ? users.map(renderUserRow).join("")
      : `<tr><td colspan="5" class="plan-sub">No users returned (verify your account has ADMIN role).</td></tr>`;
    applyUserFilter();
  }

  function bindEvents() {
    document.getElementById("adminUserSearch")?.addEventListener("input", applyUserFilter);
    document.getElementById("adminRoleFilters")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rfilter]");
      if (!b) return;
      activeRole = b.dataset.rfilter;
      document.querySelectorAll("#adminRoleFilters .slicer-pill").forEach((x) => x.classList.toggle("active", x === b));
      applyUserFilter();
      return true;
    });

    document.getElementById("adminUsersBody")?.addEventListener("click", async (e) => {
      const tog = e.target.closest("[data-toggle-user]");
      if (tog) {
        try {
          await admin.setUserStatus(tog.dataset.toggleUser, tog.dataset.next === "true");
          toast.show("Status updated");
          await onReload();
        } catch (err) { toast.error(err.message); }
        return;
      }
      const role = e.target.closest("[data-role-user]");
      if (role) {
        try {
          const pin = await askStepUpPin("update this user's role");
          if (pin === null) return;
          await admin.setRole(role.dataset.roleUser, role.dataset.nextRole, pin.trim());
          toast.show("Role updated");
          await onReload();
        } catch (err) { toast.error(err.message); }
        return;
      }
      const rst = e.target.closest("[data-reset-pin]");
      if (rst) {
        try { await admin.resetPinLockout(rst.dataset.resetPin); toast.show("PIN lockout cleared"); }
        catch (err) { toast.error(err.message); }
        return;
      }
      const rev = e.target.closest("[data-revoke-sess]");
      if (rev) {
        try { await admin.revokeSessions(rev.dataset.revokeSess); toast.show("User sessions revoked"); }
        catch (err) { toast.error(err.message); }
        return;
      }
      const del = e.target.closest("[data-del-user]");
      if (del) {
        try {
          const pin = await askStepUpPin("permanently delete this user", true);
          if (pin === null) return;
          await admin.deleteUser(del.dataset.delUser, pin);
          toast.show("User deleted");
          await onReload();
        } catch (err) { toast.error(err.message); }
      }
    });
  }

  return { applyUserFilter, renderRestricted, renderUsers, bindEvents };
}
