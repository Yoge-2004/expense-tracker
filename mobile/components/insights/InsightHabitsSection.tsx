/**
 * @file InsightHabitsSection.tsx
 * @description Habits & Governance intelligence cards extracted from {@link ../InsightCards}.
 */
import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { ThemeColors } from '../../constants/theme';
import { InsightAlertBanner } from './InsightAlertBanner';
import { InsightCard } from './InsightCard';
import {
  buildAnomalyDetail,
  buildBurnoutDetail,
  buildBurnVelocityDetail,
  buildCommitmentDragDetail,
  buildDiscretionaryDetail,
  buildGovernanceDetail,
  buildPeakOutflowDetail,
  buildTicketCadenceDetail,
  buildWeekendDetail,
  type InsightDetailContext,
} from './metrics/insightDetailBuilders';
import type { BudgetStatus, DetailedInsightModalData, ExpenseItem } from './metrics/types';
import { styles } from './insightCardsStyles';

interface InsightHabitsSectionProps {
  showHeading: boolean;
  showAllHabits: boolean;
  onToggleShowAll: () => void;
  colors: ThemeColors;
  detailCtx: InsightDetailContext;
  safeExpenses: ExpenseItem[];
  safeBudgets: BudgetStatus[];
  formatAmt: (n: number) => string;
  onOpenDetail: (data: DetailedInsightModalData | null) => void;
}

export const InsightHabitsSection: React.FC<InsightHabitsSectionProps> = ({
  showHeading,
  showAllHabits,
  onToggleShowAll,
  colors: c,
  detailCtx,
  safeExpenses,
  safeBudgets,
  formatAmt,
  onOpenDetail,
}) => {
  const {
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
    totalCommittedOverhead,
    commitmentAutonomyRatio,
  } = detailCtx.metrics;

  const noGovernanceData = safeExpenses.length === 0 && safeBudgets.length === 0;
  const govColor = governanceScore >= 80 ? c.success : governanceScore >= 60 ? c.warning : c.danger;

  return (
    <View style={styles.sectionWrap}>
      {showHeading && (
        <View style={styles.sectionHeaderRow}>
          <Text display style={[styles.sectionHeading, { color: c.text }]}>Habits &amp; Governance</Text>
        </View>
      )}

      <InsightAlertBanner
        anomaly={null}
        burnout={burnout}
        formatAmt={formatAmt}
        onPressAnomaly={() => onOpenDetail(buildAnomalyDetail(detailCtx))}
        onPressBurnout={() => onOpenDetail(buildBurnoutDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildBurnVelocityDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildBurnoutDetail(detailCtx))}
          colors={c}
        />

        <InsightCard
          title="Budget Health"
          tag="Governance"
          icon="shield-checkmark-outline"
          iconColor={govColor}
          primaryVal={noGovernanceData ? '--%' : `${governanceScore}%`}
          primaryValColor={noGovernanceData ? c.textMuted : govColor}
          subText={
            breachedBudgetsCount > 0
              ? `${breachedBudgetsCount} caps breached`
              : warningBudgetsCount > 0
                ? `${warningBudgetsCount} near limit`
                : '100% on track'
          }
          onPress={() => onOpenDetail(buildGovernanceDetail(detailCtx))}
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
          onPress={() => onOpenDetail(buildDiscretionaryDetail(detailCtx))}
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
              onPress={() => onOpenDetail(buildWeekendDetail(detailCtx))}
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
              onPress={() => onOpenDetail(buildCommitmentDragDetail(detailCtx))}
              colors={c}
            />

            <InsightCard
              title="Avg Ticket Size"
              tag="Velocity"
              icon="pricetag-outline"
              iconColor={c.primary}
              primaryVal={formatAmt(avgTicketSize)}
              subText={`${txPerDay} txs/day`}
              onPress={() => onOpenDetail(buildTicketCadenceDetail(detailCtx))}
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
              onPress={() => onOpenDetail(buildPeakOutflowDetail(detailCtx))}
              colors={c}
            />
          </>
        )}
      </View>

      <TouchableOpacity
        onPress={onToggleShowAll}
        activeOpacity={0.75}
        style={[styles.moreToggleBtn, { backgroundColor: c.card }]}
        accessibilityRole="button"
      >
        <Text style={[styles.moreToggleText, { color: c.textMuted }]}>
          {showAllHabits ? 'Show fewer habit metrics' : 'Show 4 more habit metrics'}
        </Text>
        <Ionicons name={showAllHabits ? 'chevron-up' : 'chevron-down'} size={14} color={c.textMuted} />
      </TouchableOpacity>
    </View>
  );
};
