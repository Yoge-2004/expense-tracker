/**
 * @module features/ai-insights-plugin
 * @description Self-contained dashboard plugin that enriches the Actionable Insights strip
 * with live AI 30-day spend forecasts and anomaly watch cards via injected dependencies.
 * @exports initAiInsightsEnricher
 */

/**
 * Registers the live AI insights enricher against the dashboard event bus.
 *
 * @param {object} deps
 * @param {object} deps.finance FinanceService gateway
 * @param {object} deps.bus EventBus mediator
 * @param {() => object} deps.getSnapshot Returns current rawSnapshot
 * @param {() => string} deps.getCurrency Returns active currency code
 * @param {(amount: number, currency: string) => string} deps.formatMoney Currency formatter
 * @param {(value: string) => string} deps.esc HTML escaper
 * @returns {{ enrichNow: () => Promise<void> }}
 */
export function initAiInsightsEnricher({ finance, bus, getSnapshot, getCurrency, formatMoney, esc, checkMlHealth }) {
  let busy = false;
  let lastTs = 0;

  async function enrichNow() {
    const now = Date.now();
    if (busy || (now - lastTs) < 45000) return;
    const strip = document.getElementById("insightsStrip");
    const exps = getSnapshot()?.expenses || [];
    if (!strip || !exps.length) return;
    busy = true;
    try {
      if (typeof checkMlHealth === "function") {
        const online = await checkMlHealth();
        if (!online) return;
      } else {
        const h = await finance.mlHealth().catch(() => null);
        const st = String(h?.status || "").toLowerCase();
        if (!h || st === "unavailable" || st === "offline" || h.online === false) return;
      }
      lastTs = now;

      const byDay = new Map();
      exps.forEach((e) => {
        const d = String(e.expenseDate || e.date || "").slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
          byDay.set(d, (byDay.get(d) || 0) + Number(e.amount || 0));
        }
      });
      const history = Array.from(byDay.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, amount]) => ({ date, amount }));

      const [fc, anom] = await Promise.all([
        finance.mlForecastSpending(history.length ? { horizon_days: 30, history } : { horizon_days: 30, historical_base: 10000 }).catch(() => null),
        finance.mlScoreAnomalies({
          transactions: exps.slice(0, 50).map((e) => ({
            amount: Number(e.amount || 0),
            category: String(e.categoryName || e.category || "General"),
            description: String(e.description || ""),
          })),
        }).catch(() => null),
      ]);

      strip.querySelectorAll(".ai-insight-live").forEach((n) => n.remove());
      const cur = getCurrency() || "INR";

      if (fc) {
        let tot = 0;
        if (Array.isArray(fc.forecast)) {
          tot = fc.forecast.reduce((s, p) => s + Number(p?.predicted_amount ?? p?.amount ?? p?.yhat ?? (typeof p === "number" ? p : 0)), 0);
        } else {
          tot = Number(fc.total_forecast ?? fc.predicted_total ?? fc.predictedTotal ?? fc.nextMonthForecast ?? (typeof fc.forecast === "number" ? fc.forecast : 0));
        }
        if (tot > 0) {
          const card = document.createElement("div");
          card.className = "insight-card insight-inflow ai-insight-live";
          card.innerHTML = `<strong>✦ AI 30-Day Spend Forecast</strong><span>Projected ${esc(formatMoney(tot, cur))} over the next 30 days (~${esc(formatMoney(tot / 30, cur))}/day).</span>`;
          strip.appendChild(card);
        }
      }

      if (anom) {
        const list = Array.isArray(anom.results) ? anom.results : (Array.isArray(anom.anomalies) ? anom.anomalies : []);
        const spikes = list.filter((x) => x && (x.is_anomaly === true || x.anomaly === true));
        if (spikes.length) {
          const card = document.createElement("div");
          card.className = "insight-card insight-warn ai-insight-live";
          card.innerHTML = `<strong>✦ AI Anomaly Watch · ${spikes.length} Spike${spikes.length > 1 ? "s" : ""}</strong><span>ML flagged ${spikes.length} unusual outflow${spikes.length > 1 ? "s" : ""} relative to your historical baseline.</span>`;
          strip.appendChild(card);
        }
      }
    } finally {
      busy = false;
    }
  }

  bus.on("finance:updated", enrichNow);
  setTimeout(enrichNow, 1200);
  return { enrichNow };
}
