/**
 * @module features/notifications-plugin
 * @description Live notifications plugin handling bell badge updates, browser permission bar,
 * incoming alert diffing, active-tab polling, and single-item deletion without monkey-patching.
 * @exports initLiveNotifications
 */

/**
 * Mounts live browser/bell notifications against injected dashboard dependencies.
 *
 * @param {object} deps
 * @param {object} deps.finance FinanceService gateway
 * @param {object} deps.session SessionStore instance
 * @param {object} deps.soundFx SoundFx controller
 * @param {object} deps.toast ToastService instance
 * @param {() => object} deps.getSnapshot Returns current rawSnapshot
 * @param {() => void} deps.renderList Renders the notifications modal list DOM
 * @returns {{ handleIncoming: (list?: Array<object>) => void, showBrowserNotification: (title: string, body?: string) => Promise<void> }}
 */
export function initLiveNotifications({ finance, session, soundFx, toast, getSnapshot, renderList }) {
  const seenIds = new Set();
  let initDone = false;

  function updateBellBadge(list = []) {
    const bell = document.getElementById("notifBellBtn");
    if (!bell) return;
    bell.style.position = "relative";
    const unread = list.filter((n) => !n.read && !n.isRead).length;
    let badge = document.getElementById("notifBellBadge");
    if (!badge) {
      badge = document.createElement("span");
      badge.id = "notifBellBadge";
      badge.style.cssText = "position:absolute;top:-4px;right:-4px;min-width:17px;height:17px;padding:0 4px;border-radius:999px;background:#ff5c6c;color:#fff;font-size:0.64rem;font-weight:700;display:none;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(255,92,108,0.55);pointer-events:none;";
      bell.appendChild(badge);
    }
    badge.textContent = unread > 99 ? "99+" : String(unread);
    badge.style.display = unread > 0 ? "inline-flex" : "none";
  }

  async function showBrowserNotification(title, body = "") {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const opts = {
      body,
      icon: "assets/icon-192.png",
      badge: "assets/badge-72.png",
      silent: !soundFx.enabled,
    };
    try {
      if ("serviceWorker" in navigator) {
        const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.ready);
        if (reg?.showNotification) {
          await reg.showNotification(title, opts);
          return;
        }
      }
    } catch {}
    try { new Notification(title, opts); } catch {}
  }

  function syncPermissionUi() {
    const btn = document.getElementById("notifEnableBrowserBtn");
    if (!btn) return;
    btn.hidden = !(typeof Notification !== "undefined" && Notification.permission === "default");
  }

  async function requestPermissionFlow(onDone) {
    try {
      const perm = await Notification.requestPermission();
      syncPermissionUi();
      if (perm === "granted") {
        soundFx.notify();
        toast.show("Browser notifications enabled");
        void showBrowserNotification("ExpenseTracker PRO", "Live financial & system alerts are now active.");
      } else {
        toast.show("Notifications blocked in browser settings");
      }
    } catch {}
    onDone?.();
  }

  function mountPermissionBar() {
    if (typeof Notification === "undefined" || Notification.permission !== "default") return;
    try { if (localStorage.getItem("et_notif_prompt_dismissed") === "1") return; } catch {}
    const shell = document.querySelector("main.shell");
    if (!shell || document.getElementById("notifPermBar")) return;

    const bar = document.createElement("div");
    bar.id = "notifPermBar";
    bar.className = "card";
    bar.style.cssText = "padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-color:rgba(212,174,109,0.36);";
    bar.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;min-width:0;">
        <span class="badge badge-warn">Alerts</span>
        <span style="font-size:0.84rem;">Enable browser notifications to receive live budget alerts, reminders, and admin announcements.</span>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button type="button" id="allowBrowserNotifBtn" class="btn btn-primary btn-sm">Allow Notifications</button>
        <button type="button" id="dismissNotifBarBtn" class="btn btn-sm">Later</button>
      </div>
    `;
    shell.prepend(bar);

    bar.querySelector("#allowBrowserNotifBtn")?.addEventListener("click", () => {
      void requestPermissionFlow(() => bar.remove());
    });
    bar.querySelector("#dismissNotifBarBtn")?.addEventListener("click", () => {
      try { localStorage.setItem("et_notif_prompt_dismissed", "1"); } catch {}
      bar.remove();
    });
  }

  function handleIncoming(list = []) {
    updateBellBadge(list);
    if (!initDone) {
      list.forEach((n) => { if (n?.id != null) seenIds.add(String(n.id)); });
      initDone = true;
      return;
    }
    let playedSound = false;
    for (const n of list) {
      const id = String(n?.id ?? "");
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      if (seenIds.size > 2000) {
        const oldest = seenIds.values().next().value;
        if (oldest !== undefined) seenIds.delete(oldest);
      }
      if (!n.read && !n.isRead) {
        if (!playedSound) {
          soundFx.notify();
          playedSound = true;
        }
        const title = n.title || "New Alert";
        const body = n.message || n.body || "";
        toast.show(`${title}${body ? ": " + body : ""}`);
        void showBrowserNotification(title, body);
      }
    }
  }

  document.getElementById("notifEnableBrowserBtn")?.addEventListener("click", () => {
    void requestPermissionFlow(() => document.getElementById("notifPermBar")?.remove());
  });

  document.getElementById("notifList")?.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del-notif]");
    if (!b) return;
    try {
      await finance.deleteNotification(b.dataset.delNotif);
      const snap = getSnapshot();
      snap.notifications = (snap.notifications || []).filter((n) => String(n.id) !== String(b.dataset.delNotif));
      renderList();
      handleIncoming(snap.notifications);
      toast.show("Notification deleted");
    } catch (err) {
      toast.error(err.message || "Could not delete notification");
    }
  });

  syncPermissionUi();
  mountPermissionBar();

  let pollInFlight = false;
  const pollTimer = setInterval(async () => {
    if (pollInFlight || document.hidden || !session.isAuthed) return;
    pollInFlight = true;
    try {
      const list = (await finance.getNotifications?.()) || [];
      if (Array.isArray(list)) {
        const snap = getSnapshot();
        snap.notifications = list;
        renderList();
        handleIncoming(list);
      }
    } catch {} finally {
      pollInFlight = false;
    }
  }, 30000);

  const destroy = () => { clearInterval(pollTimer); };
  window.addEventListener("pagehide", destroy, { once: true });

  return { handleIncoming, showBrowserNotification, destroy };
}
