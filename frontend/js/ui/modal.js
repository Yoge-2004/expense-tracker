/**
 * @module ui/modal
 * @description Native <dialog> Modal Manager (top layer, native Esc/inert/focus-return + closedBy fallback)
 * @exports ModalManager
 */
export class ModalManager {
  constructor() {
    this._boundDialogs = new WeakSet();
    document.querySelectorAll("dialog.modal-backdrop").forEach((dlg) => this._bindDialog(dlg));
    document.addEventListener("click", (e) => {
      const openBtn = e.target.closest("[data-open-modal]");
      if (openBtn) this.open(openBtn.dataset.openModal);
      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) this.close(closeBtn.dataset.closeModal || closeBtn.closest("dialog.modal-backdrop")?.id);
    });
  }
  _bindDialog(el) {
    if (!(el instanceof HTMLDialogElement) || this._boundDialogs.has(el)) return;
    this._boundDialogs.add(el);
    el.addEventListener("close", () => {
      el.classList.remove("open");
      el.returnValue = "";
    });
    // Progressive enhancement where <dialog closedby="any"> is unsupported (Safari)
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (ev) => {
        const box = el.querySelector(".modal-box");
        const r = (box || el).getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      let pressedOutside = false;
      el.addEventListener("pointerdown", (ev) => { pressedOutside = outside(ev); });
      el.addEventListener("pointerup", (ev) => { if (pressedOutside && outside(ev) && el.open) el.close(); });
    }
  }
  open(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el instanceof HTMLDialogElement) {
      this._bindDialog(el);
      el.classList.add("open");
      if (!el.open && typeof el.showModal === "function") el.showModal();
    } else {
      el.classList.add("open");
    }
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
    if (el instanceof HTMLDialogElement && el.open && typeof el.close === "function") {
      el.close();
    } else {
      el.classList.remove("open");
    }
  }
  closeAll() {
    document.querySelectorAll("dialog.modal-backdrop[open]").forEach((m) => this.close(m.id));
  }
}
