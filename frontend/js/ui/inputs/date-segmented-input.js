/**
 * @module ui/date-segmented-input
 * @description Progressive segmented DD/MM/YYYY (and MM/YYYY) numeric input enhancer
 * with native `<input type="date"|"month">` value synchronization and keyboard navigation.
 */

const CAL_ICON_SVG =
  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;

function createSegPart(cls, ph, maxLen, maxVal, label) {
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
}

function createSegSeparator() {
  const s = document.createElement("span");
  s.className = "date-seg-sep";
  s.setAttribute("aria-hidden", "true");
  s.textContent = "/";
  return s;
}

/**
 * Enhances a native `<input type="date">` or `<input type="month">` with segmented numeric inputs
 * and a calendar picker button invoking `onOpenCalendar(inp)`.
 */
export function enhanceDateInput(inp, onOpenCalendar) {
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

  const dd = isMonth ? null : createSegPart("is-dd", "DD", 2, 31, "Day (DD)");
  const mm = createSegPart("is-mm", "MM", 2, 12, "Month (MM)");
  const yyyy = createSegPart("is-yyyy", "YYYY", 4, 2100, "Year (YYYY)");
  const parts = isMonth ? [mm, yyyy] : [dd, mm, yyyy];

  const fieldsWrap = document.createElement("div");
  fieldsWrap.className = "date-seg-fields";
  if (dd) { fieldsWrap.appendChild(dd); fieldsWrap.appendChild(createSegSeparator()); }
  fieldsWrap.appendChild(mm);
  fieldsWrap.appendChild(createSegSeparator());
  fieldsWrap.appendChild(yyyy);
  group.appendChild(fieldsWrap);

  const calBtn = document.createElement("button");
  calBtn.type = "button";
  calBtn.className = "cal-open-btn";
  calBtn.setAttribute("aria-label", isMonth ? "Pick month from calendar" : "Pick date from calendar");
  calBtn.innerHTML = CAL_ICON_SVG;
  group.appendChild(calBtn);

  const protoDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  const getNative = () => (protoDesc?.get ? protoDesc.get.call(inp) : inp.value);
  const setNative = (val) => {
    if (protoDesc?.set) protoDesc.set.call(inp, val);
    else inp.value = val;
  };

  const syncFromNative = () => {
    const raw = String(getNative() || "").trim();
    if (!raw) {
      parts.forEach((p) => { p.value = ""; });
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
      const maxDays = mNum >= 1 && mNum <= 12 ? new Date(yNumTmp, mNum, 0).getDate() : 31;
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
      if (!isDeleting && cleaned.length === 1 && singleNum >= autoPadThreshold) {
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
          maxVal = mTmp >= 1 && mTmp <= 12 ? new Date(yTmp, mTmp, 0).getDate() : 31;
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
    onOpenCalendar(inp);
  });

  inp.addEventListener("change", syncFromNative);
  inp.form?.addEventListener("reset", () => setTimeout(syncFromNative, 0));
  syncFromNative();
}
