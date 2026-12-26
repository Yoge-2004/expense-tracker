/**
 * @module pages/admin/admin-user-modals
 * @description User provisioning modal, forensic inspection modal, and body-portaled Actions dropdown menu.
 */
import { esc } from "../../core/formatters.js";

/**
 * Creates the user modals and portaled row-action menu controller.
 * @param {{ admin: object, toast: object }} deps
 */
export function createAdminUserModals({ admin, toast }) {
  const admDialogs = Array.from(document.querySelectorAll("#createUserModal, #inspectUserModal"));
  let activePortalMenu = null;
  let activePortalHost = null;

  function openAdmModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.classList.add("open");
    if (!m.open && typeof m.showModal === "function") m.showModal();
    setTimeout(() => m.querySelector("input:not([type=hidden]),button,select")?.focus(), 40);
  }

  function closeAdmModals() {
    admDialogs.forEach(m => {
      if (m.open && typeof m.close === "function") m.close();
      else m.classList.remove("open");
    });
  }

  function closeAdmActionMenu() {
    if (activePortalMenu && activePortalHost) {
      activePortalMenu.hidden = true;
      activePortalMenu.style.display = "none";
      activePortalMenu.style.position = "absolute";
      activePortalMenu.style.left = "";
      activePortalMenu.style.top = "";
      activePortalHost.appendChild(activePortalMenu);
      activePortalHost.querySelector("[data-adm-menu-btn]")?.setAttribute("aria-expanded", "false");
    }
    activePortalMenu = null;
    activePortalHost = null;
  }

  function bindEvents() {
    admDialogs.forEach(m => {
      m.addEventListener("close", () => {
        m.classList.remove("open");
        m.returnValue = "";
      });
      if (!("closedBy" in HTMLDialogElement.prototype)) {
        const outside = (ev) => {
          const box = m.querySelector(".modal-box");
          const r = (box || m).getBoundingClientRect();
          return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
        };
        let pressedOutside = false;
        m.addEventListener("pointerdown", (ev) => { pressedOutside = outside(ev); });
        m.addEventListener("pointerup", (ev) => { if (pressedOutside && outside(ev) && m.open) m.close(); });
      }
    });

    document.querySelectorAll("[data-close-adm-modal]").forEach(b => b.addEventListener("click", closeAdmModals));
    document.getElementById("openCreateUserBtn")?.addEventListener("click", () => openAdmModal("createUserModal"));

    document.getElementById("createUserForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await admin.createUser({
          name: document.getElementById("cuName").value.trim(),
          username: document.getElementById("cuUsername").value.trim(),
          email: document.getElementById("cuEmail").value.trim(),
          password: document.getElementById("cuPassword").value,
          role: document.getElementById("cuRole").value,
          initialPin: (document.getElementById("cuInitialPin")?.value || "").trim(),
          stepUpPin: (document.getElementById("cuStepUpPin")?.value || "").trim(),
        });
        toast.show("Account provisioned successfully");
        closeAdmModals();
        e.target.reset();
        document.getElementById("adminRefreshBtn")?.click();
      } catch (err) {
        toast.error(err.message || "Failed to create user");
      }
    });

    document.getElementById("adminUsersBody")?.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-inspect-uid]");
      if (!btn) return;
      const uid = btn.dataset.inspectUid;
      openAdmModal("inspectUserModal");
      const titleEl = document.getElementById("inspectUserTitle");
      const bodyEl = document.getElementById("inspectUserBody");
      if (titleEl) titleEl.textContent = `User #${uid} Forensics`;
      if (bodyEl) bodyEl.innerHTML = `<p style="color:var(--muted);">Loading full profile &amp; metrics…</p>`;
      try {
        const d = await admin.userDetails(uid);
        const rows = Object.entries(d || {}).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) =>
          `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:0.82rem;"><span style="color:var(--muted);">${esc(k)}</span><strong class="mono">${esc(String(v))}</strong></div>`
        ).join("");
        if (bodyEl) bodyEl.innerHTML = rows || "<p>No details returned.</p>";
      } catch (err) {
        if (bodyEl) bodyEl.innerHTML = `<p style="color:var(--outflow);">${esc(err.message || "Failed to load details")}</p>`;
      }
    });

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-adm-menu-btn]");
      if (btn) {
        const wrap = btn.closest(".adm-act-wrap");
        const menu = wrap?.querySelector(".adm-act-menu") || (activePortalHost === wrap ? activePortalMenu : null);
        const sameOpen = activePortalHost === wrap && activePortalMenu && !activePortalMenu.hidden;
        closeAdmActionMenu();
        if (menu && !sameOpen) {
          const r = btn.getBoundingClientRect();
          document.body.appendChild(menu);
          menu.hidden = false;
          menu.style.display = "grid";
          menu.style.position = "fixed";
          menu.style.zIndex = "9950";
          menu.style.right = "auto";
          const mw = 186;
          const mh = menu.offsetHeight || 200;
          const left = Math.max(10, Math.min(window.innerWidth - mw - 10, r.right - mw));
          const top = (r.bottom + 6 + mh > window.innerHeight - 10) ? Math.max(10, r.top - mh - 6) : (r.bottom + 6);
          menu.style.left = `${Math.round(left)}px`;
          menu.style.top = `${Math.round(top)}px`;
          btn.setAttribute("aria-expanded", "true");
          activePortalMenu = menu;
          activePortalHost = wrap;
        }
        return;
      }
      if (activePortalMenu && activePortalMenu.contains(e.target)) {
        const act = e.target.closest("[data-toggle-user], [data-role-user], [data-reset-pin], [data-revoke-sess], [data-del-user]");
        if (act) {
          closeAdmActionMenu();
          const tbody = document.getElementById("adminUsersBody");
          if (tbody) {
            const clone = act.cloneNode(true);
            clone.style.display = "none";
            tbody.appendChild(clone);
            clone.click();
            clone.remove();
          }
        }
        return;
      }
      closeAdmActionMenu();
    });

    window.addEventListener("scroll", closeAdmActionMenu, { passive: true });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")) {
        closeAdmActionMenu();
      }
    });
  }

  return {
    openAdmModal,
    closeAdmModals,
    closeAdmActionMenu,
    isActionMenuOpen: () => Boolean(activePortalMenu),
    bindEvents,
  };
}
