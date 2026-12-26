/**
 * @file InsightCards.tsx
 * @description Advanced financial intelligence and algorithmic spend analytics component.
 * Features hierarchical card presentation backed by the 5-Model Production Machine Learning Suite,
 * macroeconomic cash flow analytics, and behavioral governance without synthetic data fabrication.
 */

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from './ThemedText';
import { useAuth } from '../context/AuthContext';
import { Colors } from '../constants/theme';
import { getCurrencySymbol } from '../services/currency';
import { apiRequest } from '../services/api';
import { effectiveMonth, earnedTotal, netSpent, monthKey, kindOf } from '../utils/moneyFlow';
import { parseLocalDate, toLocalDateString } from '../utils/date';
import {
  ExpenseItem,
  BudgetStatus,
  IncomeItem,
  SavingsGoalItem,
  DetailedInsightModalData,
  MlForecastData,
  MlForecastStatus,
  MlAnomalyData,
  BurnoutCandidate,
  InsightCardsProps,
  InsightTab,
} from './insights/types';
import { InsightDetailModal } from './insights/InsightDetailModal';
import { AnimatedTabPanel } from './AnimatedUnderlineTabs';
import { InsightAlertBanner } from './insights/InsightAlertBanner';
import { AiForecastCard } from './insights/AiForecastCard';
import { CashFlowPulseCard } from './insights/CashFlowPulseCard';
import { InsightCard } from './insights/InsightCard';
import { useInsightMlTelemetry } from './insights/useInsightMlTelemetry';
import { computeInsightMetrics } from './insights/computeInsightMetrics';
import { styles } from './insights/insightCardsStyles';

export type {
  ExpenseItem,
  BudgetStatus,
  IncomeItem,
  SavingsGoalItem,
  InsightCardsProps,
};

const EMPTY_EXPENSES: ExpenseItem[] = [];
const EMPTY_BUDGETS: BudgetStatus[] = [];
const EMPTY_INCOMES: IncomeItem[] = [];
const EMPTY_GOALS: SavingsGoalItem[] = [];

/**
 * Intelligent Financial Analytics component.
 */
