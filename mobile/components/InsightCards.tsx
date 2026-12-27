/**
 * @file InsightCards.tsx
 * @description Financial intelligence and algorithmic spend analytics component presenting
 * the 5-Model ML suite, cash flow metrics, and behavioral governance cards.
 */
import React, { useState, useMemo, useCallback } from 'react';
import { View, TouchableOpacity } from 'react-native';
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
import { InsightCard } from './insights/InsightCard';
import { InsightWealthSection } from './insights/InsightWealthSection';
import { InsightHabitsSection } from './insights/InsightHabitsSection';
import { useInsightMlTelemetry } from './insights/useInsightMlTelemetry';
import { computeInsightMetrics } from './insights/computeInsightMetrics';
import {
  buildAnomalyDetail,
  buildBurnoutDetail,
  buildForecastDetail,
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
              style={[styles.pillTab, isActive && { backgroundColor: c.cardTotalBg }]}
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
          <InsightWealthSection
            showHeading={activeTab === 'all'}
            colors={c}
            detailCtx={detailCtx}
            safeGoals={safeGoals}
            formatAmt={formatAmt}
            onOpenDetail={openDetail}
          />
        )}

        {(activeTab === 'habits' || activeTab === 'all') && (
          <InsightHabitsSection
            showHeading={activeTab === 'all'}
            showAllHabits={showAllHabits}
            onToggleShowAll={() => setShowAllHabits((prev) => !prev)}
            colors={c}
            detailCtx={detailCtx}
            safeExpenses={safeExpenses}
            safeBudgets={safeBudgets}
            formatAmt={formatAmt}
            onOpenDetail={openDetail}
          />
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
