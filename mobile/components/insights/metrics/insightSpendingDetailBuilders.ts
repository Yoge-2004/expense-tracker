/**
 * @file insightSpendingDetailBuilders.ts
 * @description Modal payload builders for spending habits, salary coverage, governance,
 * recurring commitment drag, ticket cadence, and peak outlier drill-down sheets (SRP).
 */

import { type InsightDetailContext } from './insightDetailBuilders';
import { type DetailedInsightModalData } from './types';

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
