/**
 * @file insightDetailBuilders.ts
 * @description Pure modal-payload builders for every InsightCards drill-down sheet.
 */

import { type ThemeColors } from '../../constants/theme';
import { type computeInsightMetrics } from './computeInsightMetrics';
import {
  type DetailedInsightModalData,
  type MlAnomalyData,
  type MlForecastData,
  type MlForecastStatus,
} from './types';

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

/** Builds detail modal payload for goal funding velocity. */
export function buildGoalVelocityDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  const {
    monthsToFundGoals,
    netCashFlow,
    goalsFundingPct,
    totalGoalsCurrent,
    totalGoalsTarget,
    totalGoalsRemaining,
  } = metrics;
  return {
    title: 'Goal Funding Velocity',
    icon: 'flag-outline',
    color: c.warning,
    headline:
      monthsToFundGoals
        ? `At current monthly surplus (+${formatAmt(netCashFlow)}/mo), remaining goals will be fully funded in ~${monthsToFundGoals} month${monthsToFundGoals === 1 ? '' : 's'}.`
        : `${goalsFundingPct}% of total savings milestone target achieved (${formatAmt(totalGoalsCurrent)} of ${formatAmt(totalGoalsTarget)}).`,
    metrics: [
      { label: 'Milestones Target', value: formatAmt(totalGoalsTarget) },
      { label: 'Current Accumulation', value: formatAmt(totalGoalsCurrent) },
      { label: 'Remaining Capital Needed', value: formatAmt(totalGoalsRemaining) },
      { label: 'Estimated Completion', value: monthsToFundGoals ? `~${monthsToFundGoals} Months` : 'N/A' },
    ],
    advice:
      monthsToFundGoals
        ? 'Maintaining your current surplus pace guarantees timely realization of target milestones without straining operational liquidity.'
        : netCashFlow <= 0
          ? 'Achieving positive monthly cash flow is required to accurately model goal milestone completion timelines.'
          : 'All savings targets are currently fully funded! Time to set new financial horizons.',
  };
}

/** Builds detail modal payload for income streams and salary coverage ratio. */
export function buildSalaryCoverageDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  const { activeInflow, salarySharePct, salaryInflow, otherInflow, currentMonthSpent, salaryCoverageRatio } = metrics;
  return {
    title: 'Income Streams & Salary Coverage',
    icon: 'cash-outline',
    color: salaryCoverageRatio >= 100 ? c.success : c.warning,
    headline:
      activeInflow > 0
        ? `Base salary provides ${salarySharePct}% of total inflows (${formatAmt(salaryInflow)}), covering ${salaryCoverageRatio}% of your monthly living expenses.`
        : 'Log salary and secondary income streams to model income stability and coverage ratios.',
    metrics: [
      { label: 'Base Salary', value: formatAmt(salaryInflow) },
      { label: 'Other Inflows', value: formatAmt(otherInflow) },
      { label: 'Monthly Expenses', value: formatAmt(currentMonthSpent) },
      { label: 'Salary Coverage Ratio', value: `${salaryCoverageRatio}%` },
    ],
    advice:
      activeInflow <= 0
        ? 'Log your salary and secondary earnings to analyze your income stability and safety margins.'
        : salaryCoverageRatio >= 100
          ? 'Excellent! Your base salary alone covers 100% of all monthly expenses, allowing bonus/other income to go straight to savings.'
          : 'Your monthly expenses currently exceed base salary. You depend on irregular or secondary inflows to balance the budget.',
  };
}

/** Builds detail modal payload for discretionary spend ratio and 15% savings opportunity. */
export function buildDiscretionaryDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  return {
    title: 'Discretionary Load & Savings',
    icon: 'wallet-outline',
    color: c.teal,
    headline: `${metrics.discretionaryPct}% of your spend was allocated to non-essential lifestyle categories.`,
    metrics: [
      { label: 'Essential Spend', value: formatAmt(metrics.essentialSpent) },
      { label: 'Discretionary Spend', value: formatAmt(metrics.discretionarySpent) },
      { label: 'Discretionary Ratio', value: `${metrics.discretionaryPct}%` },
      { label: 'Potential 15% Cut', value: formatAmt(metrics.potentialSavings) },
    ],
    advice: `Trimming just 15% from non-essential spending could retain ${formatAmt(metrics.potentialSavings)} in monthly savings.`,
  };
}

/** Builds detail modal payload for weekend vs weekday spending cadence. */
export function buildWeekendDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  return {
    title: 'Weekend vs Weekday Spend',
    icon: 'calendar-outline',
    color: c.accent,
    headline: `Weekend spending averages ${metrics.weekendMultiplier}x higher per day than weekdays.`,
    metrics: [
      { label: 'Weekend Daily Average', value: formatAmt(metrics.avgWeekendTx) },
      { label: 'Weekday Daily Average', value: formatAmt(metrics.avgWeekdayTx) },
      { label: 'Weekend Multiplier', value: `${metrics.weekendMultiplier}x` },
    ],
    advice:
      Number(metrics.weekendMultiplier) > 1.5
        ? 'Weekend activities drive significant cash outflow. Pre-allocating weekend allowances can help stabilize your balance.'
        : 'Your weekend spending is well-balanced with weekday habits.',
  };
}

