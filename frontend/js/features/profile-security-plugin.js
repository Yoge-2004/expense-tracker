/**
 * @module features/profile-security-plugin
 * @description Owns the 3-tab Profile & Security modal: identity, avatar, PIN, WebAuthn passkeys, notification prefs, deletion, and logout.
 * @exports initProfileSecurity
 */

/**
 * Registers Profile & Security modal controls and passkey management.
 *
 * @param {object} deps
 * @param {object} deps.auth AuthService instance
 * @param {object} deps.finance FinanceService instance
 * @param {object} deps.session SessionStore instance
 * @param {object} deps.toast ToastService instance
 * @param {object} deps.soundFx SoundFx instance
 * @param {object} deps.notificationsPlugin Notification plugin handle
 * @param {Function} deps.uiConfirm Glass confirm dialog
 * @param {Function} deps.uiPrompt Glass prompt dialog
 * @param {Function} deps.esc HTML escaper
 * @param {Function} deps.renderAll Dashboard re-renderer
 * @param {Function} deps.refreshData Data reloader
 */
export function initProfileSecurity({
  auth,
  finance,
  session,
  toast,
  soundFx,
  notificationsPlugin,
  uiConfirm,
  uiPrompt,
  esc,
  renderAll,
  refreshData,
}) {
  const welcome = document.getElementById("welcomeLine");
  const passkeyDateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

  async function loadPasskeysList() {
    const listEl = document.getElementById("passkeyList");
    const summaryEl = document.getElementById("passkeySummaryText");
    const clearBtn = document.getElementById("delPasskeyBtn");
    if (!listEl) return;
    try {
      const status = await finance.webauthnStatus();
      const creds = Array.isArray(status?.credentials) ? status.credentials : [];
      const count = Number.isFinite(status?.count) ? status.count : creds.length;
      if (clearBtn) clearBtn.hidden = !status?.enabled && count === 0;
      if (summaryEl) {
        summaryEl.textContent = count > 0
          ? `${count} passkey${count === 1 ? "" : "s"} active — add another device anytime`
          : "Sign in with fingerprint, face, phone, or security key";
      }
      if (!creds.length) {
        listEl.innerHTML = `<div style="font-size:0.75rem;color:var(--muted);">No passkeys registered on this account yet.</div>`;
        return;
      }
      listEl.innerHTML = creds.map((c, idx) => {
        const label = esc(c.label || `Passkey #${idx + 1}`);
        const added = c.createdAt ? `Added ${passkeyDateFmt.format(new Date(c.createdAt))}` : "";
        const used = c.lastUsedAt ? ` · Last used ${passkeyDateFmt.format(new Date(c.lastUsedAt))}` : "";
        return `<div class="passkey-item">`
          + `<div class="passkey-item-meta"><strong>${label}</strong><small>${esc(added + used)}</small></div>`
          + `<button type="button" class="btn btn-sm" data-del-passkey="${esc(String(c.id))}">Remove</button>`
          + `</div>`;
      }).join("");
    } catch {
      if (summaryEl) summaryEl.textContent = "Unable to load registered passkeys";
    }
  }

  document.getElementById("saveProfBtn")?.addEventListener("click", async () => {
    const name = document.getElementById("profName").value.trim();
    const currency = document.getElementById("profCurrency").value;
    try {
      await finance.updateProfile({ name, username: name });
      await finance.updateCurrency(currency);
      session.save({ name, currency });
      if (welcome) welcome.textContent = name;
      renderAll();
      toast.show("Profile saved");
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("savePinBtn")?.addEventListener("click", async () => {
    const pin = document.getElementById("secPinInput").value.trim();
    if (!/^\d{6}$/.test(pin)) return toast.error("Enter exactly 6 digits");
    const currentPin = document.getElementById("secCurrentPinInput")?.value.trim() || "";
    const currentPassword = document.getElementById("secCurrentPasswordInput")?.value || "";
    // The server requires one of these only when a PIN already exists; send whichever the user filled in.
    const current = currentPin ? { currentPin } : currentPassword ? { currentPassword } : {};
    try {
      await finance.updateSecurityPin(pin, current);
      ["secPinInput", "secCurrentPinInput", "secCurrentPasswordInput"].forEach((id) => {
        const field = document.getElementById(id);
        if (field) field.value = "";
      });
      toast.show("Security PIN updated");
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("verifyPinBtn")?.addEventListener("click", async () => {
    const pin = document.getElementById("secPinInput")?.value.trim();
    if (!pin) return toast.error("Enter PIN to verify");
    try {
      await finance.verifySecurityPin(pin);
      toast.show("Security PIN verified!");
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("avatarFile")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      await finance.uploadAvatar(f);
      toast.show("Avatar updated");
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById("removeAvatarBtn")?.addEventListener("click", async () => {
    try {
      await finance.deleteAvatar();
      toast.show("Avatar removed");
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("testNotifBtn")?.addEventListener("click", async () => {
    try {
      await finance.testNotification();
      soundFx.notify();
      toast.show("Test alert sent");
      void notificationsPlugin.showBrowserNotification("ExpenseTracker PRO", "Test alert from Profile & Security.");
      refreshData();
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("deleteAccBtn")?.addEventListener("click", async () => {
    const ok = await uiConfirm({
      eyebrow: "Danger Zone",
      title: "Delete Your Account?",
      message: "This permanently erases all expenses, incomes, budgets, and goals. This cannot be undone.",
      confirmText: "Continue",
      danger: true,
    });
    if (!ok) return;
    try {
      const conf = await uiPrompt({
        eyebrow: "Final Verification",
        title: "Confirm Deletion",
        message: "Enter your account password or 6-digit Security PIN to permanently delete your account.",
        placeholder: "Password or 6-digit PIN",
        inputType: "password",
        confirmText: "Delete Permanently",
        danger: true,
      });
      if (!conf) return;
      const body = /^\d{6}$/.test(conf.trim()) ? { securityPin: conf.trim() } : { password: conf };
      await finance.deleteAccount(body);
      session.clear();
      window.location.replace("index.html");
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.querySelectorAll("[data-logout]").forEach((b) => b.addEventListener("click", async () => {
    await auth.logout();
    window.location.replace("index.html");
  }));

  document.getElementById("regPasskeyBtn")?.addEventListener("click", async () => {
    const labelInput = document.getElementById("passkeyLabelInput");
    try {
      await finance.registerPasskey(labelInput?.value || "");
      if (labelInput) labelInput.value = "";
      toast.show("Biometric Passkey registered");
      await loadPasskeysList();
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById("passkeyList")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-del-passkey]");
    if (!btn) return;
    try {
      await finance.webauthnDeleteOne(btn.dataset.delPasskey);
      toast.show("Passkey removed");
      await loadPasskeysList();
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById("delPasskeyBtn")?.addEventListener("click", async () => {
    try {
      await finance.webauthnDelete();
      toast.show("All passkeys removed");
      await loadPasskeysList();
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("saveNotifPrefsBtn")?.addEventListener("click", async () => {
    try {
      await finance.saveNotifPrefs({
        emailAlerts: Boolean(document.getElementById("prefEmailAlerts")?.checked),
        weeklyDigest: Boolean(document.getElementById("prefWeeklyDigest")?.checked),
      });
      toast.show("Notification preferences saved");
    } catch (err) {
      toast.error(err.message);
    }
  });

  const activateProfileTab = (btn) => {
    const tab = btn.dataset.profTab;
    document.querySelectorAll("#profileTabs [data-prof-tab]").forEach((x) => {
      const active = x === btn;
      x.classList.toggle("active", active);
      x.setAttribute("aria-selected", active ? "true" : "false");
      x.setAttribute("tabindex", active ? "0" : "-1");
    });
    document.querySelectorAll("#profileModal [data-prof-panel]").forEach((p) => { p.hidden = p.dataset.profPanel !== tab; });
    if (tab === "security") void loadPasskeysList();
  };
  document.getElementById("profileTabs")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-prof-tab]");
    if (b) activateProfileTab(b);
  });
  document.getElementById("profileTabs")?.addEventListener("keydown", (e) => {
    const tabs = Array.from(e.currentTarget.querySelectorAll('[role="tab"]'));
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      tabs[nextIdx].focus();
      activateProfileTab(tabs[nextIdx]);
    }
  });

  return { loadPasskeysList };
}
