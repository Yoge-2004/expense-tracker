/**
 * @file SavingsGoalsSection.tsx
 * @description Redesigned single-accent Savings Goals tab with a LinearGradient summary hero card,
 * live SVG circular progress rings per goal, rolling currency totals, and PressScale controls.
 */

import React, { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { ThemedText as Text } from '../ThemedText';
import { AnimatedProgressBar } from '../AnimatedProgressBar';
import { StaggeredView } from '../StaggeredView';
import { AnimatedCurrencyText, PressScale } from '../ui';
import { ThemeColors, ensureColorContrast, radius, spacing } from '../../constants/theme';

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

function GoalRing({
  ratio,
  size,
  strokeWidth,
  color,
  trackColor,
  textColor,
}: {
  ratio: number;
  size: number;
  strokeWidth: number;
  color: string;
  trackColor: string;
  textColor: string;
}) {
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, ratio));
  const offset = circ * (1 - clamped / 100);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor} strokeWidth={strokeWidth} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          fill="none"
        />
      </Svg>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.ringCenter}>
          <Text numeric style={{ fontSize: size >= 60 ? 13 : 10.5, fontWeight: '800', color: textColor }}>
            {clamped}%
          </Text>
        </View>
      </View>
    </View>
  );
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
        {/* Section Heading */}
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
            {/* Summary Hero Card */}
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
                    format={(val) => isStealthMode ? `${currSymbol}••••••` : `${currSymbol}${money(val)}`}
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

            {/* Individual Goal Cards */}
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
                <View
                  key={goal.id}
                  style={[styles.goalCard, { backgroundColor: c.card }]}
                >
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

const styles = StyleSheet.create({
  wrap: {
    marginBottom: spacing.xxl,
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  header: {
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 22,
    letterSpacing: -0.4,
    lineHeight: 28,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  emptyCard: {
    borderRadius: radius.xl,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontSize: 18,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  list: {
    gap: 12,
  },
  heroCard: {
    borderRadius: radius.xl,
    padding: 18,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  heroAmount: {
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.9,
    marginTop: 2,
  },
  heroSub: {
    fontSize: 12.5,
    marginTop: 2,
  },
  ringCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalCard: {
    borderRadius: radius.xl,
    padding: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  goalName: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  goalMeta: {
    fontSize: 12,
    marginTop: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
  },
  actionBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  savedVal: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
  },
  targetVal: {
    fontSize: 13,
    fontWeight: '500',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