export const InsightCards: React.FC<InsightCardsProps> = React.memo(({
  expenses = EMPTY_EXPENSES,
  budgets = EMPTY_BUDGETS,
  incomes = EMPTY_INCOMES,
  savingsGoals = EMPTY_GOALS,
  activeTab: controlledTab,
  onTabChange,
}) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);

  const [internalTab, setInternalTab] = useState<InsightTab>('ai');
  const activeTab = controlledTab ?? internalTab;
  const [selectedInsight, setSelectedInsight] = useState<DetailedInsightModalData | null>(null);
  const [showAllHabits, setShowAllHabits] = useState(false);

  const { mlForecast, mlForecastStatus, mlAnomaly, mlAnomalyUnavailable } = useInsightMlTelemetry(expenses);

  const safeExpenses = expenses || EMPTY_EXPENSES;
  const safeBudgets = budgets || EMPTY_BUDGETS;
  const safeIncomes = incomes || EMPTY_INCOMES;
  const safeGoals = savingsGoals || EMPTY_GOALS;

  const currentDayKey = toLocalDateString();
  const now = useMemo(() => parseLocalDate(currentDayKey) ?? new Date(), [currentDayKey]);
  const currentDay = Math.max(now.getDate(), 1);
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = Math.max(0, daysInMonth - currentDay);
  const thisMonthKey = monthKey(now);

  const formatAmt = useCallback((n: number) => {
    if (isStealthMode) return `${currSym}••••••`;
    const val = Number.isNaN(n) ? 0 : Math.round(n);
    return `${currSym}${val.toLocaleString('en-IN')}`;
  }, [currSym, isStealthMode]);

  // ─────────────────────────────────────────────────────────────────────────────
  // 2. Financial Metrics Synthesis
  // ─────────────────────────────────────────────────────────────────────────────
  const metrics = useMemo(
    () => computeInsightMetrics({ safeExpenses, safeBudgets, safeIncomes, safeGoals, currentDay, daysInMonth, thisMonthKey, now }),
    [safeExpenses, safeBudgets, safeIncomes, safeGoals, currentDay, daysInMonth, thisMonthKey, now],
  );

  const {
    currentMonthSpent,
    dailyBurn,
    projectedSpent,
    essentialSpent,
    discretionarySpent,
    discretionaryPct,
    potentialSavings,
    avgWeekendTx,
    avgWeekdayTx,
    weekendMultiplier,
    governanceScore,
    breachedBudgetsCount,
    warningBudgetsCount,
    burnout,
    txCount,
    avgTicketSize,
    txPerDay,
    peak,
    recurringTotal,
    activeInflow,
    netCashFlow,
    savingsRate,
    totalGoalsTarget,
    totalGoalsCurrent,
    totalGoalsRemaining,
    goalsFundingPct,
    monthsToFundGoals,
    recurringChitTotal,
    totalCommittedOverhead,
    commitmentAutonomyRatio,
    salaryInflow,
    otherInflow,
    salarySharePct,
    salaryCoverageRatio,
    emergencyRunwayMonths,
  } = metrics;

  const openDetail = (data: DetailedInsightModalData) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedInsight(data);
  };

  const handleTabChange = (tab: InsightTab) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (controlledTab === undefined) {
      setInternalTab(tab);
    }
    onTabChange?.(tab);
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // Modal Trigger Handlers for Specific Insights
  // ─────────────────────────────────────────────────────────────────────────────

  // Model 5: Spending Forecast
  const openForecastDetail = () => {
    if (mlForecastStatus.isCalibrated && mlForecast) {
      openDetail({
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
      });
    } else {
      openDetail({
        title: 'Model 5: ML Spending Calibration',
        icon: 'hourglass-outline',
        color: c.primary,
        headline: `AI model requires 28 days of transaction history (${mlForecastStatus.daysRecorded} / 28 recorded).`,
        metrics: [
          { label: 'Days Recorded', value: `${mlForecastStatus.daysRecorded} Days` },
          { label: 'Required for Calibration', value: '28 Days' },
          { label: 'Zero-Fabrication Status', value: 'Active' },
          { label: 'Current Pace Baseline', value: `${formatAmt(dailyBurn)}/day` },
        ],
        advice:
          'To ensure absolute financial truth, the AI engine never fabricates synthetic data. Continue logging daily expenses to unlock multi-day predictive trajectories.',
      });
    }
  };

  // Model 4: Isolation Forest Anomaly Scanner
  const openAnomalyDetail = () => {
    const isFlagged = mlAnomaly && mlAnomaly.count > 0;
    openDetail({
      title: 'Model 4: Isolation Forest Anomaly Scanner',
      icon: isFlagged ? 'warning-outline' : 'shield-checkmark-outline',
      color: isFlagged ? c.danger : c.success,
      headline: isFlagged
        ? `Isolation Forest flagged ${mlAnomaly.count} transaction(s) deviating from your typical amount, hour, and day cadence.`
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
    });
  };

  // Burn Velocity
  const openBurnVelocityDetail = () => {
    openDetail({
      title: 'Burn Velocity & Pacing',
      icon: 'speedometer-outline',
      color: c.primary,
      headline: `Your projected month-end outflow is ${formatAmt(projectedSpent)}.`,
      metrics: [
        { label: 'Current Outflow', value: formatAmt(currentMonthSpent) },
        { label: 'Daily Outflow Rate', value: `${formatAmt(dailyBurn)}/day` },
        { label: 'Days Remaining in Month', value: `${daysRemaining} days` },
        { label: 'Projected Total', value: formatAmt(projectedSpent) },
      ],
      advice:
        dailyBurn > 0
          ? `To reduce your month-end projection by 10%, target an average daily spend of ${formatAmt(dailyBurn * 0.9)}.`
          : 'Maintain regular tracking to refine projection accuracy.',
    });
  };

  // Category Depletion Early Warning
  const openBurnoutDetail = () => {
    if (!burnout) return;
    openDetail({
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
    });
  };

  // Cash Flow Pulse
  const openCashFlowDetail = () => {
    openDetail({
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
    });
  };

  // Tri-Domain Flow
  const openTriDomainDetail = () => {
    openDetail({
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
    });
  };

  // Emergency Runway
  const openEmergencyRunwayDetail = () => {
    openDetail({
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
    });
  };

  // Goal Velocity
  const openGoalVelocityDetail = () => {
    openDetail({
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
    });
  };

  // Salary Coverage
  const openSalaryCoverageDetail = () => {
    openDetail({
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
    });
  };

  // Discretionary Load
  const openDiscretionaryDetail = () => {
    openDetail({
      title: 'Discretionary Load & Savings',
      icon: 'wallet-outline',
      color: c.teal,
      headline: `${discretionaryPct}% of your spend was allocated to non-essential lifestyle categories.`,
      metrics: [
        { label: 'Essential Spend', value: formatAmt(essentialSpent) },
        { label: 'Discretionary Spend', value: formatAmt(discretionarySpent) },
        { label: 'Discretionary Ratio', value: `${discretionaryPct}%` },
        { label: 'Potential 15% Cut', value: formatAmt(potentialSavings) },
      ],
      advice: `Trimming just 15% from non-essential spending could retain ${formatAmt(potentialSavings)} in monthly savings.`,
    });
  };

  // Weekend Multiplier
  const openWeekendDetail = () => {
    openDetail({
      title: 'Weekend vs Weekday Spend',
      icon: 'calendar-outline',
      color: c.accent,
      headline: `Weekend spending averages ${weekendMultiplier}x higher per day than weekdays.`,
      metrics: [
        { label: 'Weekend Daily Average', value: formatAmt(avgWeekendTx) },
        { label: 'Weekday Daily Average', value: formatAmt(avgWeekdayTx) },
        { label: 'Weekend Multiplier', value: `${weekendMultiplier}x` },
      ],
      advice:
        Number(weekendMultiplier) > 1.5
          ? 'Weekend activities drive significant cash outflow. Pre-allocating weekend allowances can help stabilize your balance.'
          : 'Your weekend spending is well-balanced with weekday habits.',
    });
  };

  // Budget Health Score
  const openGovernanceDetail = () => {
    openDetail({
      title: 'Budget Health Score',
      icon: 'shield-checkmark-outline',
      color: governanceScore >= 80 ? c.success : governanceScore >= 60 ? c.warning : c.danger,
      headline: `Financial Governance Index: ${governanceScore}/100`,
      metrics: [
        { label: 'Overall Health Index', value: `${governanceScore}%` },
        { label: 'Breached Category Caps', value: `${breachedBudgetsCount}` },
        { label: 'Warning Caps (≥80%)', value: `${warningBudgetsCount}` },
        { label: 'Total Monitored Categories', value: `${safeBudgets.length}` },
      ],
      advice:
        breachedBudgetsCount > 0
          ? `You have ${breachedBudgetsCount} category limit(s) exceeded. Review spending under breached caps immediately.`
          : 'All budgets are within healthy operational thresholds.',
    });
  };

  // Commitment Autonomy Drag
  const openCommitmentDragDetail = () => {
    openDetail({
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
    });
  };

  // Average Ticket Size & Velocity
  const openTicketCadenceDetail = () => {
    openDetail({
      title: 'Average Ticket & Velocity',
      icon: 'pricetag-outline',
      color: c.primary,
      headline: `You average ${formatAmt(avgTicketSize)} per transaction across ${txCount} orders.`,
      metrics: [
        { label: 'Average Ticket Size', value: formatAmt(avgTicketSize) },
        { label: 'Monthly Transactions', value: `${txCount} txs` },
        { label: 'Purchase Cadence', value: `${txPerDay} txs/day` },
      ],
      advice: 'Consolidating smaller purchases into planned shopping intervals helps reduce impulse spend.',
    });
  };

  // Peak Outflow Outlier
  const openPeakOutflowDetail = () => {
    if (!peak) return;
    openDetail({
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
    });
  };

  return (
    <View style={styles.container}>
      {/* 1. TONAL PILL SUB-FILTER (avoids nested double-underline under Dashboard tabs) */}
      <View style={[styles.pillRail, { backgroundColor: c.card }]} accessibilityRole="tablist">
        {(
          [
            { key: 'ai', label: 'AI' },
            { key: 'wealth', label: 'Wealth' },
            { key: 'habits', label: 'Habits' },
            { key: 'all', label: 'All' },
          ] as const
        ).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              activeOpacity={0.78}
              onPress={() => handleTabChange(tab.key)}
              style={[
                styles.pillTab,
                isActive && { backgroundColor: c.cardTotalBg },
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
            >
              <Text
                maxFontSizeMultiplier={1.35}
                style={[
                  styles.pillTabText,
                  { color: isActive ? c.primary : c.textMuted, fontWeight: isActive ? '700' : '500' },
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* 2. STRUCTURED INTELLIGENCE CARDS */}
      <AnimatedTabPanel
        tabKey={activeTab}
        tabIndex={['ai', 'wealth', 'habits', 'all'].indexOf(activeTab)}
        style={styles.cardsContent}
      >
        {/* ── SEGMENT A: AI INTELLIGENCE ────────────────────────────────────── */}
        {(activeTab === 'ai' || activeTab === 'all') && (
          <View style={styles.sectionWrap}>
            {activeTab === 'all' && (
              <View style={styles.sectionHeaderRow}>
                <Text display style={[styles.sectionHeading, { color: c.text }]}>AI Intelligence</Text>
              </View>
            )}

            {/* Contextual AI Anomaly Alert Banner (Isolation Forest) */}
            <InsightAlertBanner
              anomaly={mlAnomaly}
              burnout={null}
              formatAmt={formatAmt}
              onPressAnomaly={openAnomalyDetail}
              onPressBurnout={openBurnoutDetail}
              colors={c}
              alertType="anomaly"
              mlUnavailable={mlAnomalyUnavailable}
            />

            {/* Hero AI Spend Forecast */}
            <AiForecastCard
              forecast={mlForecast}
              status={mlForecastStatus}
              formatAmt={formatAmt}
              onPress={openForecastDetail}
              colors={c}
            />

            {/* ML Anomaly Scanner (hidden when the anomaly alert banner above is already active) */}
            {!(mlAnomaly && mlAnomaly.count > 0) && (
              <InsightCard
                title="ML Anomaly Scanner"
                tag={mlAnomalyUnavailable ? 'Offline' : 'Verified'}
                icon={mlAnomalyUnavailable ? 'cloud-offline-outline' : 'shield-checkmark-outline'}
                iconColor={mlAnomalyUnavailable ? c.textMuted : c.success}
                primaryVal={mlAnomalyUnavailable ? 'Unavailable' : '0 Outliers'}
                primaryValColor={mlAnomalyUnavailable ? c.textMuted : c.success}
                subText={
                  mlAnomalyUnavailable
                    ? 'ML inference service is unreachable right now'
                    : 'Temporal patterns nominal'
                }
                onPress={openAnomalyDetail}
                fullWidth
                colors={c}
              />
            )}
          </View>
        )}

        {/* ── SEGMENT B: CASH FLOW & WEALTH ─────────────────────────────────── */}
        {(activeTab === 'wealth' || activeTab === 'all') && (
          <View style={styles.sectionWrap}>
            {activeTab === 'all' && (
              <View style={styles.sectionHeaderRow}>
                <Text display style={[styles.sectionHeading, { color: c.text }]}>Cash Flow &amp; Wealth</Text>
              </View>
            )}

            {/* Hero Cash Flow Pulse Card */}
            <CashFlowPulseCard
              activeInflow={activeInflow}
              currentMonthSpent={currentMonthSpent}
              netCashFlow={netCashFlow}
              savingsRate={savingsRate}
              formatAmt={formatAmt}
              onPress={openCashFlowDetail}
              colors={c}
            />

            <View style={styles.grid}>
              {/* Tri-Domain Flow Card */}
              <InsightCard
                title="Tri-Domain Flow"
                tag="Wealth Loop"
                icon="pie-chart-outline"
                iconColor={c.highlight}
                primaryVal={
                  activeInflow > 0
                    ? (savingsRate >= 0 ? `${savingsRate}% saved` : `${Math.abs(savingsRate)}% deficit`)
                    : (currentMonthSpent > 0 ? `-${formatAmt(currentMonthSpent)}` : 'Balanced')
                }
                primaryValColor={c.highlight}
                subText={`Chits/Goals: ${formatAmt(totalGoalsCurrent)}`}
                onPress={openTriDomainDetail}
                colors={c}
              />

              {/* Emergency Runway Card */}
              <InsightCard
                title="Emergency Runway"
                tag="Resilience"
                icon="shield-checkmark-outline"
                iconColor={Number(emergencyRunwayMonths) >= 3 ? c.success : c.warning}
                primaryVal={`${emergencyRunwayMonths} Mo`}
                primaryValColor={Number(emergencyRunwayMonths) >= 3 ? c.success : c.warning}
                subText={`Reserves: ${formatAmt(totalGoalsCurrent)}`}
                onPress={openEmergencyRunwayDetail}
                colors={c}
              />

              {/* Goal Velocity Card */}
              <InsightCard
                title="Goal Velocity"
                tag="Milestones"
                icon="flag-outline"
                iconColor={c.warning}
                primaryVal={
                  safeGoals.length > 0
                    ? (monthsToFundGoals ? `~${monthsToFundGoals} mo` : `${goalsFundingPct}%`)
                    : '0 Goals'
                }
                primaryValColor={c.warning}
                subText={
                  safeGoals.length > 0
                    ? `Saved: ${goalsFundingPct}% of target`
                    : 'Set target to track velocity'
                }
                onPress={openGoalVelocityDetail}
                colors={c}
              />

              {/* Salary Living Coverage */}
              <InsightCard
                title="Salary Coverage"
                tag="Income Intel"
                icon="cash-outline"
                iconColor={salaryCoverageRatio >= 100 ? c.success : c.warning}
                primaryVal={activeInflow > 0 ? `${salaryCoverageRatio}%` : 'N/A'}
                primaryValColor={salaryCoverageRatio >= 100 ? c.success : c.warning}
                subText={`Salary: ${formatAmt(salaryInflow)}`}
                onPress={openSalaryCoverageDetail}
                colors={c}
              />
            </View>
          </View>
        )}

        {/* ── SEGMENT C: SPENDING HABITS & GOVERNANCE ──────────────────────── */}
        {(activeTab === 'habits' || activeTab === 'all') && (
          <View style={styles.sectionWrap}>
            {activeTab === 'all' && (
              <View style={styles.sectionHeaderRow}>
                <Text display style={[styles.sectionHeading, { color: c.text }]}>Habits &amp; Governance</Text>
              </View>
            )}

            {/* Contextual Budget Cap Depletion Alert Banner */}
            <InsightAlertBanner
              anomaly={null}
              burnout={burnout}
              formatAmt={formatAmt}
              onPressAnomaly={openAnomalyDetail}
              onPressBurnout={openBurnoutDetail}
              colors={c}
              alertType="burnout"
            />

            <View style={styles.grid}>
              {/* Burn Velocity */}
              <InsightCard
                title="Burn Velocity"
                tag="Pacing"
                icon="speedometer-outline"
                iconColor={c.primary}
                primaryVal={`${formatAmt(dailyBurn)}/d`}
                subText={`Est. Month: ${formatAmt(projectedSpent)}`}
                onPress={openBurnVelocityDetail}
                colors={c}
              />

              {/* Cap Depletion Watch */}
              <InsightCard
                title="Cap Depletion"
                tag={burnout ? 'Early Warning' : 'Depletion'}
                icon={burnout ? 'flame-outline' : 'shield-checkmark-outline'}
                iconColor={burnout ? c.danger : c.success}
                primaryVal={burnout ? `${burnout.daysRemainingUntilDepletion}d left` : 'Nominal'}
                primaryValColor={burnout ? c.danger : c.success}
                subText={burnout ? `${burnout.categoryName} at risk` : 'All caps within target'}
                onPress={
                  burnout
                    ? openBurnoutDetail
                    : () =>
                        openDetail({
                          title: 'Category Depletion Status',
                          icon: 'shield-checkmark-outline',
                          color: c.success,
                          headline: 'All category budget caps are currently within healthy limits.',
                          metrics: [
                            { label: 'Monitored Categories', value: `${safeBudgets.length}` },
                            { label: 'Exhaustion Risk', value: '0 Categories' },
                          ],
                          advice:
                            'Continue logging daily expenses to receive advance burnout warnings if spend accelerates.',
                        })
                }
                colors={c}
              />

              {/* Budget Governance Health Score */}
              <InsightCard
                title="Budget Health"
                tag="Governance"
                icon="shield-checkmark-outline"
                iconColor={governanceScore >= 80 ? c.success : governanceScore >= 60 ? c.warning : c.danger}
                primaryVal={safeExpenses.length === 0 && safeBudgets.length === 0 ? '--%' : `${governanceScore}%`}
                primaryValColor={
                  safeExpenses.length === 0 && safeBudgets.length === 0
                    ? c.textMuted
                    : governanceScore >= 80
                    ? c.success
                    : governanceScore >= 60
                    ? c.warning
                    : c.danger
                }
                subText={
                  breachedBudgetsCount > 0
                    ? `${breachedBudgetsCount} caps breached`
                    : warningBudgetsCount > 0
                    ? `${warningBudgetsCount} near limit`
                    : '100% on track'
                }
                onPress={openGovernanceDetail}
                colors={c}
              />

              {/* Discretionary Load & Potential Savings */}
              <InsightCard
                title="Discretionary Load"
                tag="Savings"
                icon="wallet-outline"
                iconColor={c.teal}
                primaryVal={`${discretionaryPct}%`}
                primaryValColor={c.text}
                subText={`Trim 15% save: +${formatAmt(potentialSavings)}`}
                onPress={openDiscretionaryDetail}
                colors={c}
              />

{showAllHabits && (
                <>
              {/* Weekend Multiplier Card */}
              <InsightCard
                title="Weekend Multiplier"
                tag="Habits"
                icon="calendar-outline"
                iconColor={c.warning}
                primaryVal={`${weekendMultiplier}x`}
                primaryValColor={c.text}
                subText={`Avg Wknd: ${formatAmt(avgWeekendTx)}/d`}
                onPress={openWeekendDetail}
                colors={c}
              />

              {/* Commitment Autonomy Drag */}
              <InsightCard
                title="Commitment Drag"
                tag="Autonomy"
                icon="lock-closed-outline"
                iconColor={commitmentAutonomyRatio > 50 ? c.danger : c.highlight}
                primaryVal={`${commitmentAutonomyRatio}%`}
                primaryValColor={commitmentAutonomyRatio > 50 ? c.danger : c.highlight}
                subText={`Locked: ${formatAmt(totalCommittedOverhead)}/mo`}
                onPress={openCommitmentDragDetail}
                colors={c}
              />

              {/* Average Ticket Size & Velocity */}
              <InsightCard
                title="Avg Ticket Size"
                tag="Velocity"
                icon="pricetag-outline"
                iconColor={c.primary}
                primaryVal={formatAmt(avgTicketSize)}
                subText={`${txPerDay} txs/day`}
                onPress={openTicketCadenceDetail}
                colors={c}
              />

              {/* Peak Outflow Outlier */}
              <InsightCard
                title="Peak Outflow"
                tag="Outlier"
                icon="trending-up-outline"
                iconColor={c.warning}
                primaryVal={peak ? formatAmt(peak.amount) : formatAmt(0)}
                primaryValColor={c.warning}
                subText={peak ? (peak.description || 'Transaction') : 'No expenses logged'}
                onPress={openPeakOutflowDetail}
                colors={c}
              />
                </>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setShowAllHabits((prev) => !prev)}
              activeOpacity={0.75}
              style={[styles.moreToggleBtn, { backgroundColor: c.card }]}
              accessibilityRole="button"
            >
              <Text style={[styles.moreToggleText, { color: c.textMuted }]}>
                {showAllHabits ? 'Show fewer habit metrics' : 'Show 4 more habit metrics'}
              </Text>
              <Ionicons
                name={showAllHabits ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={c.textMuted}
              />
            </TouchableOpacity>
          </View>
        )}
      </AnimatedTabPanel>

      {/* 3. DETAIL MODAL SHEET */}
      <InsightDetailModal
        insight={selectedInsight}
        onClose={() => setSelectedInsight(null)}
        colors={c}
      />
    </View>
  );
});

InsightCards.displayName = 'InsightCards';
