/**
 * @module pages/dashboard-dom-helpers
 * @description Small DOM helpers (confetti, filter placeholders, form field setters,
 * identity & quick-palette hydration) extracted from {@link ./dashboard-page} (SRP).
 */
import { CURRENCIES, populateCurrencySelect } from "../../core/currencies.js";
import { todayISO } from "../../core/formatters.js";

export function burstConfetti(x = window.innerWidth / 2, y = window.innerHeight / 2) {
  const cs = getComputedStyle(document.documentElement);
  const cols = [1, 2, 3, 4].map((i) => cs.getPropertyValue(`--c${i}`).trim() || "#4b9aab");
  for (let i = 0; i < 22; i++) {
    const dot = document.createElement("span");
    dot.className = "confetti-dot";
    const ang = (Math.PI * 2 * i) / 22 + Math.random() * 0.3;
    const dist = 48 + Math.random() * 92;
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.background = cols[i % cols.length];
    dot.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
    dot.style.setProperty("--dy", `${Math.sin(ang) * dist}px`);
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 760);
  }
}

export function syncAmountFilterPlaceholders(currency) {
  const sym = CURRENCIES.find((c) => c.code === String(currency || "INR").toUpperCase())?.symbol || currency || "₹";
  const minEl = document.getElementById("minAmtFilter");
  const maxEl = document.getElementById("maxAmtFilter");
  if (minEl) minEl.placeholder = `Min ${sym}`;
  if (maxEl) maxEl.placeholder = `Max ${sym}`;
}

export function setFieldValue(id, value, fireChange = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.value = value ?? "";
  if (fireChange) el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function resetIncomeModal() {
  document.getElementById("incomeForm")?.reset();
  setFieldValue("incId", "");
  setFieldValue("incDate", todayISO());
  setFieldValue("incKind", "SALARY", true);
  setFieldValue("incRecurring", "false", true);
  setFieldValue("incFrequency", "", true);
  setFieldValue("incInterval", "");
  setFieldValue("incCountsMonth", "");
  setFieldValue("incReimbCat", "", true);
  const t = document.getElementById("incomeModalTitle");
  if (t) t.textContent = "Record Income";
}

export function hydrateDashboardIdentityAndPalette({ session, theme, bus, toast }) {
  const welcome = document.getElementById("welcomeLine");
  if (welcome) welcome.textContent = session.userName;
  const profBtn = document.getElementById("profileBtn");
  if (profBtn) profBtn.textContent = (session.userName[0] || "U").toUpperCase();
  if (session.isAdmin) {
    document.getElementById("profileAdminLink")?.removeAttribute("hidden");
    document.getElementById("mobileAdminLink")?.removeAttribute("hidden");
  }
  if (document.getElementById("profName")) document.getElementById("profName").value = session.userName;
  if (document.getElementById("profEmail")) document.getElementById("profEmail").value = session.email;
  populateCurrencySelect(document.getElementById("profCurrency"), session.currency, false);
  populateCurrencySelect(document.getElementById("calcFxFrom"), "USD", true);
  populateCurrencySelect(document.getElementById("calcFxTo"), session.currency || "INR", true);

  const quickPal = document.getElementById("quickPaletteSelect");
  if (quickPal) {
    quickPal.value = theme.currentPreset;
    quickPal.addEventListener("change", () => {
      theme.applyPreset(quickPal.value);
      toast.show(`Switched palette to ${quickPal.options[quickPal.selectedIndex].text}`);
    });
  }
  bus.on("theme:changed", ({ preset } = {}) => { if (preset && quickPal) quickPal.value = preset; });
}
