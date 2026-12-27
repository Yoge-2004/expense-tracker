/**
 * @module pages/dashboard-notifications
 * @description Notifications inbox modal DOM renderer, inbox action handlers, and
 * debounced cloud appearance sync extracted from {@link ./dashboard-page} (SRP).
 */
import { esc } from "../../core/formatters.js";

/**
 * Wires the Notifications Inbox modal list, mark-read/clear/test buttons, and
 * debounced cloud appearance persistence.
 */
export function initDashboardNotificationsAndSync({
  finance,
  bus,
  theme,
  toast,
  soundFx,
  getSnapshot,
  getNotificationsPlugin,
  refreshData,
}) {
  let notifVisibleLimit = 40;

  function renderNotificationsListDom() {
    const el = document.getElementById("notifList");
    if (!el) return;
    const list = getSnapshot().notifications || [];
    if (!list.length) {
      el.innerHTML = `<p class="plan-sub">All caught up — no notifications.</p>`;
      return;
    }
    const visible = list.slice(0, notifVisibleLimit);
    const moreBtn = list.length > notifVisibleLimit
      ? `<div style="display:flex;justify-content:center;padding-top:10px;"><button type="button" class="btn btn-xs" id="notifLoadMoreBtn">Show more (${list.length - notifVisibleLimit} remaining)</button></div>`
      : "";
    el.innerHTML =
      visible
        .map(
          (n) =>
            `<div class="tx-row" style="min-height:54px;"><div><strong>${esc(n.title || "Alert")}</strong><div class="plan-sub">${esc(n.message || n.body || "")}</div></div><div style="display:flex;gap:6px;align-items:center;"><span class="badge ${n.read ? "" : "badge-warn"}">${n.read ? "Read" : "New"}</span><button type="button" class="btn btn-xs btn-danger" data-del-notif="${esc(n.id)}" title="Delete notification" aria-label="Delete notification">&times;</button></div></div>`
        )
        .join("") + moreBtn;

    document.getElementById("notifLoadMoreBtn")?.addEventListener(
      "click",
      () => {
        notifVisibleLimit += 40;
        renderNotificationsListDom();
      },
      { once: true }
    );
  }

  function renderNotificationsModal() {
    renderNotificationsListDom();
    getNotificationsPlugin()?.handleIncoming(getSnapshot().notifications || []);
  }

  document.getElementById("markNotifReadBtn")?.addEventListener("click", async () => {
    try {
      await finance.markNotificationsRead();
      toast.show("Marked read");
      void refreshData();
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("clearNotifBtn")?.addEventListener("click", async () => {
    try {
      await finance.clearNotifications();
      toast.show("Cleared");
      void refreshData();
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("sendTestNotifModalBtn")?.addEventListener("click", async () => {
    try {
      await finance.testNotification();
      soundFx.notify();
      toast.show("Test alert sent");
      void getNotificationsPlugin()?.showBrowserNotification(
        "ExpenseTracker PRO",
        "Test alert from Notifications Inbox."
      );
      void refreshData();
    } catch (err) {
      toast.error(err.message);
    }
  });

  // Cloud Appearance Sync (debounced & serialized to avoid overlapping PATCHes)
  let saveAppTimer = 0;
  let saveAppInFlight = false;
  let saveAppQueued = false;

  async function flushAppearanceSave() {
    if (saveAppInFlight) {
      saveAppQueued = true;
      return;
    }
    saveAppInFlight = true;
    try {
      await finance.saveAppearance(theme.toAppearanceDto());
    } catch {
      // non-fatal background cloud sync
    } finally {
      saveAppInFlight = false;
      if (saveAppQueued) {
        saveAppQueued = false;
        void flushAppearanceSave();
      }
    }
  }

  bus.on("theme:changed", (detail) => {
    if (detail?.fromCloud) return;
    clearTimeout(saveAppTimer);
    saveAppTimer = setTimeout(flushAppearanceSave, 450);
  });

  return { renderNotificationsListDom, renderNotificationsModal };
}
