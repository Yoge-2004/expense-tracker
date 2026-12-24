/**
 * @module ui/toast
 * @description Non-blocking Toast Notifications
 * @exports ToastService
 */
export class ToastService {
  constructor() {
    this._el = document.getElementById("toastStack");
    if (!this._el) {
      this._el = document.createElement("div");
      this._el.id = "toastStack";
      this._el.className = "toast-stack";
      this._el.setAttribute("role", "status");
      this._el.setAttribute("aria-live", "polite");
      this._el.setAttribute("aria-atomic", "true");
      document.body.appendChild(this._el);
    }
  }
  show(msg, type = "info") {
    const t = document.createElement("div");
    t.className = `toast ${type}`;
    if (type === "error") t.setAttribute("role", "alert");
    t.textContent = msg;
    this._el.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 220); }, 3200);
  }
  error(msg) { this.show(msg, "error"); }
}
