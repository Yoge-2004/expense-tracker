/**
 * @module features/profile-passkeys-panel
 * @description Manages WebAuthn passkey listing, registration, and deletion controls inside the Profile & Security modal.
 */

export function initPasskeysPanel({ finance, toast, esc }) {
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

  return { loadPasskeysList };
}