/** Builds detail modal payload for budget governance health score. */
export function buildGovernanceDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, monitoredBudgetsCount } = ctx;
  const { governanceScore, breachedBudgetsCount, warningBudgetsCount } = metrics;
  return {
    title: 'Budget Health Score',
    icon: 'shield-checkmark-outline',
    color: governanceScore >= 80 ? c.success : governanceScore >= 60 ? c.warning : c.danger,
    headline: `Financial Governance Index: ${governanceScore}/100`,
    metrics: [
      { label: 'Overall Health Index', value: `${governanceScore}%` },
      { label: 'Breached Category Caps', value: `${breachedBudgetsCount}` },
      { label: 'Warning Caps (≥80%)', value: `${warningBudgetsCount}` },
      { label: 'Total Monitored Categories', value: `${monitoredBudgetsCount}` },
    ],
    advice:
      breachedBudgetsCount > 0
        ? `You have ${breachedBudgetsCount} category limit(s) exceeded. Review spending under breached caps immediately.`
        : 'All budgets are within healthy operational thresholds.',
  };
}

/** Builds detail modal payload for fixed recurring commitment drag. */
export function buildCommitmentDragDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  const {
    activeInflow,
    commitmentAutonomyRatio,
    totalCommittedOverhead,
    recurringTotal,
    recurringChitTotal,
  } = metrics;
  return {
    title: 'Commitment Autonomy Drag',
    icon: 'lock-closed-outline',
    color: commitmentAutonomyRatio > 50 ? c.danger : c.highlight,
    headline:
      activeInflow > 0
        ? `Fixed recurring commitments (subscriptions + chits/RDs) lock up ${commitmentAutonomyRatio}% of your monthly inflow (${formatAmt(totalCommittedOverhead)}/mo).`
        : `You have ${formatAmt(totalCommittedOverhead)}/mo committed to recurring subscriptions and chit/RD installments.`,
    metrics: [
      { label: 'Subscriptions Burn', value: `${formatAmt(recurringTotal)}/mo` },
      { label: 'Chits & RD Installments', value: `${formatAmt(recurringChitTotal)}/mo` },
      { label: 'Total Committed Run-rate', value: `${formatAmt(totalCommittedOverhead)}/mo` },
      { label: 'Income Autonomy Drag', value: `${commitmentAutonomyRatio}%` },
    ],
    advice:
      commitmentAutonomyRatio > 50
        ? 'Caution: Over 50% of your earnings is committed before discretionary spending begins. Audit non-essential subscriptions.'
        : 'Excellent: Your recurring commitments leave ample flexibility for discretionary choices and emergency buffers.',
  };
}

/** Builds detail modal payload for average ticket size and transaction velocity. */
export function buildTicketCadenceDetail(ctx: InsightDetailContext): DetailedInsightModalData {
  const { colors: c, metrics, formatAmt } = ctx;
  return {
    title: 'Average Ticket & Velocity',
    icon: 'pricetag-outline',
    color: c.primary,
    headline: `You average ${formatAmt(metrics.avgTicketSize)} per transaction across ${metrics.txCount} orders.`,
    metrics: [
      { label: 'Average Ticket Size', value: formatAmt(metrics.avgTicketSize) },
      { label: 'Monthly Transactions', value: `${metrics.txCount} txs` },
      { label: 'Purchase Cadence', value: `${metrics.txPerDay} txs/day` },
    ],
    advice: 'Consolidating smaller purchases into planned shopping intervals helps reduce impulse spend.',
  };
}

/** Builds detail modal payload for the largest single monthly outflow outlier. */
export function buildPeakOutflowDetail(ctx: InsightDetailContext): DetailedInsightModalData | null {
  const { colors: c, metrics, formatAmt } = ctx;
  const { peak, currentMonthSpent } = metrics;
  if (!peak) return null;
  return {
    title: 'Peak Expense Outlier',
    icon: 'trending-up-outline',
    color: c.warning,
    headline: `Largest single outflow this month: ${formatAmt(peak.amount)} (${peak.description}).`,
    metrics: [
      { label: 'Peak Amount', value: formatAmt(peak.amount) },
      { label: 'Category', value: peak.categoryName || 'General' },
      { label: 'Date', value: peak.expenseDate || '-' },
      {
        label: 'Share of Monthly Spend',
        value:
          currentMonthSpent > 0
            ? `${Math.round((Number(peak.amount || 0) / currentMonthSpent) * 100)}%`
            : '0%',
      },
    ],
    advice:
      'Large isolated expenses disproportionately impact monthly runway. Plan and set sinking funds for upcoming big purchases.',
  };
}
