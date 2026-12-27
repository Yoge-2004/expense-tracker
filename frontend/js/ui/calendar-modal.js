/**
 * @module ui/calendar-modal
 * @description Zero-Friction Luxury Calendar Picker Modal with 1-tap date presets, Day -> Month -> Year drill-down, keyboard Escape, and full support for both <input type="date"> and <input type="month">.
 * @exports CalendarPickerModal
 */
import { enhanceDateInput } from "./date-segmented-input.js";

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const MONTHS_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DAYS = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function isoOffset(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isoMonthEdge(end = false) {
  const d = new Date();
  const dt = end ? new Date(d.getFullYear(), d.getMonth() + 1, 0) : new Date(d.getFullYear(), d.getMonth(), 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** Accessible calendar date-picker modal with one-tap presets and Day/Month/Year drill-down. */
export class CalendarPickerModal {
  constructor() {
    this._targetInput = null;
    this._mode = "days";
    this._isMonthOnly = false;
    this._viewYear = new Date().getFullYear();
    this._viewMonth = new Date().getMonth();
    this._selectedISO = "";
    this._mountDom();
    this._bindInputs();
  }

  _mountDom() {
    if (document.getElementById("customCalendarModal")) return;
    const el = document.createElement("dialog");
    el.id = "customCalendarModal";
    el.className = "modal-backdrop cal-dialog";
    el.setAttribute("closedby", "any");
    el.setAttribute("aria-labelledby", "calTitle");
    el.innerHTML = `
      <div class="modal-box cal-luxe-box">
        <div class="modal-head" style="margin-bottom:10px;">
          <div>
            <span class="eyebrow">Quick Date Picker</span>
            <h3 id="calTitle" style="font-size:1.35rem;margin:2px 0 0;">Select Date</h3>
          </div>
          <button type="button" class="btn btn-xs" id="calCloseBtn" aria-label="Close">&times;</button>
        </div>
        <div id="calPresets" class="cal-presets">
          <button type="button" class="quick-chip" data-preset="yesterday">Yesterday</button>
          <button type="button" class="quick-chip" data-preset="today">Today</button>
          <button type="button" class="quick-chip" data-preset="tomorrow">Tomorrow</button>
          <button type="button" class="quick-chip" data-preset="plus7">+7 Days</button>
          <button type="button" class="quick-chip" data-preset="mstart">1st</button>
          <button type="button" class="quick-chip" data-preset="mend">Month End</button>
        </div>
        <div class="cal-nav-bar">
          <button type="button" class="btn btn-xs" id="calPrev" title="Previous" aria-label="Previous">&lsaquo;</button>
          <button type="button" class="cal-mode-btn" id="calMonthYear" title="Switch Month / Year View"></button>
          <button type="button" class="btn btn-xs" id="calNext" title="Next" aria-label="Next">&rsaquo;</button>
        </div>
        <div id="calWeekdays" class="cal-weekdays" aria-hidden="true">${DAYS.map((d) => `<span>${d}</span>`).join("")}</div>
        <div id="calBody" class="cal-body-grid"></div>
        <div class="cal-foot">
          <button type="button" class="btn btn-xs" id="calClearBtn">Clear</button>
          <span id="calSelectedPreview" class="mono" style="font-size:0.74rem;color:var(--muted);"></span>
          <button type="button" class="btn btn-primary btn-xs" id="calTodayBtn">Today</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this._modal = el;

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (ev) => {
        const r = (el.querySelector(".modal-box") || el).getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      let pressedOutside = false;
      el.addEventListener("pointerdown", (ev) => { pressedOutside = outside(ev); });
      el.addEventListener("pointerup", (ev) => { if (pressedOutside && outside(ev)) this.close(); });
    }
    el.addEventListener("close", () => { el.classList.remove("open"); el.returnValue = ""; });
    el.querySelector("#calCloseBtn").addEventListener("click", () => this.close());

    el.querySelector("#calPresets").addEventListener("click", (e) => {
      const b = e.target.closest("[data-preset]");
      if (!b) return;
      const map = {
        yesterday: isoOffset(-1), today: isoOffset(0), tomorrow: isoOffset(1),
        plus7: isoOffset(7), mstart: isoMonthEdge(false), mend: isoMonthEdge(true),
      };
      const val = map[b.dataset.preset];
      if (val) this._pick(this._isMonthOnly ? val.slice(0, 7) : val);
    });

    el.querySelector("#calMonthYear").addEventListener("click", () => {
      this._mode = this._isMonthOnly
        ? (this._mode === "months" ? "years" : "months")
        : (this._mode === "days" ? "months" : (this._mode === "months" ? "years" : "days"));
      this._render();
    });

    el.querySelector("#calPrev").addEventListener("click", () => {
      if (this._mode === "days") { if (--this._viewMonth < 0) { this._viewMonth = 11; this._viewYear--; } }
      else if (this._mode === "months") this._viewYear--;
      else this._viewYear -= 12;
      this._render();
    });

    el.querySelector("#calNext").addEventListener("click", () => {
      if (this._mode === "days") { if (++this._viewMonth > 11) { this._viewMonth = 0; this._viewYear++; } }
      else if (this._mode === "months") this._viewYear++;
      else this._viewYear += 12;
      this._render();
    });

    el.querySelector("#calTodayBtn").addEventListener("click", () => {
      const t = isoOffset(0);
      this._pick(this._isMonthOnly ? t.slice(0, 7) : t);
    });
    el.querySelector("#calClearBtn").addEventListener("click", () => this._pick(""));

    el.querySelector("#calBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      if (btn.dataset.iso) {
        this._pick(btn.dataset.iso);
      } else if (btn.dataset.pickMonth != null) {
        this._viewMonth = Number(btn.dataset.pickMonth);
        if (this._isMonthOnly) {
          this._pick(`${this._viewYear}-${String(this._viewMonth + 1).padStart(2, "0")}`);
        } else {
          this._mode = "days";
          this._render();
        }
      } else if (btn.dataset.pickYear != null) {
        this._viewYear = Number(btn.dataset.pickYear);
        this._mode = "months";
        this._render();
      }
    });
  }

  _bindInputs() {
    const enhance = (el) => enhanceDateInput(el, (inp) => this.openFor(inp));
    document.querySelectorAll('input[type="date"], input[type="month"]').forEach(enhance);
    new MutationObserver((muts) => {
      for (const m of muts) {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches('input[type="date"], input[type="month"]')) enhance(node);
          node.querySelectorAll?.('input[type="date"], input[type="month"]').forEach(enhance);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  openFor(inputEl) {
    this._targetInput = inputEl;
    this._isMonthOnly = inputEl.type === "month";
    this._mode = this._isMonthOnly ? "months" : "days";
    this._selectedISO = inputEl.value || "";
    const parsed = this._selectedISO
      ? new Date((this._isMonthOnly ? `${this._selectedISO}-01` : this._selectedISO) + "T00:00:00")
      : new Date();
    if (!Number.isNaN(parsed.getTime())) {
      this._viewYear = parsed.getFullYear();
      this._viewMonth = parsed.getMonth();
    }
    this._modal.querySelector("#calTitle").textContent = this._isMonthOnly ? "Select Month" : "Select Date";
    this._modal.querySelector("#calPresets").style.display = this._isMonthOnly ? "none" : "flex";
    this._render();
    this._modal.classList.add("open");
    if (!this._modal.open && typeof this._modal.showModal === "function") this._modal.showModal();
  }

  close() {
    this._modal.classList.remove("open");
    if (this._modal.open && typeof this._modal.close === "function") this._modal.close();
  }

  _pick(val) {
    if (this._targetInput) {
      this._targetInput.value = val;
      this._targetInput.dispatchEvent(new Event("input", { bubbles: true }));
      this._targetInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    this.close();
  }

  _render() {
    const header = this._modal.querySelector("#calMonthYear");
    const weekdays = this._modal.querySelector("#calWeekdays");
    const body = this._modal.querySelector("#calBody");
    this._modal.querySelector("#calSelectedPreview").textContent = this._selectedISO || "No date set";

    if (this._mode === "days") {
      header.textContent = `${MONTHS[this._viewMonth]} ${this._viewYear}`;
      weekdays.style.display = "grid";
      body.className = "cal-body-grid cal-grid-7";
      const firstDay = new Date(this._viewYear, this._viewMonth, 1).getDay();
      const totalDays = new Date(this._viewYear, this._viewMonth + 1, 0).getDate();
      const today = isoOffset(0);
      let html = "";
      for (let i = 0; i < firstDay; i++) html += `<span></span>`;
      for (let d = 1; d <= totalDays; d++) {
        const iso = `${this._viewYear}-${String(this._viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const isSel = iso === this._selectedISO;
        html += `<button type="button" data-iso="${iso}" aria-pressed="${isSel ? "true" : "false"}" class="cal-day-btn ${isSel ? "is-selected" : ""} ${iso === today ? "is-today" : ""}">${d}</button>`;
      }
      body.innerHTML = html;
    } else if (this._mode === "months") {
      header.textContent = `${this._viewYear}`;
      weekdays.style.display = "none";
      body.className = "cal-body-grid cal-grid-3";
      body.innerHTML = MONTHS_SHORT.map((m, idx) => {
        const isoM = `${this._viewYear}-${String(idx + 1).padStart(2, "0")}`;
        const isSel = this._selectedISO.startsWith(isoM);
        return `<button type="button" data-pick-month="${idx}" aria-pressed="${isSel ? "true" : "false"}" class="cal-cell-btn ${isSel ? "is-selected" : ""}">${m}</button>`;
      }).join("");
    } else {
      const startYr = Math.floor(this._viewYear / 12) * 12;
      header.textContent = `${startYr} – ${startYr + 11}`;
      weekdays.style.display = "none";
      body.className = "cal-body-grid cal-grid-3";
      body.innerHTML = Array.from({ length: 12 }, (_, i) => {
        const yr = startYr + i;
        const isSel = this._selectedISO.startsWith(String(yr));
        return `<button type="button" data-pick-year="${yr}" aria-pressed="${isSel ? "true" : "false"}" class="cal-cell-btn ${isSel ? "is-selected" : ""}">${yr}</button>`;
      }).join("");
    }
  }
}
