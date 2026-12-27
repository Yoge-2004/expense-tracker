/**
 * @file SavingsGoalsSection.tsx
 * @description Single-accent Savings Goals tab with LinearGradient summary hero card,
 * live SVG circular progress rings per goal, rolling currency totals, and PressScale controls.
 */

import React, { memo, useMemo } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { AnimatedProgressBar } from '../../primitives/AnimatedProgressBar';
import { StaggeredView } from '../../primitives/StaggeredView';
import { AnimatedCurrencyText, PressScale } from '../../ui';
import { ThemeColors, ensureColorContrast, radius } from '../../../constants/theme';
import { GoalRing } from './GoalRing';
import { savingsGoalsStyles as styles } from './savingsGoalsStyles';

export interface SavingsGoalItem {
  id: number;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate?: string;
  status?: string;
  isRecurring?: boolean;
  recurringAmount?: number;
  frequency?: string;
  intervalDays?: number;
}

export interface SavingsGoalsSectionProps {
  savingsGoals: SavingsGoalItem[];
  colors: ThemeColors;
  currSymbol: string;
  isStealthMode: boolean;
  isLargeScreen: boolean;
  onEditGoal: (goal: SavingsGoalItem) => void;
  onDeleteGoal: (goal: SavingsGoalItem) => void;
}

export const SavingsGoalsSection = memo(function SavingsGoalsSection({
  savingsGoals,
  colors: c,
  currSymbol,
  isStealthMode,
  onEditGoal,
  onDeleteGoal,
}: SavingsGoalsSectionProps) {
  const money = (n: number) => Math.round(Math.max(0, n)).toLocaleString('en-IN');

  const summary = useMemo(() => {
    let totalSaved = 0;
    let totalTarget = 0;
    let completed = 0;
    for (const g of savingsGoals) {
      const target = Math.max(0, Number(g.targetAmount || 0));
      const saved = Math.max(0, Number(g.currentAmount || 0));
      totalTarget += target;
      totalSaved += saved;
      if (target > 0 && saved >= target) completed += 1;
    }
    const overallPct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
    return { totalSaved, totalTarget, remaining: Math.max(0, totalTarget - totalSaved), completed, overallPct };
  }, [savingsGoals]);

  const heroAccentInk = ensureColorContrast(
    summary.overallPct >= 100 ? c.success : c.primary,
    c.cardTotalBg,
    4.5
  );

  return (
    <StaggeredView delay={40} direction="up">
      <View style={styles.wrap}>
        <View style={styles.header}>
          <Text display style={[styles.title, { color: c.text }]}>Savings goals</Text>
          <Text style={[styles.subtitle, { color: c.textMuted }]}>
            {savingsGoals.length === 0
              ? 'Create a goal in Add to track milestones'
              : `${savingsGoals.length} active · ${summary.completed} completed`}
          </Text>
        </View>

        {savingsGoals.length === 0 ? (
          <LinearGradient
            colors={[c.cardTotalBg, c.card]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.emptyCard}
          >
            <View style={[styles.emptyIconWrap, { backgroundColor: c.card }]}>
              <Ionicons name="flag-outline" size={24} color={heroAccentInk} />
            </View>
            <Text display style={[styles.emptyTitle, { color: c.text }]}>
              Set your first milestone
            </Text>
            <Text style={[styles.emptyText, { color: c.textMuted }]}>
              Tap Add → Goal to track emergency funds, trips, or recurring chit deposits.
            </Text>
          </LinearGradient>
        ) : (
          <View style={styles.list}>
            <LinearGradient
              colors={[c.cardTotalBg, c.card]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroCard}
            >
              <View style={styles.heroRow}>
                <View style={styles.flexOne}>
                  <Text style={[styles.heroLabel, { color: c.textMuted }]}>
                    Total saved across goals
                  </Text>
                  <AnimatedCurrencyText
                    display
                    value={summary.totalSaved}
                    format={(val) => (isStealthMode ? `${currSymbol}••••••` : `${currSymbol}${money(val)}`)}
                    style={[styles.heroAmount, { color: c.text }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                  />
                  <Text numeric style={[styles.heroSub, { color: c.textMuted }]}>
                    {isStealthMode
                      ? `Target ${currSymbol}••••`
                      : `${currSymbol}${money(summary.remaining)} left of ${currSymbol}${money(summary.totalTarget)}`}
                  </Text>
                </View>

                <GoalRing
                  ratio={summary.overallPct}
                  size={66}
                  strokeWidth={6}
                  color={summary.overallPct >= 100 ? c.success : c.primary}
                  trackColor={c.trackBg}
                  textColor={heroAccentInk}
                />
              </View>
            </LinearGradient>

            {savingsGoals.map((goal) => {
              const target = Number(goal.targetAmount || 0);
              const saved = Number(goal.currentAmount || 0);
              const remaining = Math.max(0, target - saved);
              const ratio = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
              const isDone = ratio >= 100;
              const accent = isDone ? c.success : c.warning;
              const accentInk = ensureColorContrast(accent, c.card, 4.5);
              const dangerInk = ensureColorContrast(c.danger, c.inputBg, 4.5);

              return (
                <View key={goal.id} style={[styles.goalCard, { backgroundColor: c.card }]}>
                  <View style={styles.topRow}>
                    <GoalRing
                      ratio={ratio}
                      size={44}
                      strokeWidth={4.5}
                      color={accent}
                      trackColor={c.trackBg}
                      textColor={accentInk}
                    />
                    <View style={styles.titleBlock}>
                      <Text style={[styles.goalName, { color: c.text }]} numberOfLines={1}>
                        {goal.name}
                      </Text>
                      <Text style={[styles.goalMeta, { color: isDone ? accentInk : c.textMuted }]}>
                        {isDone
                          ? 'Milestone reached'
                          : goal.targetDate
                            ? `Due ${goal.targetDate}`
                            : 'Flexible date'}
                      </Text>
                    </View>
                    <View style={styles.actions}>
                      <PressScale
                        haptic="light"
                        scaleTo={0.9}
                        onPress={() => onEditGoal(goal)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
                        accessibilityLabel="Edit savings goal"
                      >
                        <Ionicons name="pencil-outline" size={14} color={c.text} />
                      </PressScale>
                      <PressScale
                        haptic="light"
                        scaleTo={0.9}
                        onPress={() => onDeleteGoal(goal)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
                        accessibilityLabel="Delete savings goal"
                      >
                        <Ionicons name="trash-outline" size={14} color={dangerInk} />
                      </PressScale>
                    </View>
                  </View>

                  <View style={styles.amountRow}>
                    <Text display numeric style={[styles.savedVal, { color: c.text }]}>
                      {isStealthMode ? `${currSymbol}••••••` : `${currSymbol}${money(saved)}`}
                    </Text>
                    <Text numeric style={[styles.targetVal, { color: c.textMuted }]}>
                      {isStealthMode ? `of ${currSymbol}••••` : `of ${currSymbol}${money(target)}`}
                    </Text>
                  </View>

                  <AnimatedProgressBar
                    progress={ratio}
                    height={7}
                    backgroundColor={c.trackBg}
                    fillColor={accent}
                    style={{ borderRadius: radius.pill, marginTop: 10, marginBottom: 8 }}
                  />

                  <Text numeric style={[styles.metaText, { color: c.textMuted }]}>
                    {isDone
                      ? 'Goal funded'
                      : isStealthMode
                        ? `${currSymbol}•••• remaining`
                        : `${currSymbol}${money(remaining)} remaining`}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </StaggeredView>
  );
});
