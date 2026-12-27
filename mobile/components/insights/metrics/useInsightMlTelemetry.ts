/**
 * @file useInsightMlTelemetry.ts
 * @description Custom React hook fetching ML spending forecast and anomaly scoring telemetry (SRP).
 */
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../services/api';
import { toLocalDateString } from '../../../utils/date';
import { parseLocalDate } from '../../../utils/date';
import { ExpenseItem, MlAnomalyData, MlForecastData, MlForecastStatus } from './types';

export function useInsightMlTelemetry(expenses: ExpenseItem[]) {
  const [mlForecast, setMlForecast] = useState<MlForecastData | null>(null);
  const [mlForecastStatus, setMlForecastStatus] = useState<MlForecastStatus>({
    isCalibrated: false,
    daysRecorded: 0,
    requiredDays: 28,
  });
  const [mlAnomaly, setMlAnomaly] = useState<MlAnomalyData | null>(null);
  const [mlAnomalyUnavailable, setMlAnomalyUnavailable] = useState(false);

  // ─────────────────────────────────────────────────────────────────────────────
  // 1. Machine Learning Integration (Forecast & Anomaly Scoring)
  // ─────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    let active = true;

    async function loadMlInsights() {
      if (!expenses || expenses.length === 0) {
        if (active) {
          setMlForecast(null);
          setMlForecastStatus({ isCalibrated: false, daysRecorded: 0, requiredDays: 28 });
          setMlAnomaly(null);
        }
        return;
      }

      // ── Model 5: Spending Forecast ──────────────────────────────────────────
      // Zero-fabrication: evaluate calendar span of actual transactions
      try {
        const dailyMap: Record<string, number> = {};
        expenses.forEach((e) => {
          if (e.expenseDate) {
            const d = e.expenseDate.split('T')[0];
            dailyMap[d] = (dailyMap[d] || 0) + (Number(e.amount) || 0);
          }
        });

        const activeDates = Object.keys(dailyMap).sort((a, b) => a.localeCompare(b));
        if (activeDates.length === 0) {
          if (active) {
            setMlForecast(null);
            setMlForecastStatus({ isCalibrated: false, daysRecorded: 0, requiredDays: 28 });
          }
        } else {
          const minDate = new Date(activeDates[0]);
          const maxDate = new Date(activeDates[activeDates.length - 1]);
          const daySpan = Math.max(
            1,
            Math.round((maxDate.getTime() - minDate.getTime()) / (1000 * 60 * 60 * 24)) + 1
          );

          if (daySpan < 28) {
            // Under 28 days of history: honest state without synthetic fabrication
            if (active) {
              setMlForecast(null);
              setMlForecastStatus({
                isCalibrated: false,
                daysRecorded: Math.min(daySpan, 28),
                requiredDays: 28,
              });
            }
          } else {
            // >= 28 calendar days: construct real daily timeline (zero-spend on non-active days)
            const history: { date: string; amount: number }[] = [];
            const startTs = minDate.getTime();
            const endTs = maxDate.getTime();
            for (let ts = startTs; ts <= endTs; ts += 86400000) {
              const dStr = toLocalDateString(new Date(ts));
              history.push({
                date: dStr,
                amount: dailyMap[dStr] !== undefined ? dailyMap[dStr] : 0,
              });
            }

            const fRes = await apiRequest<{
              forecast?: Array<{ date?: string; predicted_amount?: number | string }>;
              horizon_days?: number;
            }>('/ml/forecast/spending', {
              method: 'POST',
              body: JSON.stringify({ history, horizon_days: 7 }),
            });

            if (active && fRes && Array.isArray(fRes.forecast)) {
              const points = fRes.forecast
                .map((point) => ({
                  date: String(point.date || ''),
                  amount: Number(point.predicted_amount),
                }))
                .filter((point: { date: string; amount: number }) => point.date && Number.isFinite(point.amount));

              if (points.length) {
                const sum = points.reduce((acc: number, point: { amount: number }) => acc + point.amount, 0);
                setMlForecast({
                  total: sum,
                  days: Number(fRes.horizon_days) || points.length || 7,
                  points,
                });
                setMlForecastStatus({
                  isCalibrated: true,
                  daysRecorded: daySpan,
                  requiredDays: 28,
                });
              }
            }
          }
        }
      } catch (err) {
        console.debug('[InsightCards] ML forecast endpoint unavailable:', err);
      }

      // ── Model 4: Isolation Forest Anomaly Scoring ───────────────────────────
      // Provide true temporal features: amount, hour, day_of_week
      try {
        const txs = expenses.slice(0, 50).map((e) => {
          let dow = 0;
          let hour = 12;
          if (e.expenseDate) {
            const localDt = parseLocalDate(e.expenseDate);
            if (localDt) {
              dow = localDt.getDay();
              if (e.expenseDate.includes('T')) {
                const fullDt = new Date(e.expenseDate);
                if (!Number.isNaN(fullDt.getTime())) hour = fullDt.getHours();
              }
            } else {
              const dObj = new Date(e.expenseDate);
              if (!Number.isNaN(dObj.getTime())) {
                dow = dObj.getDay();
                if (e.expenseDate.includes('T')) hour = dObj.getHours();
              }
            }
          }
          return {
            id: e.id,
            amount: Math.max(0, Number(e.amount) || 0),
            day_of_week: dow,
            hour,
            category: e.categoryName || 'general',
            description: e.description || 'Expense',
            date: e.expenseDate || '',
          };
        });

        interface AnomalyCandidate {
          id?: number | string;
          is_anomaly?: boolean;
          anomaly_score?: number;
          description?: string;
          amount?: number | string;
          date?: string;
          category?: string;
        }

        const aRes = await apiRequest<{ results?: AnomalyCandidate[]; total_anomalies?: number }>(
          '/ml/anomalies/score',
          {
            method: 'POST',
            body: JSON.stringify({ transactions: txs }),
          }
        );

        if (active && aRes && Array.isArray(aRes.results)) {
          const rawResults = aRes.results;
          const anoms = rawResults.filter((r) => r.is_anomaly === true);
          const sortedAnoms = anoms
            .sort((a, b) => (Number(a.anomaly_score) || 0) - (Number(b.anomaly_score) || 0))
            .map((a) => ({
              id: typeof a.id === 'number' ? a.id : typeof a.id === 'string' ? Number.parseInt(a.id, 10) || undefined : undefined,
              desc: a.description || 'Irregular Outflow',
              amount: Number(a.amount) || 0,
              score: Number(a.anomaly_score) || 0,
              date: a.date,
              category: a.category,
            }));
          const top = sortedAnoms[0];
          setMlAnomaly({
            count: aRes.total_anomalies ?? anoms.length,
            topOutlier: top,
            allOutliers: sortedAnoms,
          });
          setMlAnomalyUnavailable(false);
        }
      } catch (err) {
        if (active) {
          setMlAnomaly(null);
          setMlAnomalyUnavailable(true);
        }
        console.debug('[InsightCards] ML anomaly scoring unavailable:', err);
      }
    }

    void loadMlInsights();
    return () => {
      active = false;
    };
  }, [expenses]);


  return { mlForecast, mlForecastStatus, mlAnomaly, mlAnomalyUnavailable };
}
