/**
 * @module ui/modal
 * @description Accessible Modal Manager (Escape + Backdrop Close)
 * @exports ModalManager
 */
export class ModalManager {
  constructor() {
    this._lastTrigger = null;
    document.addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-open-modal]");
      if (openBtn) this.open(openBtn.dataset.openModal, openBtn);
      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) this.close(closeBtn.dataset.closeModal || closeBtn.closest(".modal-backdrop")?.id);
      if (e.target.classList.contains("modal-backdrop") && e.target.tagName !== "DIALOG") this.close(e.target.id);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")) this.closeAll();
    });
  }
  _setBackgroundInert(isInert) {
    document.querySelectorAll(".app-shell, #mobileDrawer, #drawerScrim").forEach((node) => {
      if (!node) return;
      if (isInert) node.setAttribute("inert", "");
      else if (node.id !== "mobileDrawer" || node.classList.contains("open")) node.removeAttribute("inert");
    });
  }
  open(id, triggerEl = document.activeElement) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!document.querySelector(".modal-backdrop.open:not(dialog)") && triggerEl instanceof HTMLElement) {
      this._lastTrigger = triggerEl;
    }
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    this._setBackgroundInert(true);
    if (!window.matchMedia?.("(pointer: coarse)").matches) {
      setTimeout(() => {
        const target = el.querySelector("input:not([type=hidden]):not(.date-native-hidden):not(.date-seg-part),textarea,button");
        target?.focus();
      }, 60);
    }
  }
  close(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.contains(document.activeElement) && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".modal-backdrop.open:not(dialog)")) {
      this._setBackgroundInert(false);
      const trigger = this._lastTrigger;
      this._lastTrigger = null;
      if (trigger && trigger.isConnected && typeof trigger.focus === "function") {
        trigger.focus();
      }
    }
  }
  closeAll() {
    document.querySelectorAll(".modal-backdrop.open:not(dialog)").forEach(m => this.close(m.id));
  }
}
