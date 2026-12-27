/**
 * @file DashboardAnalyticsTab.tsx
 * @description Visual Analytics & Insights tab panel for the primary dashboard.
 * Encapsulates InsightCards and responsive chart layout inside an ErrorBoundary (SRP).
 */

import React, { startTransition, type ComponentProps } from 'react';
import { View } from 'react-native';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { StaggeredView } from '../../primitives/StaggeredView';
import { ErrorBoundary } from '../../ErrorBoundary';
import { InsightCards } from '../../insights/InsightCards';
import type { InsightTab } from '../../insights/metrics/types';
import {
  CategoryDonutChart,
  SpendTrendChart,
  RecurringSplitChart,
  DayOfWeekChart,
  BudgetVsActualChart,
} from '../../charts/FinancialCharts';
import { dashboardStyles as styles } from '../dashboardStyles';
import type { ThemeColors } from '../../../constants/theme';

type InsightProps = ComponentProps<typeof InsightCards>;
type BudgetChartProps = ComponentProps<typeof BudgetVsActualChart>;

interface DashboardAnalyticsTabProps {
  colors: ThemeColors;
  expenses: InsightProps['expenses'];
  budgets: BudgetChartProps['budgets'];
  incomes: InsightProps['incomes'];
  savingsGoals: InsightProps['savingsGoals'];
  analyticsTab: InsightTab;
  onSelectAnalyticsTab: (tab: InsightTab) => void;
  isAtLeastExpanded: boolean;
  onEditBudget: BudgetChartProps['onEditBudget'];
  onDeleteBudget: BudgetChartProps['onDeleteBudget'];
}

/** Analytics segment view displaying AI insights and responsive financial charts. */
export function DashboardAnalyticsTab({
  colors: c,
  expenses,
  budgets,
  incomes,
  savingsGoals,
  analyticsTab,
  onSelectAnalyticsTab,
  isAtLeastExpanded,
  onEditBudget,
  onDeleteBudget,
}: DashboardAnalyticsTabProps) {
  const sectionTitle =
    analyticsTab === 'wealth'
      ? 'Category allocation'
      : analyticsTab === 'habits'
        ? 'Breakdown & budgets'
        : 'Charts & breakdown';

  return (
    <ErrorBoundary compact sectionName="analytics charts" colors={c}>
      <InsightCards
        expenses={expenses}
        budgets={budgets}
        incomes={incomes}
        savingsGoals={savingsGoals}
        activeTab={analyticsTab}
        onTabChange={(next) => startTransition(() => onSelectAnalyticsTab(next))}
      />

      {analyticsTab !== 'ai' && (
        <StaggeredView delay={60} direction="up">
          <View style={[styles.sectionHeader, { marginTop: 4, marginBottom: 12 }]}>
            <Text display style={[styles.sectionTitle, { color: c.text, fontSize: 20 }]}>
              {sectionTitle}
            </Text>
          </View>
        </StaggeredView>
      )}

      {analyticsTab === 'all' && isAtLeastExpanded ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <StaggeredView delay={100} direction="up">
              <CategoryDonutChart expenses={expenses} />
            </StaggeredView>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <StaggeredView delay={120} direction="up">
              <SpendTrendChart expenses={expenses} />
            </StaggeredView>
          </View>
        </View>
      ) : (
        <>
          {(analyticsTab === 'wealth' || analyticsTab === 'all') && (
            <StaggeredView delay={100} direction="up">
              <CategoryDonutChart expenses={expenses} />
            </StaggeredView>
          )}

          {(analyticsTab === 'ai' || analyticsTab === 'all') && (
            <StaggeredView delay={120} direction="up">
              <SpendTrendChart expenses={expenses} />
            </StaggeredView>
          )}
        </>
      )}

      {(analyticsTab === 'habits' || analyticsTab === 'all') && (
        <>
          {isAtLeastExpanded ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <StaggeredView delay={140} direction="up">
                  <RecurringSplitChart expenses={expenses} />
                </StaggeredView>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <StaggeredView delay={180} direction="up">
                  <DayOfWeekChart expenses={expenses} />
                </StaggeredView>
              </View>
            </View>
          ) : (
            <>
              <StaggeredView delay={140} direction="up">
                <RecurringSplitChart expenses={expenses} />
              </StaggeredView>

              <StaggeredView delay={180} direction="up">
                <DayOfWeekChart expenses={expenses} />
              </StaggeredView>
            </>
          )}

          <StaggeredView delay={220} direction="up">
            <BudgetVsActualChart
              budgets={budgets}
              onEditBudget={onEditBudget}
              onDeleteBudget={onDeleteBudget}
            />
          </StaggeredView>
        </>
      )}
    </ErrorBoundary>
  );
}
