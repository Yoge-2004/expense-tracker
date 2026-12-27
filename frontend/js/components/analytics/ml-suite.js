/**
 * @module components/ml-suite
 * @description 5-Mode Python ML Suite (100% Exact FastAPI/Spring Schema) Matches MlInferenceController.java: - /api/ml/classify           -> { text } - /api/ml/merchants/match    -> { query, top_k: 5 } - /api/ml/duplicates/check   -> { query, candidates: string[], threshold: 0.70, top_k: 5 } - /api/ml/anomalies/score    -> { transactions: [{ amount, category, description }] } - /api/ml/forecast/spending  -> { horizon_days: 30, history: [{ date, amount }] }
 * @exports MlSuite
 */
import { esc, formatMoney } from "../../core/formatters.js";
import { parseIsoDay } from "../../core/finance-math.js";

export class MlSuite {
  constructor(finance, toast, getExpenses = () => []) {
    this._finance = finance;
    this._toast = toast;
    this._getExpenses = getExpenses;
    this._mode = "classify";
    this._lastQuery = "";
    this._lastPredicted = "GENERAL";
    this._lastConf = 0.85;

    document.getElementById("mlTabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ml-mode]");
      if (!btn) return;
      this._mode = btn.dataset.mlMode;
      document.querySelectorAll("#mlTabs [data-ml-mode]").forEach(b => b.classList.toggle("active", b === btn));
      if (["anomalies", "forecast", "duplicates"].includes(this._mode)) void this.run();
    });

    document.getElementById("mlQuickTests")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ml-sample]");
      if (!btn) return;
      const inp = document.getElementById("mlQueryInput");
      if (inp) inp.value = btn.dataset.mlSample;
      void this.run();
    });

    document.getElementById("mlRunBtn")?.addEventListener("click", () => { void this.run(); });
    document.getElementById("mlQueryInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (e.isComposing || e.keyCode === 229) return;
        void this.run();
      }
    });

    document.getElementById("mlOutput")?.addEventListener("click", async (e) => {
      const fb = e.target.closest("#mlSendFeedbackBtn");
      if (!fb) return;
      const sel = document.getElementById("mlCorrectCat");
      if (!sel || !this._lastQuery) return;
      const list = this._getExpenses() || [];
      const qLower = this._lastQuery.toLowerCase();
      const refExp = list.find(x => String(x.description || "").toLowerCase().includes(qLower)) || list[0];
      if (!refExp?.id) {
        this._toast?.error("Record at least one expense before submitting retraining feedback");
        return;
      }
      try {
        await this._finance.mlSubmitFeedback(this._lastQuery, this._lastPredicted, sel.value, this._lastConf, "v1", String(refExp.id));
        this._toast?.show(`ML feedback submitted (${sel.value}) for retraining`);
      } catch (err) { this._toast?.error(err.message); }
    });
  }

  async checkHealth() {
    if (this._healthChecked && this._healthPromise != null) return this._healthPromise;
    this._healthChecked = true;
    const badge = document.getElementById("mlHealthBadge");
    this._healthPromise = (async () => {
      try {
        const res = await this._finance.mlHealth();
        const st = String(res?.status || "").toLowerCase();
        this.isOnline = ["ok", "up", "online", "healthy"].includes(st);
        if (badge) {
          badge.textContent = this.isOnline ? "ML Engine Online" : "ML Offline";
          badge.className = this.isOnline ? "badge badge-inflow" : "badge badge-outflow";
        }
      } catch {
        this.isOnline = false;
        if (badge) {
          badge.textContent = "ML Offline";
          badge.className = "badge badge-outflow";
        }
      }
      return this.isOnline;
    })();
    return this._healthPromise;
  }

  _buildDailyHistory(expenses) {
    const byDay = new Map();
    for (const e of expenses) {
      const d = parseIsoDay(e.expenseDate || e.date);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      byDay.set(d, (byDay.get(d) || 0) + Number(e.amount || 0));
    }
    return Array.from(byDay.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, amount]) => ({ date, amount: Number(amount.toFixed(2)) }));
  }

  async run(expenses = this._getExpenses()) {
    let cur = "INR";
    try { cur = localStorage.getItem("userCurrency") || "INR"; } catch {}
    const q = document.getElementById("mlQueryInput")?.value.trim() || "Swiggy Order 350";
    this._lastQuery = q;
    const out = document.getElementById("mlOutput");
    if (!out) return;
    out.textContent = "Running ML inference…";

    try {
      if (this._mode === "merchant") {
        const r = await this._finance.mlMatchMerchant(q);
        const name = r.canonical_merchant || r.canonicalName || r.merchant || q;
        const conf = Number(r.confidence ?? 0);
        out.innerHTML = `<span class="badge badge-sec">${esc(name)}</span> <span>${conf > 0 ? `Match confidence ${(conf * 100).toFixed(1)}%` : "No close canonical match"}</span>`;
      } else if (this._mode === "duplicates") {
        const candidates = expenses
          .map(e => String(e.description || "").trim())
          .filter(Boolean)
          .slice(0, 50);
        if (!candidates.length) {
          out.innerHTML = `<span class="badge badge-warn">Duplicate Scan</span> <span>Add a few expenses first to scan for duplicates.</span>`;
          return;
        }
        const r = await this._finance.mlCheckDuplicates({ query: q, candidates, threshold: 0.70, top_k: 5 });
        const matches = Array.isArray(r.matches) ? r.matches.filter(m => Number(m.similarity || 0) >= 0.70) : [];
        const topSim = Number(r.similarity || matches[0]?.similarity || 0);
        out.innerHTML = `<span class="badge ${matches.length ? "badge-warn" : "badge-inflow"}">Duplicate Scan</span> <span>${
          matches.length
            ? `${matches.length} potential duplicate(s) flagged (top similarity ${(topSim * 100).toFixed(1)}%)`
            : "No duplicate transactions detected above 70% similarity"
        }</span>`;
      } else if (this._mode === "anomalies") {
        const transactions = expenses.slice(0, 60).map(e => ({
          amount: Number(e.amount || 0),
          category: String(e.categoryName || e.category || "General"),
          description: String(e.description || ""),
        }));
        if (!transactions.length) {
          out.innerHTML = `<span class="badge">Anomaly Detector</span> <span>No transactions available to score yet.</span>`;
          return;
        }
        const r = await this._finance.mlScoreAnomalies({ transactions });
        const results = Array.isArray(r.results) ? r.results : (Array.isArray(r.anomalies) ? r.anomalies : []);
        const flagged = results.filter(x => x && (x.is_anomaly === true || x.anomaly === true));
        out.innerHTML = `<span class="badge ${flagged.length ? "badge-outflow" : "badge-inflow"}">Anomaly Detector</span> <span>${
          flagged.length
            ? `${flagged.length} unusual spend spike(s) flagged out of ${transactions.length} transactions`
            : `All ${transactions.length} recent transactions are within normal spend patterns`
        }</span>`;
      } else if (this._mode === "forecast") {
        const history = this._buildDailyHistory(expenses);
        const payload = history.length
          ? { horizon_days: 30, history }
          : { horizon_days: 30, historical_base: Math.max(1000, expenses.reduce((s, e) => s + Number(e.amount || 0), 0)) };
        const r = await this._finance.mlForecastSpending(payload);

        let total30d = 0;
        let daysCount = 30;
        if (Array.isArray(r.forecast)) {
          daysCount = r.forecast.length || 30;
          total30d = r.forecast.reduce((s, pt) => {
            if (typeof pt === "number") return s + pt;
            return s + Number(pt?.predicted_amount ?? pt?.predicted ?? pt?.yhat ?? pt?.amount ?? pt?.value ?? 0);
          }, 0);
        } else if (typeof r.total_forecast === "number") {
          total30d = r.total_forecast;
        } else if (typeof r.predicted_total === "number" || typeof r.predictedTotal === "number") {
          total30d = Number(r.predicted_total ?? r.predictedTotal);
        } else if (typeof r.nextMonthForecast === "number") {
          total30d = r.nextMonthForecast;
        } else if (typeof r.forecast === "number") {
          total30d = r.forecast;
        }

        const avgDaily = total30d / Math.max(1, daysCount);
        const trend = typeof r.trend === "string" ? ` · Trend: ${r.trend}` : "";
        out.innerHTML = `<span class="badge badge-inflow">${daysCount}-Day Forecast</span> <span class="mono">Projected: <strong>${esc(formatMoney(total30d, cur))}</strong> (~${esc(formatMoney(avgDaily, cur))}/day${esc(trend)})</span>`;
      } else {
        const r = await this._finance.mlClassify(q);
        const cat = r.category || r.predictedCategory || r.predicted_category || "GENERAL";
        this._lastPredicted = cat;
        this._lastConf = Number(r.confidence ?? 0.85);
        const conf = r.confidence != null ? ` (${(Number(r.confidence) * 100).toFixed(1)}% confidence)` : "";
        out.innerHTML = `
          <span class="badge">${esc(cat)}</span> <span>${esc(conf)}</span>
          <span style="margin-left:auto;display:inline-flex;gap:6px;align-items:center;">
            <select id="mlCorrectCat" class="select" style="width:auto;padding:3px 7px;font-size:0.74rem;">
              <option>FOOD</option><option>TRANSPORT</option><option>UTILITIES</option><option>SHOPPING</option><option>ENTERTAINMENT</option><option>HEALTH</option><option>HOUSING</option><option>TRAVEL</option>
            </select>
            <button type="button" id="mlSendFeedbackBtn" class="btn btn-xs">Train Correction</button>
          </span>`;
      }
    } catch (err) {
      out.textContent = err.message || "ML service unavailable";
    }
  }
}
