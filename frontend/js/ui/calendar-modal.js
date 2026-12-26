/**
 * @module ui/calendar-modal
 * @description Zero-Friction Luxury Calendar Picker Modal 1-tap date presets, Day -> Month -> Year drill-down, keyboard Escape, and full support for both <input type="date"> and <input type="month">.
 * @exports CalendarPickerModal
 */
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

/**
 * Accessible calendar date-picker modal supporting one-tap date presets,
 * Day/Month/Year drill-down navigation, and keyboard controls.
 */
export class CalendarPickerModal {
  constructor() {
    this._targetInput = null;
    this._mode = "days"; // "days" | "months" | "years"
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

        <div id="calWeekdays" class="cal-weekdays" aria-hidden="true">
          ${DAYS.map(d => `<span>${d}</span>`).join("")}
        </div>
        <div id="calBody" class="cal-body-grid"></div>

        <div class="cal-foot">
          <button type="button" class="btn btn-xs" id="calClearBtn">Clear</button>
          <span id="calSelectedPreview" class="mono" style="font-size:0.74rem;color:var(--muted);"></span>
          <button type="button" class="btn btn-primary btn-xs" id="calTodayBtn">Today</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this._modal = el;

    // Progressive enhancement fallback where <dialog closedby="any"> is unsupported (Safari)
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (ev) => {
        const box = el.querySelector(".modal-box");
        const r = (box || el).getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      let pressedOutside = false;
      el.addEventListener("pointerdown", (ev) => { pressedOutside = outside(ev); });
      el.addEventListener("pointerup", (ev) => { if (pressedOutside && outside(ev)) this.close(); });
    }
    el.addEventListener("close", () => {
      el.classList.remove("open");
      el.returnValue = "";
    });
    el.querySelector("#calCloseBtn").addEventListener("click", () => this.close());

    el.querySelector("#calPresets").addEventListener("click", (e) => {
      const b = e.target.closest("[data-preset]");
      if (!b) return;
      const p = b.dataset.preset;
      const map = {
        yesterday: isoOffset(-1),
        today: isoOffset(0),
        tomorrow: isoOffset(1),
        plus7: isoOffset(7),
        mstart: isoMonthEdge(false),
        mend: isoMonthEdge(true),
      };
      if (map[p]) this._pick(this._isMonthOnly ? map[p].slice(0, 7) : map[p]);
    });

    el.querySelector("#calMonthYear").addEventListener("click", () => {
      if (this._isMonthOnly) {
        this._mode = this._mode === "months" ? "years" : "months";
      } else {
        this._mode = this._mode === "days" ? "months" : (this._mode === "months" ? "years" : "days");
      }
      this._render();
    });

    el.querySelector("#calPrev").addEventListener("click", () => {
      if (this._mode === "days") { if (--this._viewMonth < 0) { this._viewMonth = 11; this._viewYear--; } }
      else if (this._mode === "months") { this._viewYear--; }
      else { this._viewYear -= 12; }
      this._render();
    });

    el.querySelector("#calNext").addEventListener("click", () => {
      if (this._mode === "days") { if (++this._viewMonth > 11) { this._viewMonth = 0; this._viewYear++; } }
      else if (this._mode === "months") { this._viewYear++; }
      else { this._viewYear += 12; }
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
    document.querySelectorAll('input[type="date"], input[type="month"]').forEach(el => this._enhanceDateInput(el));
    new MutationObserver((muts) => {
      for (const m of muts) {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches('input[type="date"], input[type="month"]')) this._enhanceDateInput(node);
          node.querySelectorAll?.('input[type="date"], input[type="month"]').forEach(el => this._enhanceDateInput(el));
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  _enhanceDateInput(inp) {
    if (!inp || inp.dataset.dateSegInit) return;
    inp.dataset.dateSegInit = "1";
    const isMonth = inp.type === "month";

    const group = document.createElement("div");
    group.className = "date-seg-group";
    if (inp.style.flex) group.style.flex = inp.style.flex;
    inp.parentNode.insertBefore(group, inp);
    group.appendChild(inp);
    inp.classList.add("date-native-hidden");
    inp.tabIndex = -1;

    const mkPart = (cls, ph, maxLen, maxVal, label) => {
      const p = document.createElement("input");
      p.type = "text";
      p.inputMode = "numeric";
      p.pattern = "[0-9]*";
      p.autocomplete = "off";
      p.maxLength = maxLen;
      p.placeholder = ph;
      p.className = `date-seg-part ${cls}`;
      p.setAttribute("aria-label", label);
      p.dataset.maxVal = String(maxVal);
      return p;
    };

    const sep = () => {
      const s = document.createElement("span");
      s.className = "date-seg-sep";
      s.setAttribute("aria-hidden", "true");
      s.textContent = "/";
      return s;
    };

    const dd = isMonth ? null : mkPart("is-dd", "DD", 2, 31, "Day (DD)");
    const mm = mkPart("is-mm", "MM", 2, 12, "Month (MM)");
    const yyyy = mkPart("is-yyyy", "YYYY", 4, 2100, "Year (YYYY)");
    const parts = isMonth ? [mm, yyyy] : [dd, mm, yyyy];

    const fieldsWrap = document.createElement("div");
    fieldsWrap.className = "date-seg-fields";
    if (dd) { fieldsWrap.appendChild(dd); fieldsWrap.appendChild(sep()); }
    fieldsWrap.appendChild(mm);
    fieldsWrap.appendChild(sep());
    fieldsWrap.appendChild(yyyy);
    group.appendChild(fieldsWrap);

    const calBtn = document.createElement("button");
    calBtn.type = "button";
    calBtn.className = "cal-open-btn";
    calBtn.setAttribute("aria-label", isMonth ? "Pick month from calendar" : "Pick date from calendar");
    calBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;
    group.appendChild(calBtn);

    const protoDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    const getNative = () => protoDesc?.get ? protoDesc.get.call(inp) : inp.value;
    const setNative = (val) => {
      if (protoDesc?.set) protoDesc.set.call(inp, val);
      else inp.value = val;
    };

    const syncFromNative = () => {
      const raw = String(getNative() || "").trim();
      if (!raw) {
        parts.forEach(p => { p.value = ""; });
        return;
      }
      const m = raw.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
      if (!m) return;
      yyyy.value = m[1];
      mm.value = m[2];
      if (dd) dd.value = m[3] || "";
    };

    Object.defineProperty(inp, "value", {
      configurable: true,
      get() { return getNative(); },
      set(val) {
        setNative(val == null ? "" : String(val));
        syncFromNative();
      },
    });

    const syncToNative = (padOnBlur = false) => {
      const yStr = yyyy.value.replace(/\D/g, "");
      const mStr = mm.value.replace(/\D/g, "");
      const dStr = dd ? dd.value.replace(/\D/g, "") : "01";

      if (!yStr && !mStr && (!dd || !dStr)) {
        if (getNative() !== "") {
          setNative("");
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return;
      }

      let mNum = Number.parseInt(mStr, 10);
      if (mStr.length >= 1 && mNum > 12) { mNum = 12; mm.value = "12"; }
      if (padOnBlur && mStr && mNum >= 1) mm.value = String(mNum).padStart(2, "0");

      let dNum = Number.parseInt(dStr, 10);
      if (dd) {
        const yNumTmp = yStr.length === 4 ? Number.parseInt(yStr, 10) : 2024;
        const maxDays = (mNum >= 1 && mNum <= 12) ? new Date(yNumTmp, mNum, 0).getDate() : 31;
        if (dStr.length >= 1 && dNum > maxDays) { dNum = maxDays; dd.value = String(maxDays).padStart(2, "0"); }
        if (padOnBlur && dStr && dNum >= 1) dd.value = String(dNum).padStart(2, "0");
      }

      if (yStr.length === 4 && mStr.length >= 1 && mNum >= 1 && (!dd || (dStr.length >= 1 && dNum >= 1))) {
        const iso = isMonth
          ? `${yStr}-${String(mNum).padStart(2, "0")}`
          : `${yStr}-${String(mNum).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
        if (getNative() !== iso) {
          setNative(iso);
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
    };

    const padSinglePart = (part) => {
      const raw = part.value.replace(/\D/g, "");
      if (!raw) return;
      const num = Number.parseInt(raw, 10);
      if (part !== yyyy && raw.length === 1 && num >= 1) {
        part.value = String(num).padStart(2, "0");
      }
    };

    const moveFocusTo = (targetIdx) => {
      const target = parts[targetIdx];
      if (!target) return;
      syncToNative(true);
      target.focus();
      target.select?.();
    };

    parts.forEach((part, idx) => {
      part.addEventListener("input", (e) => {
        const cleaned = part.value.replace(/\D/g, "").slice(0, part.maxLength);
        if (part.value !== cleaned) part.value = cleaned;

        const isDeleting = Boolean(e?.inputType && String(e.inputType).startsWith("delete"));
        const singleNum = cleaned.length === 1 ? Number.parseInt(cleaned, 10) : 0;
        const autoPadThreshold = part === dd ? 4 : (part === mm ? 2 : 99);
        const shouldAutoPadAndAdvance = !isDeleting && cleaned.length === 1 && singleNum >= autoPadThreshold;

        if (shouldAutoPadAndAdvance) {
          part.value = String(singleNum).padStart(2, "0");
          syncToNative(true);
          if (idx < parts.length - 1) moveFocusTo(idx + 1);
          return;
        }

        syncToNative(false);
        if (!isDeleting && cleaned.length >= part.maxLength && idx < parts.length - 1) {
          moveFocusTo(idx + 1);
        }
      });

      part.addEventListener("blur", () => {
        padSinglePart(part);
        syncToNative(true);
      });

      part.addEventListener("keydown", (e) => {
        const selStart = part.selectionStart ?? 0;
        const selEnd = part.selectionEnd ?? 0;
        const allSelected = part.value.length > 0 && selStart === 0 && selEnd === part.value.length;

        if (e.key === "ArrowRight") {
          if (idx < parts.length - 1 && (!part.value || allSelected || selEnd >= part.value.length)) {
            e.preventDefault();
            padSinglePart(part);
            moveFocusTo(idx + 1);
          }
          return;
        }
        if (e.key === "ArrowLeft") {
          if (idx > 0 && (!part.value || allSelected || selStart === 0)) {
            e.preventDefault();
            padSinglePart(part);
            moveFocusTo(idx - 1);
          }
          return;
        }
        if ((e.key === "/" || e.key === "-" || e.key === ".") && idx < parts.length - 1) {
          e.preventDefault();
          padSinglePart(part);
          moveFocusTo(idx + 1);
          return;
        }
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const delta = e.key === "ArrowUp" ? 1 : -1;
          const minVal = part === yyyy ? 1900 : 1;
          let maxVal = part === yyyy ? 2100 : (part === mm ? 12 : 31);
          if (part === dd) {
            const yTmp = yyyy.value.length === 4 ? Number.parseInt(yyyy.value, 10) : 2024;
            const mTmp = mm.value ? Number.parseInt(mm.value, 10) : 1;
            maxVal = (mTmp >= 1 && mTmp <= 12) ? new Date(yTmp, mTmp, 0).getDate() : 31;
          }
          const cur = Number.parseInt(part.value, 10);
          const next = Number.isFinite(cur)
            ? (cur + delta > maxVal ? minVal : (cur + delta < minVal ? maxVal : cur + delta))
            : (part === yyyy ? new Date().getFullYear() : minVal);
          part.value = part === yyyy ? String(next) : String(next).padStart(2, "0");
          syncToNative(true);
          part.select?.();
          return;
        }
        if (e.key === "Backspace" && !part.value && idx > 0) {
          e.preventDefault();
          moveFocusTo(idx - 1);
        }
      });
    });

    calBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      this.openFor(inp);
    });

    inp.addEventListener("change", syncFromNative);
    inp.form?.addEventListener("reset", () => setTimeout(syncFromNative, 0));
    syncFromNative();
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
    if (!this._modal.open && typeof this._modal.showModal === "function") {
      this._modal.showModal();
    }
  }

  close() {
    this._modal.classList.remove("open");
    if (this._modal.open && typeof this._modal.close === "function") {
      this._modal.close();
    }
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
    const preview = this._modal.querySelector("#calSelectedPreview");
    preview.textContent = this._selectedISO || "No date set";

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
        const isToday = iso === today;
        html += `<button type="button" data-iso="${iso}" aria-pressed="${isSel ? "true" : "false"}" class="cal-day-btn ${isSel ? "is-selected" : ""} ${isToday ? "is-today" : ""}">${d}</button>`;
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
