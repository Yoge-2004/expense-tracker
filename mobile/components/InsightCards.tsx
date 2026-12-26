/**
 * @file InsightCards.tsx
 * @description Financial intelligence and algorithmic spend analytics component presenting
 * the 5-Model ML suite, cash flow metrics, and behavioral governance cards.
 */

import React, { useState, useMemo, useCallback } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from './ThemedText';
import { useAuth } from '../context/AuthContext';
import { Colors } from '../constants/theme';
import { getCurrencySymbol } from '../services/currency';
import { monthKey } from '../utils/moneyFlow';
import { parseLocalDate, toLocalDateString } from '../utils/date';
import {
  ExpenseItem,
  BudgetStatus,
  IncomeItem,
  SavingsGoalItem,
  DetailedInsightModalData,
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
import {
  buildAnomalyDetail,
  buildBurnoutDetail,
  buildBurnVelocityDetail,
  buildCashFlowDetail,
  buildCommitmentDragDetail,
  buildDiscretionaryDetail,
  buildEmergencyRunwayDetail,
  buildForecastDetail,
  buildGoalVelocityDetail,
  buildGovernanceDetail,
  buildPeakOutflowDetail,
  buildSalaryCoverageDetail,
  buildTicketCadenceDetail,
  buildTriDomainDetail,
  buildWeekendDetail,
  type InsightDetailContext,
} from './insights/insightDetailBuilders';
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

const INSIGHT_TABS = [
  { key: 'ai', label: 'AI' },
  { key: 'wealth', label: 'Wealth' },
  { key: 'habits', label: 'Habits' },
  { key: 'all', label: 'All' },
] as const;

/** Intelligent Financial Analytics component. */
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

  const metrics = useMemo(
    () => computeInsightMetrics({ safeExpenses, safeBudgets, safeIncomes, safeGoals, currentDay, daysInMonth, thisMonthKey, now }),
    [safeExpenses, safeBudgets, safeIncomes, safeGoals, currentDay, daysInMonth, thisMonthKey, now],
  );

  const {
    currentMonthSpent,
    dailyBurn,
    projectedSpent,
    discretionaryPct,
    potentialSavings,
    avgWeekendTx,
    weekendMultiplier,
    governanceScore,
    breachedBudgetsCount,
    warningBudgetsCount,
    burnout,
    avgTicketSize,
    txPerDay,
    peak,
    activeInflow,
    netCashFlow,
    savingsRate,
    totalGoalsCurrent,
    goalsFundingPct,
    monthsToFundGoals,
    totalCommittedOverhead,
    commitmentAutonomyRatio,
    salaryInflow,
    salaryCoverageRatio,
    emergencyRunwayMonths,
  } = metrics;

  const openDetail = (data: DetailedInsightModalData | null) => {
    if (!data) return;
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

  const detailCtx: InsightDetailContext = {
    colors: c,
    metrics,
    mlForecast,
    mlForecastStatus,
    mlAnomaly,
    daysRemaining,
    monitoredBudgetsCount: safeBudgets.length,
    formatAmt,
  };

  return (
    <View style={styles.container}>
      <View style={[styles.pillRail, { backgroundColor: c.card }]} accessibilityRole="tablist">
        {INSIGHT_TABS.map((tab) => {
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

      <AnimatedTabPanel
        tabKey={activeTab}
        tabIndex={['ai', 'wealth', 'habits', 'all'].indexOf(activeTab)}
        style={styles.cardsContent}
      >
        {(activeTab === 'ai' || activeTab === 'all') && (
          <View style={styles.sectionWrap}>
            {activeTab === 'all' && (
              <View style={styles.sectionHeaderRow}>
                <Text display style={[styles.sectionHeading, { color: c.text }]}>AI Intelligence</Text>
              </View>
            )}

            <InsightAlertBanner
              anomaly={mlAnomaly}
              burnout={null}
              formatAmt={formatAmt}
              onPressAnomaly={() => openDetail(buildAnomalyDetail(detailCtx))}
              onPressBurnout={() => openDetail(buildBurnoutDetail(detailCtx))}
              colors={c}
              alertType="anomaly"
              mlUnavailable={mlAnomalyUnavailable}
            />

            <AiForecastCard
              forecast={mlForecast}
              status={mlForecastStatus}
              formatAmt={formatAmt}
              onPress={() => openDetail(buildForecastDetail(detailCtx))}
              colors={c}
            />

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
                onPress={() => openDetail(buildAnomalyDetail(detailCtx))}
                fullWidth
                colors={c}
              />
            )}
          </View>
        )}

        {(activeTab === 'wealth' || activeTab === 'all') && (
          <View style={styles.sectionWrap}>
            {activeTab === 'all' && (
              <View style={styles.sectionHeaderRow}>
                <Text display style={[styles.sectionHeading, { color: c.text }]}>Cash Flow &amp; Wealth</Text>
              </View>
            )}

            <CashFlowPulseCard
              activeInflow={activeInflow}
              currentMonthSpent={currentMonthSpent}
              netCashFlow={netCashFlow}
              savingsRate={savingsRate}
              formatAmt={formatAmt}
              onPress={() => openDetail(buildCashFlowDetail(detailCtx))}
              colors={c}
            />

            <View style={styles.grid}>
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
                onPress={() => openDetail(buildTriDomainDetail(detailCtx))}
                colors={c}
              />

              <InsightCard
                title="Emergency Runway"
                tag="Resilience"
                icon="shield-checkmark-outline"
                iconColor={Number(emergencyRunwayMonths) >= 3 ? c.success : c.warning}
                primaryVal={`${emergencyRunwayMonths} Mo`}
                primaryValColor={Number(emergencyRunwayMonths) >= 3 ? c.success : c.warning}
                subText={`Reserves: ${formatAmt(totalGoalsCurrent)}`}
                onPress={() => openDetail(buildEmergencyRunwayDetail(detailCtx))}
                colors={c}
              />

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
                onPress={() => openDetail(buildGoalVelocityDetail(detailCtx))}
                colors={c}
              />

              <InsightCard
                title="Salary Coverage"
                tag="Income Intel"
                icon="cash-outline"
                iconColor={salaryCoverageRatio >= 100 ? c.success : c.warning}
                primaryVal={activeInflow > 0 ? `${salaryCoverageRatio}%` : 'N/A'}
                primaryValColor={salaryCoverageRatio >= 100 ? c.success : c.warning}
                subText={`Salary: ${formatAmt(salaryInflow)}`}
                onPress={() => openDetail(buildSalaryCoverageDetail(detailCtx))}
                colors={c}
              />
            </View>
          </View>
        )}

        {(activeTab === 'habits' || activeTab === 'all') && (
          <View style={styles.sectionWrap}>
            {activeTab === 'all' && (
              <View style={styles.sectionHeaderRow}>
                <Text display style={[styles.sectionHeading, { color: c.text }]}>Habits &amp; Governance</Text>
              </View>
            )}

            <InsightAlertBanner
              anomaly={null}
              burnout={burnout}
              formatAmt={formatAmt}
              onPressAnomaly={() => openDetail(buildAnomalyDetail(detailCtx))}
              onPressBurnout={() => openDetail(buildBurnoutDetail(detailCtx))}
              colors={c}
              alertType="burnout"
            />

            <View style={styles.grid}>
              <InsightCard
                title="Burn Velocity"
                tag="Pacing"
                icon="speedometer-outline"
                iconColor={c.primary}
                primaryVal={`${formatAmt(dailyBurn)}/d`}
                subText={`Est. Month: ${formatAmt(projectedSpent)}`}
                onPress={() => openDetail(buildBurnVelocityDetail(detailCtx))}
                colors={c}
              />

              <InsightCard
                title="Cap Depletion"
                tag={burnout ? 'Early Warning' : 'Depletion'}
                icon={burnout ? 'flame-outline' : 'shield-checkmark-outline'}
                iconColor={burnout ? c.danger : c.success}
                primaryVal={burnout ? `${burnout.daysRemainingUntilDepletion}d left` : 'Nominal'}
                primaryValColor={burnout ? c.danger : c.success}
                subText={burnout ? `${burnout.categoryName} at risk` : 'All caps within target'}
                onPress={() => openDetail(buildBurnoutDetail(detailCtx))}
                colors={c}
              />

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
                onPress={() => openDetail(buildGovernanceDetail(detailCtx))}
                colors={c}
              />

              <InsightCard
                title="Discretionary Load"
                tag="Savings"
                icon="wallet-outline"
                iconColor={c.teal}
                primaryVal={`${discretionaryPct}%`}
                primaryValColor={c.text}
                subText={`Trim 15% save: +${formatAmt(potentialSavings)}`}
                onPress={() => openDetail(buildDiscretionaryDetail(detailCtx))}
                colors={c}
              />

              {showAllHabits && (
                <>
                  <InsightCard
                    title="Weekend Multiplier"
                    tag="Habits"
                    icon="calendar-outline"
                    iconColor={c.warning}
                    primaryVal={`${weekendMultiplier}x`}
                    primaryValColor={c.text}
                    subText={`Avg Wknd: ${formatAmt(avgWeekendTx)}/d`}
                    onPress={() => openDetail(buildWeekendDetail(detailCtx))}
                    colors={c}
                  />

                  <InsightCard
                    title="Commitment Drag"
                    tag="Autonomy"
                    icon="lock-closed-outline"
                    iconColor={commitmentAutonomyRatio > 50 ? c.danger : c.highlight}
                    primaryVal={`${commitmentAutonomyRatio}%`}
                    primaryValColor={commitmentAutonomyRatio > 50 ? c.danger : c.highlight}
                    subText={`Locked: ${formatAmt(totalCommittedOverhead)}/mo`}
                    onPress={() => openDetail(buildCommitmentDragDetail(detailCtx))}
                    colors={c}
                  />

                  <InsightCard
                    title="Avg Ticket Size"
                    tag="Velocity"
                    icon="pricetag-outline"
                    iconColor={c.primary}
                    primaryVal={formatAmt(avgTicketSize)}
                    subText={`${txPerDay} txs/day`}
                    onPress={() => openDetail(buildTicketCadenceDetail(detailCtx))}
                    colors={c}
                  />

                  <InsightCard
                    title="Peak Outflow"
                    tag="Outlier"
                    icon="trending-up-outline"
                    iconColor={c.warning}
                    primaryVal={peak ? formatAmt(peak.amount) : formatAmt(0)}
                    primaryValColor={c.warning}
                    subText={peak ? (peak.description || 'Transaction') : 'No expenses logged'}
                    onPress={() => openDetail(buildPeakOutflowDetail(detailCtx))}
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

      <InsightDetailModal
        insight={selectedInsight}
        onClose={() => setSelectedInsight(null)}
        colors={c}
      />
    </View>
  );
});

InsightCards.displayName = 'InsightCards';
