/**
 * @module features/expense-ai-plugin
 * @description Expense form auto-categorization plugin combining instant keyword rules,
 * live FastAPI ML classification, and duplicate-entry warnings without global window state.
 * @exports initExpenseAutoCategory
 */

import { AUTO_CAT_RULES, matchCategoryOption } from "../../core/category-utils.js";

/**
 * Attaches instant local + ML auto-categorization and duplicate hints to `#expenseForm`.
 *
 * @param {object} deps
 * @param {object} deps.finance FinanceService gateway
 * @param {object} deps.bus EventBus mediator
 * @param {object} deps.toast ToastService instance
 * @param {() => object} deps.getSnapshot Returns current rawSnapshot
 * @param {(value: string) => string} deps.esc HTML escaper
 * @returns {{ getLastPrediction: () => object|null, clearLastPrediction: () => void }}
 */
export function initExpenseAutoCategory({ finance, bus, toast, getSnapshot, isMlOnline = () => true, esc }) {
  let lastAiPred = null;
  let findOption = (_candidates = []) => null;
  let applyOption = (_opt = null) => null;
  const api = {
    getLastPrediction: () => lastAiPred,
    clearLastPrediction: () => { lastAiPred = null; },
    findOption: (candidates = []) => findOption(candidates),
    applyOption: (opt) => applyOption(opt),
  };

  const form = document.getElementById("expenseForm");
  const descInp = document.getElementById("expDesc");
  const catSel = document.getElementById("expCategory");
  if (!form || !descInp || !catSel) return api;

  findOption = (candidates = []) =>
    candidates.length ? matchCategoryOption(Array.from(catSel.options || []), candidates) : null;

  applyOption = (opt) => {
    if (!opt) return null;
    if (catSel.value !== opt.value) {
      catSel.dataset.aiResetting = "1";
      try {
        catSel.value = opt.value;
        catSel.dispatchEvent(new Event("change", { bubbles: true }));
      } finally {
        delete catSel.dataset.aiResetting;
      }
    }
    return opt.textContent.trim();
  };

  const fieldWrap = descInp.closest(".field");
  let badge = document.getElementById("autoCatBadge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "autoCatBadge";
    badge.style.cssText = "font-size:0.72rem;color:var(--c4);margin-top:4px;min-height:16px;font-weight:600;";
    fieldWrap?.appendChild(badge);
  }
  let bar = document.getElementById("expAiAssistBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "expAiAssistBar";
    bar.className = "quick-chips-row";
    bar.style.minHeight = "22px";
    fieldWrap?.appendChild(bar);
  }

  let userManuallyPicked = false;
  let mlTimer = 0;
  let reqSeq = 0;

  const resetAiAssist = () => {
    reqSeq++;
    clearTimeout(mlTimer);
    userManuallyPicked = false;
    lastAiPred = null;
    badge.textContent = "";
    bar.replaceChildren();
  };

  bus.on("expense:ai:reset", resetAiAssist);

  catSel.addEventListener("change", () => {
    if (catSel.dataset.aiResetting === "1") return;
    userManuallyPicked = true;
    badge.textContent = "";
  });

  const renderAiBar = (chips) => {
    bar.innerHTML = chips.join(" ");
    bar.querySelector("#expAiApplyCat")?.addEventListener("click", () => {
      if (!lastAiPred) return;
      const opt = findOption([lastAiPred.cat]);
      const picked = opt ? applyOption(opt) : null;
      if (picked) {
        userManuallyPicked = false;
        badge.textContent = `✦ AI-selected: ${picked}`;
        toast.show(`Applied AI category: ${picked}`);
      }
    });
  };

  const runAutoCat = () => {
    const text = (descInp.value || "").trim();
    clearTimeout(mlTimer);
    if (text.length < 2) {
      badge.textContent = "";
      bar.replaceChildren();
      lastAiPred = null;
      return;
    }

    let matchedLocal = false;
    if (!userManuallyPicked) {
      for (const [rx, cats] of AUTO_CAT_RULES) {
        if (rx.test(text)) {
          const picked = applyOption(findOption(cats));
          if (picked) {
            badge.textContent = `✦ Auto-selected: ${picked}`;
            matchedLocal = true;
            break;
          }
        }
      }
    }

    if (text.length >= 3 && isMlOnline()) {
      const isEditing = Boolean(document.getElementById("expId")?.value);
      const seq = ++reqSeq;
      mlTimer = setTimeout(async () => {
        try {
          const expenses = getSnapshot()?.expenses || [];
          const [cls, dup] = await Promise.all([
            finance.mlClassify(text, 3).catch(() => null),
            (!isEditing && expenses.length
              ? finance.mlCheckDuplicates({
                  query: text,
                  candidates: expenses.slice(0, 40).map((x) => String(x.description || "")).filter(Boolean),
                  threshold: 0.72,
                  top_k: 3,
                }).catch(() => null)
              : Promise.resolve(null)),
          ]);
          if (seq !== reqSeq) return;
          const chips = [];
          const top = cls?.predictedCategory || cls?.predicted_category || cls?.category || cls?.predictions?.[0]?.category || cls?.topK?.[0]?.category;
          if (top) {
            const rawCat = String(top).toUpperCase();
            const conf = Number(cls?.confidence ?? 0.85);
            const opt = findOption([rawCat]);
            const displayCat = opt ? opt.textContent.trim() : rawCat.replaceAll("_", " ");
            lastAiPred = { text, cat: rawCat, conf };
            chips.push(`<button type="button" class="quick-chip active" id="expAiApplyCat">✦ AI: ${esc(displayCat)} (${Math.round(conf * 100)}%)</button>`);
            if (!userManuallyPicked && opt && (!matchedLocal || conf >= 0.6)) {
              const picked = applyOption(opt);
              if (picked) badge.textContent = `✦ AI-selected: ${picked}`;
            }
          }
          const dupSim = Number(dup?.matches?.[0]?.similarity ?? (dup?.is_duplicate ? dup?.similarity : 0));
          if (dupSim >= 0.72) {
            chips.push(`<span class="badge badge-warn">⚠ Possible duplicate (${Math.round(dupSim * 100)}%)</span>`);
          }
          renderAiBar(chips);
        } catch {}
      }, 360);
    }
  };

  descInp.addEventListener("input", runAutoCat);
  return api;
}
