/**
 * @file insightDetailBuilders.ts
 * @description Pure modal-payload builders for ML, cash-flow, burnout, and runway drill-down sheets.
 * Spending-habit and governance builders live in `./insightSpendingDetailBuilders`.
 */

import { type ThemeColors } from '../../../constants/theme';
import { type computeInsightMetrics } from './computeInsightMetrics';
import {
  type DetailedInsightModalData,
  type MlAnomalyData,
  type MlForecastData,
  type MlForecastStatus,
} from './types';

export {
  buildGoalVelocityDetail,
  buildSalaryCoverageDetail,
  buildDiscretionaryDetail,
  buildWeekendDetail,
  buildGovernanceDetail,
  buildCommitmentDragDetail,
  buildTicketCadenceDetail,
  buildPeakOutflowDetail,
} from './insightSpendingDetailBuilders';

export type InsightMetricsSnapshot = ReturnType<typeof computeInsightMetrics>;

export interface InsightDetailContext {
  colors: ThemeColors;
  metrics: InsightMetricsSnapshot;
  mlForecast: MlForecastData | null;
  mlForecastStatus: MlForecastStatus;
  mlAnomaly: MlAnomalyData | null;
  daysRemaining: number;
  monitoredBudgetsCount: number;
  formatAmt: (n: number) => string;
}

/** Builds detail modal payload for Model 5 spending forecast or calibration state. */
export function buildForecastDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, mlForecast, mlForecastStatus, metrics, formatAmt } = ctx;
  if (mlForecastStatus.isCalibrated && mlForecast) {
    return {
      title: 'Model 5: ML Spending Forecast',
      icon: 'trending-up-outline',
      color: c.primary,
      headline: `Time-series machine learning model projects ${formatAmt(mlForecast.total)} in spend over the next ${mlForecast.days} days.`,
      metrics: [
        { label: 'Projected 7-Day Outflow', value: formatAmt(mlForecast.total) },
        { label: 'Forecast Horizon', value: `${mlForecast.days} Days` },
        { label: 'Expected Daily Pace', value: `${formatAmt(mlForecast.total / mlForecast.days)}/day` },
        { label: 'Model Engine', value: 'HistGradientBoosting Time-Series' },
      ],
      advice:
        'Time-series projections capture your seasonal pace. Compare this projection against your remaining monthly budget to avoid overspending before month end.',
    };
  }
  return {
    title: 'Model 5: ML Spending Calibration',
    icon: 'hourglass-outline',
    color: c.primary,
    headline: `AI model requires 28 days of transaction history (${mlForecastStatus.daysRecorded} / 28 recorded).`,
    metrics: [
      { label: 'Days Recorded', value: `${mlForecastStatus.daysRecorded} Days` },
      { label: 'Required for Calibration', value: '28 Days' },
      { label: 'Zero-Fabrication Status', value: 'Active' },
      { label: 'Current Pace Baseline', value: `${formatAmt(metrics.dailyBurn)}/day` },
    ],
    advice:
      'To ensure absolute financial truth, the AI engine never fabricates synthetic data. Continue logging daily expenses to unlock multi-day predictive trajectories.',
  };
}

/** Builds detail modal payload for Model 4 Isolation Forest anomaly scanner. */
export function buildAnomalyDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, mlAnomaly, formatAmt } = ctx;
  const isFlagged = Boolean(mlAnomaly && mlAnomaly.count > 0);
  return {
    title: 'Model 4: Isolation Forest Anomaly Scanner',
    icon: isFlagged ? 'warning-outline' : 'shield-checkmark-outline',
    color: isFlagged ? c.danger : c.success,
    headline: isFlagged
      ? `Isolation Forest flagged ${mlAnomaly!.count} transaction(s) deviating from your typical amount, hour, and day cadence.`
      : 'Isolation Forest analyzed your recent transactions across amounts, hours, and days. All transactions fall within expected variance.',
    metrics: [
      { label: 'Flagged Anomalies', value: `${mlAnomaly?.count || 0}` },
      { label: 'Top Outlier', value: mlAnomaly?.topOutlier?.desc || 'None' },
      { label: 'Outlier Amount', value: mlAnomaly?.topOutlier ? formatAmt(mlAnomaly.topOutlier.amount) : 'N/A' },
      { label: 'Model Algorithm', value: 'Isolation Forest (Unsupervised)' },
    ],
    advice: isFlagged
      ? 'Audit flagged transactions for irregular merchant charges, accidental double billings, or unexpected fee changes.'
      : 'Your spending conforms neatly to your behavioral baseline. No anomalous spikes detected.',
  };
}

