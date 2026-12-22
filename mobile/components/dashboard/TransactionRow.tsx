import React, { useState, useRef, useMemo, memo } from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
  Animated,
  PanResponder,
} from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { getCategoryColor, getCategoryIconName } from '../../constants/theme';
import { kindOf } from '../../utils/moneyFlow';
import { TransactionRowProps } from './dashboardTypes';

function areRowPropsEqual(prev: TransactionRowProps, next: TransactionRowProps) {
  return (
    prev.tx.uniqueKey === next.tx.uniqueKey &&
    prev.tx.amount === next.tx.amount &&
    prev.tx.title === next.tx.title &&
    prev.tx.date === next.tx.date &&
    prev.tx.categoryOrSource === next.tx.categoryOrSource &&
    prev.tx.isRecurring === next.tx.isRecurring &&
    prev.tx.incomeKind === next.tx.incomeKind &&
    prev.currSymbol === next.currSymbol &&
    prev.isStealth === next.isStealth &&
    prev.colors === next.colors &&
    prev.onPress === next.onPress &&
    prev.onEdit === next.onEdit &&
    prev.onDelete === next.onDelete
  );
}

export const TransactionRow = memo(function TransactionRow({
  tx,
  colors,
  currSymbol,
  isStealth,
  onPress,
  onEdit,
  onDelete,
}: TransactionRowProps) {
  const isIncome = tx.type === 'income';
  const resolvedKind = isIncome
    ? kindOf({ kind: tx.incomeKind ?? tx.incomeRaw?.kind, source: tx.incomeRaw?.source ?? tx.categoryOrSource })
    : null;
  const isCustody = resolvedKind === 'CUSTODY';
  const isReimbursement = resolvedKind === 'REIMBURSEMENT';
  const catColor = isIncome
    ? (isCustody ? colors.warning : isReimbursement ? colors.primary : colors.success)
    : getCategoryColor(tx.categoryOrSource || 'General', undefined, colors.paletteColors).color;

  const [pan] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const isSwiping = useRef(false);

  const actionRefs = useRef({ tx, onEdit, onDelete });
  actionRefs.current = { tx, onEdit, onDelete };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
        onPanResponderGrant: () => {
          isSwiping.current = true;
        },
        onPanResponderMove: (_, gesture) => {
          const clampedX = Math.max(-110, Math.min(110, gesture.dx));
          pan.setValue({ x: clampedX, y: 0 });
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -70) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 50, useNativeDriver: true }).start(() => {
              isSwiping.current = false;
              actionRefs.current.onDelete(actionRefs.current.tx);
            });
          } else if (gesture.dx > 70) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 50, useNativeDriver: true }).start(() => {
              isSwiping.current = false;
              actionRefs.current.onEdit(actionRefs.current.tx);
            });
          } else {
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 60, useNativeDriver: true }).start(() => {
              isSwiping.current = false;
            });
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 60, useNativeDriver: true }).start(() => {
            isSwiping.current = false;
          });
        },
      }),
    [pan]
  );

  const animatedNodes = useMemo(
    () => ({
      bgOpacity: pan.x.interpolate({
        inputRange: [-50, -10, 0, 10, 50],
        outputRange: [1, 0.2, 0, 0.2, 1],
        extrapolate: 'clamp',
      }),
      deleteOpacity: pan.x.interpolate({
        inputRange: [-80, -25, 0],
        outputRange: [1, 0.4, 0],
        extrapolate: 'clamp',
      }),
      deleteScale: pan.x.interpolate({
        inputRange: [-80, 0],
        outputRange: [1, 0.85],
        extrapolate: 'clamp',
      }),
      editOpacity: pan.x.interpolate({
        inputRange: [0, 25, 80],
        outputRange: [0, 0.4, 1],
        extrapolate: 'clamp',
      }),
      editScale: pan.x.interpolate({
        inputRange: [0, 80],
        outputRange: [0.85, 1],
        extrapolate: 'clamp',
      }),
    }),
    [pan]
  );
  const { bgOpacity, deleteOpacity, deleteScale, editOpacity, editScale } = animatedNodes;

  const badgeLabel = isCustody
    ? 'Non-Accountable'
    : isReimbursement
      ? 'Reimbursement'
      : tx.isRecurring
        ? (isIncome ? 'Recurring' : 'Subscription')
        : null;
  const badgeColor = isCustody
    ? colors.warning
    : isReimbursement
      ? colors.primary
      : isIncome
        ? colors.success
        : colors.primary;

  return (
    <View style={styles.swipeRowWrapper}>
      <Animated.View
        style={[
          styles.swipeRowBg,
          { backgroundColor: colors.surface, opacity: bgOpacity },
        ]}
      >
        <Animated.View
          style={[
            styles.swipeActionPill,
            { backgroundColor: colors.primary, opacity: editOpacity, transform: [{ scale: editScale }] },
          ]}
        >
          <Ionicons name="pencil" size={14} color={colors.onPrimary} />
          <Text style={[styles.swipeActionText, { color: colors.onPrimary }]}>Edit</Text>
        </Animated.View>
        <Animated.View
          style={[
            styles.swipeActionPill,
            { backgroundColor: colors.danger, opacity: deleteOpacity, transform: [{ scale: deleteScale }] },
          ]}
        >
          <Text style={[styles.swipeActionText, { color: colors.onDanger }]}>Delete</Text>
          <Ionicons name="trash" size={14} color={colors.onDanger} />
        </Animated.View>
      </Animated.View>

      <Animated.View style={{ transform: [{ translateX: pan.x }] }} {...panResponder.panHandlers}>
        <TouchableOpacity
          activeOpacity={0.68}
          onPress={() => {
            if (!isSwiping.current) onPress(tx);
          }}
          onLongPress={() => onPress(tx)}
          style={[styles.row, { backgroundColor: colors.card }]}
        >
          {/* Left: Vibrant Squircle Icon + Clean Meta Stack */}
          <View style={styles.left}>
            <View style={[styles.iconTile, { backgroundColor: catColor + '1A' }]}>
              {isIncome ? (
                <Ionicons
                  name={isCustody ? 'shield-checkmark-outline' : 'arrow-down-circle'}
                  size={20}
                  color={catColor}
                />
              ) : (
                <Ionicons
                  name={getCategoryIconName(tx.categoryOrSource || 'General')}
                  size={19}
                  color={catColor}
                />
              )}
            </View>

            <View style={styles.meta}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {tx.title}
              </Text>
              <View style={styles.subLine}>
                <Text style={[styles.catName, { color: catColor }]} numberOfLines={1}>
                  {isIncome
                    ? (isCustody ? `Safekeeping` : tx.categoryOrSource || 'Inflow')
                    : tx.categoryOrSource}
                </Text>
                <Text style={[styles.dot, { color: colors.textMuted }]}>·</Text>
                <Text style={[styles.date, { color: colors.textMuted }]} numberOfLines={1}>
                  {tx.date}
                </Text>
              </View>
              {badgeLabel && (
                <View style={[styles.tagPill, { backgroundColor: badgeColor + '18' }]}>
                  <Text style={[styles.tagText, { color: badgeColor }]}>{badgeLabel}</Text>
                </View>
              )}
            </View>
          </View>

          {/* Right: Crisp Tabular Amount + Non-Overlapping Quick Actions */}
          <View style={styles.right}>
            <Text
              style={[
                styles.amount,
                { color: isCustody ? colors.textMuted : isIncome ? colors.success : colors.text },
              ]}
              numberOfLines={1}
            >
              {isIncome ? (isCustody ? '' : '+') : '-'}
              {currSymbol}
              {isStealth ? '••••' : tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Text>

            <View style={styles.actions}>
              <TouchableOpacity
                onPress={() => onEdit(tx)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 6 }}
                style={[styles.actionBtn, { backgroundColor: colors.highlight + '1E' }]}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${tx.title}`}
              >
                <Ionicons name="pencil-outline" size={12} color={colors.highlight} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onDelete(tx)}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                style={[styles.actionBtn, { backgroundColor: colors.danger + '16' }]}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${tx.title}`}
              >
                <Ionicons name="trash-outline" size={12} color={colors.danger} />
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}, areRowPropsEqual);

const styles = StyleSheet.create({
  swipeRowWrapper: {
    position: 'relative',
  },
  swipeRowBg: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  swipeActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  swipeActionText: {
    fontSize: 12,
    fontWeight: '800',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  subLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  catName: {
    fontSize: 11.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  dot: {
    fontSize: 11,
  },
  date: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  tagPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 2,
  },
  tagText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  right: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 6,
  },
  amount: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtn: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
