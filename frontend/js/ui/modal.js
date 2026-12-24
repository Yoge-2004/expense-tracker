/**
 * @module ui/modal
 * @description Accessible Modal Manager (Escape + Backdrop Close)
 * @exports ModalManager
 */
export class ModalManager {
  constructor() {
    document.addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-open-modal]");
      if (openBtn) this.open(openBtn.dataset.openModal);
      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) this.close(closeBtn.dataset.closeModal || closeBtn.closest(".modal-backdrop")?.id);
      if (e.target.classList.contains("modal-backdrop")) this.close(e.target.id);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") this.closeAll();
    });
  }
  open(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    if (!window.matchMedia?.("(pointer: coarse)").matches) {
      setTimeout(() => el.querySelector("input:not([type=hidden]):not(.date-native-hidden):not(.date-seg-part),textarea")?.focus(), 60);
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
  }
  closeAll() {
    document.querySelectorAll(".modal-backdrop.open").forEach(m => this.close(m.id));
  }
}