/** Builds detail modal payload for daily burn velocity and month-end pacing. */
export function buildBurnVelocityDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, daysRemaining, formatAmt } = ctx;
  return {
    title: 'Burn Velocity & Pacing',
    icon: 'speedometer-outline',
    color: c.primary,
    headline: `Your projected month-end outflow is ${formatAmt(metrics.projectedSpent)}.`,
    metrics: [
      { label: 'Current Outflow', value: formatAmt(metrics.currentMonthSpent) },
      { label: 'Daily Outflow Rate', value: `${formatAmt(metrics.dailyBurn)}/day` },
      { label: 'Days Remaining in Month', value: `${daysRemaining} days` },
      { label: 'Projected Total', value: formatAmt(metrics.projectedSpent) },
    ],
    advice:
      metrics.dailyBurn > 0
        ? `To reduce your month-end projection by 10%, target an average daily spend of ${formatAmt(metrics.dailyBurn * 0.9)}.`
        : 'Maintain regular tracking to refine projection accuracy.',
  };
}

/** Builds detail modal payload for category budget depletion warning (or nominal status). */
export function buildBurnoutDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, monitoredBudgetsCount, formatAmt } = ctx;
  const { burnout } = metrics;
  if (!burnout) {
    return {
      title: 'Category Depletion Status',
      icon: 'shield-checkmark-outline',
      color: c.success,
      headline: 'All category budget caps are currently within healthy limits.',
      metrics: [
        { label: 'Monitored Categories', value: `${monitoredBudgetsCount}` },
        { label: 'Exhaustion Risk', value: '0 Categories' },
      ],
      advice:
        'Continue logging daily expenses to receive advance burnout warnings if spend accelerates.',
    };
  }
  return {
    title: 'Budget Burnout Early Warning',
    icon: 'flame-outline',
    color: c.accent,
    headline: `"${burnout.categoryName}" is on pace to deplete its budget in ${burnout.daysRemainingUntilDepletion} days.`,
    metrics: [
      { label: 'At Risk Category', value: burnout.categoryName },
      { label: 'Category Outflow Rate', value: `${formatAmt(burnout.dailyCategoryRate)}/day` },
      { label: 'Remaining Budget', value: formatAmt(burnout.limit - burnout.spent) },
      { label: 'Estimated Depletion In', value: `${burnout.daysRemainingUntilDepletion} days` },
    ],
    advice:
      'At your current velocity, this category will breach its cap before the month ends. Slow down daily transactions in this category to stay under budget.',
  };
}

