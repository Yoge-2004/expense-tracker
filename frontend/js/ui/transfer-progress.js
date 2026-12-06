/* ==========================================================================
   ui/transfer-progress.js — Live Upload & Download Progress Bar Pill (v100)
   Provides real byte-level progress for imports (XHR upload.onprogress) and
   exports (Fetch ReadableStream reader with smooth fallback).
   ========================================================================== */
export const TransferProgress = (() => {
  let barEl = null, fillEl = null, labelEl = null, pctEl = null, hideTimer = 0;

  function ensureDom() {
    if (barEl) return;
    const st = document.createElement("style");
    st.textContent = `
      #etTransferProgress {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%) translateY(-16px);
        z-index: 9995;
        width: min(380px, calc(100vw - 24px));
        padding: 11px 14px;
        border-radius: 14px;
        background: #131c21;
        border: 1px solid rgba(212, 174, 109, 0.45);
        box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.78);
        color: #f3eee4;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      }
      #etTransferProgress.show {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
      .et-tp-head {
        display: flex; justify-content: space-between; align-items: center;
        gap: 10px; font-size: 0.78rem; font-weight: 600; margin-bottom: 7px;
      }
      .et-tp-track {
        height: 6px; width: 100%; border-radius: 999px;
        background: rgba(255, 255, 255, 0.1); overflow: hidden;
      }
      .et-tp-fill {
        height: 100%; width: 0%; border-radius: 999px;
        background: linear-gradient(90deg, #4b9aab, #d4ae6d);
        transition: width 0.16s ease;
      }
      .et-tp-fill.indet {
        width: 42% !important;
        animation: etTpSlide 1.1s ease-in-out infinite;
      }
      @keyframes etTpSlide {
        0% { transform: translateX(-110%); }
        100% { transform: translateX(260%); }
      }
    `;
    document.head.appendChild(st);

    barEl = document.createElement("div");
    barEl.id = "etTransferProgress";
    barEl.setAttribute("role", "status");
    barEl.setAttribute("aria-live", "polite");
    barEl.innerHTML = `
      <div class="et-tp-head">
        <span id="etTpLabel" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Transferring…</span>
        <span id="etTpPct" class="mono" style="color:#d4ae6d;flex-shrink:0;">0%</span>
      </div>
      <div class="et-tp-track"><div id="etTpFill" class="et-tp-fill"></div></div>
    `;
    document.body.appendChild(barEl);
    labelEl = barEl.querySelector("#etTpLabel");
    pctEl = barEl.querySelector("#etTpPct");
    fillEl = barEl.querySelector("#etTpFill");
  }

  return {
    start(label = "Transferring…") {
      ensureDom();
      clearTimeout(hideTimer);
      labelEl.textContent = label;
      pctEl.textContent = "…";
      fillEl.classList.add("indet");
      fillEl.style.width = "18%";
      barEl.classList.add("show");
    },
    update(pct, detail = "") {
      ensureDom();
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      fillEl.classList.remove("indet");
      fillEl.style.width = `${clamped}%`;
      pctEl.textContent = detail ? `${clamped}% · ${detail}` : `${clamped}%`;
    },
    done(label = "Complete") {
      ensureDom();
      fillEl.classList.remove("indet");
      fillEl.style.width = "100%";
      labelEl.textContent = label;
      pctEl.textContent = "100%";
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => barEl.classList.remove("show"), 950);
    },
    fail(label = "Transfer failed") {
      ensureDom();
      fillEl.classList.remove("indet");
      labelEl.textContent = label;
      pctEl.textContent = "Error";
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => barEl.classList.remove("show"), 1600);
    }
  };
})();
