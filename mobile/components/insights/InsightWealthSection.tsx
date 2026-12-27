/**
 * @file InsightWealthSection.tsx
 * @description Cash Flow & Wealth intelligence cards extracted from {@link ../InsightCards}.
 */
import React from 'react';
import { View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { ThemeColors } from '../../constants/theme';
import { CashFlowPulseCard } from './CashFlowPulseCard';
import { InsightCard } from './InsightCard';
import {
  buildCashFlowDetail,
  buildEmergencyRunwayDetail,
  buildGoalVelocityDetail,
  buildSalaryCoverageDetail,
  buildTriDomainDetail,
  type InsightDetailContext,
} from './metrics/insightDetailBuilders';
import type { DetailedInsightModalData, SavingsGoalItem } from './metrics/types';
import { styles } from './insightCardsStyles';

interface InsightWealthSectionProps {
  showHeading: boolean;
  colors: ThemeColors;
  detailCtx: InsightDetailContext;
  safeGoals: SavingsGoalItem[];
  formatAmt: (n: number) => string;
  onOpenDetail: (data: DetailedInsightModalData | null) => void;
}

export const InsightWealthSection: React.FC<InsightWealthSectionProps> = ({
  showHeading,
  colors: c,
  detailCtx,
  safeGoals,
  formatAmt,
  onOpenDetail,
}) => {
  const {
    activeInflow,
    currentMonthSpent,
    netCashFlow,
    savingsRate,
    totalGoalsCurrent,
    goalsFundingPct,
    monthsToFundGoals,
    salaryInflow,
    salaryCoverageRatio,
    emergencyRunwayMonths,
  } = detailCtx.metrics;

  return (
    <View style={styles.sectionWrap}>
      {showHeading && (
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
        onPress={() => onOpenDetail(buildCashFlowDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildTriDomainDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildEmergencyRunwayDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildGoalVelocityDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildSalaryCoverageDetail(detailCtx))}
          colors={c}
        />
      </View>
    </View>
  );
};