/** Builds detail modal payload for monthly cash flow pulse. */
export function buildCashFlowDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  const { activeInflow, currentMonthSpent, netCashFlow, savingsRate } = metrics;
  return {
    title: 'Monthly Cash Flow Pulse',
    icon: 'swap-horizontal-outline',
    color: netCashFlow >= 0 ? c.success : c.danger,
    headline:
      activeInflow > 0
        ? `Monthly Inflow is ${formatAmt(activeInflow)} against ${formatAmt(currentMonthSpent)} total outflow (${netCashFlow >= 0 ? '+' : ''}${formatAmt(netCashFlow)} net balance).`
        : `Monthly outflow is ${formatAmt(currentMonthSpent)}. Record your monthly income streams to track your savings rate.`,
    metrics: [
      { label: 'Total Inflows', value: `+${formatAmt(activeInflow)}` },
      { label: 'Total Outflows', value: `-${formatAmt(currentMonthSpent)}` },
      { label: 'Net Cash Flow', value: `${netCashFlow >= 0 ? '+' : ''}${formatAmt(netCashFlow)}` },
      { label: 'Savings Rate', value: activeInflow > 0 ? `${savingsRate}%` : 'N/A' },
    ],
    advice:
      activeInflow <= 0
        ? 'Log your salary or income entries to calculate your net cash flow and savings rate.'
        : netCashFlow < 0
          ? 'Spending is currently exceeding income this month. Curtail discretionary expenses to restore positive cash flow.'
          : savingsRate >= 20
            ? 'Outstanding! You are retaining over 20% of your earnings, building strong liquidity.'
            : 'Positive cash flow! Aim to increase your retention rate to 20% or higher.',
  };
}

/** Builds detail modal payload for tri-domain wealth interaction. */
export function buildTriDomainDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  const { activeInflow, currentMonthSpent, totalGoalsCurrent, netCashFlow } = metrics;
  return {
    title: 'Tri-Domain Wealth Interaction',
    icon: 'pie-chart-outline',
    color: c.highlight,
    headline:
      activeInflow > 0
        ? `Wealth allocation: ${Math.round((currentMonthSpent / (activeInflow || 1)) * 100)}% to expenses, with ${formatAmt(totalGoalsCurrent)} protected in chits & savings.`
        : 'Track income, expenses, and savings goals to visualize your tri-domain wealth loop.',
    metrics: [
      { label: 'Earned Inflow', value: formatAmt(activeInflow) },
      { label: 'Outflow Drain', value: formatAmt(currentMonthSpent) },
      { label: 'Stored in Chits & Goals', value: formatAmt(totalGoalsCurrent) },
      { label: 'Net Available Liquidity', value: `${netCashFlow >= 0 ? '+' : ''}${formatAmt(netCashFlow)}` },
    ],
    advice:
      activeInflow <= 0
        ? 'Log consistent inflows to unlock 50/30/20 wealth allocation metrics.'
        : netCashFlow < 0
          ? 'Outflow is depleting your liquidity. Pause discretionary spending to safeguard your chit and savings contributions.'
          : 'Healthy wealth loop: Cash flows smoothly from revenue into protected savings and essential living.',
  };
}

/** Builds detail modal payload for emergency savings runway. */
export function buildEmergencyRunwayDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  const { totalGoalsCurrent, currentMonthSpent, emergencyRunwayMonths } = metrics;
  return {
    title: 'Emergency Savings Runway',
    icon: 'shield-checkmark-outline',
    color: Number(emergencyRunwayMonths) >= 3 ? c.success : c.warning,
    headline:
      totalGoalsCurrent > 0
        ? `Current accumulated reserves (${formatAmt(totalGoalsCurrent)}) can sustain your living expenses for ${emergencyRunwayMonths} months without any new income.`
        : 'Configure savings goals or reserves to calculate your emergency runway.',
    metrics: [
      { label: 'Accumulated Reserves', value: formatAmt(totalGoalsCurrent) },
      { label: 'Monthly Burn Rate', value: formatAmt(currentMonthSpent) },
      { label: 'Emergency Runway', value: `${emergencyRunwayMonths} Months` },
      { label: 'Target 6-Mo Reserve', value: formatAmt(currentMonthSpent * 6) },
    ],
    advice:
      totalGoalsCurrent <= 0
        ? 'Build a dedicated emergency fund goal covering at least 3 to 6 months of expenses for financial resilience.'
        : Number(emergencyRunwayMonths) >= 6
          ? 'Institutional Gold Standard! You have over 6 months of living expenses safely banked.'
          : Number(emergencyRunwayMonths) >= 3
            ? 'Healthy safety cushion! Maintain this baseline while directing surplus cash flow toward investments.'
            : 'Runway is below the recommended 3 months. Prioritize building reserves before increasing discretionary spending.',
  };
}
