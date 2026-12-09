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
        onMoveShouldSetPanResponder: (_, gesture) => {
          return Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;
        },
        onPanResponderGrant: () => {
          isSwiping.current = true;
        },
        onPanResponderMove: (_, gesture) => {
          const clampedX = Math.max(-110, Math.min(110, gesture.dx));
          pan.setValue({ x: clampedX, y: 0 });
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -70) {
            // Swiped left: Delete
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 50, useNativeDriver: true }).start(() => {
              isSwiping.current = false;
              actionRefs.current.onDelete(actionRefs.current.tx);
            });
          } else if (gesture.dx > 70) {
            // Swiped right: Edit
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 50, useNativeDriver: true }).start(() => {
              isSwiping.current = false;
              actionRefs.current.onEdit(actionRefs.current.tx);
            });
          } else {
            // Snap back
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

  const isLight = colors.text === '#0F172A';
  const tStyles = {
    trough: { backgroundColor: colors.surface, borderColor: colors.border },
    editAction: { backgroundColor: colors.primary },
    deleteAction: { backgroundColor: isLight ? '#BE123C' : '#991B1B' },
    card: { backgroundColor: colors.card, borderColor: colors.border },
    descText: { color: colors.text },
    mutedText: { color: colors.textMuted },
    miniBtn: { backgroundColor: colors.card },
    amountText: { color: isIncome ? colors.success : colors.danger },
  };
  const editColorHex = colors.onPrimary;
  const deleteColorHex = '#FFFFFF';

  return (
    <View style={styles.swipeRowWrapper}>
      <Animated.View style={[styles.swipeRowBg, tStyles.trough, { opacity: bgOpacity }]}>
        <Animated.View style={[styles.swipeActionLeft, tStyles.editAction, { opacity: editOpacity, transform: [{ scale: editScale }] }]}>
          <Ionicons name="pencil" size={14} color={editColorHex} />
          <Text style={[styles.swipeActionText, { color: editColorHex }]}>Edit</Text>
        </Animated.View>
        <Animated.View style={[styles.swipeActionRight, tStyles.deleteAction, { opacity: deleteOpacity, transform: [{ scale: deleteScale }] }]}>
          <Text style={[styles.swipeActionText, { color: deleteColorHex }]}>Delete</Text>
          <Ionicons name="trash" size={14} color={deleteColorHex} />
        </Animated.View>
      </Animated.View>

      <Animated.View style={{ transform: [{ translateX: pan.x }] }} {...panResponder.panHandlers}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => {
            if (!isSwiping.current) onPress(tx);
          }}
          onLongPress={() => onPress(tx)}
          style={[styles.txCard, tStyles.card]}
        >
          <View style={styles.txLeft}>
            <View style={[styles.catIconWrap, { backgroundColor: catColor + '18' }]}>
              {isIncome ? (
                <Ionicons
                  name={isCustody ? 'shield-checkmark-outline' : 'arrow-down-circle'}
                  size={18}
                  color={catColor}
                />
              ) : (
                <Ionicons name={getCategoryIconName(tx.categoryOrSource || 'General')} size={17} color={catColor} />
              )}
            </View>
            <View style={styles.txMeta}>
              <Text style={[styles.txDesc, tStyles.descText]} numberOfLines={1}>
                {tx.title}
              </Text>
              <View style={styles.txSubRow}>
                <Text style={[styles.txCatName, { color: catColor }]}>
                  {isIncome
                    ? (isCustody ? `Safekeeping: ${tx.categoryOrSource}` : `Inflow: ${tx.categoryOrSource}`)
                    : tx.categoryOrSource}
                </Text>
                <Text style={[styles.txDot, tStyles.mutedText]}>•</Text>
                <Text style={[styles.txDate, tStyles.mutedText]}>{tx.date}</Text>
                {isCustody && (
                  <View style={[styles.recurringBadge, { backgroundColor: colors.warning + '1F' }]}>
                    <Ionicons name="shield-outline" size={10} color={colors.warning} />
                    <Text style={[styles.recurringBadgeText, { color: colors.warning }]}>
                      Non-Accountable
                    </Text>
                  </View>
                )}
                {isReimbursement && (
                  <View style={[styles.recurringBadge, { backgroundColor: colors.primary + '18' }]}>
                    <Text style={[styles.recurringBadgeText, { color: colors.primary }]}>
                      Reimbursement
                    </Text>
                  </View>
                )}
                {tx.isRecurring && !isCustody && !isReimbursement && (
                  <View style={[styles.recurringBadge, { backgroundColor: (isIncome ? colors.success : colors.primary) + '18' }]}>
                    <Ionicons name="repeat" size={10} color={isIncome ? colors.success : colors.primary} />
                    <Text style={[styles.recurringBadgeText, { color: isIncome ? colors.success : colors.primary }]}>
                      {isIncome ? 'Recurring Inflow' : 'Sub'}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </View>

          <View style={styles.txRight}>
            <Text style={[styles.txAmount, isCustody ? tStyles.mutedText : tStyles.amountText]}>
              {isIncome ? (isCustody ? '' : '+') : '-'}
              {currSymbol}
              {isStealth ? '••••' : tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Text>
            <View style={styles.txActionsRow}>
              <TouchableOpacity
                onPress={() => onEdit(tx)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={[styles.miniActionBtn, tStyles.miniBtn]}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${tx.title}`}
              >
                <Ionicons name="pencil-outline" size={12} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => onDelete(tx)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={[styles.miniActionBtn, tStyles.miniBtn]}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${tx.title}`}
              >
                <Ionicons name="trash-outline" size={12} color={colors.accent} />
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
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  swipeActionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  swipeActionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  swipeActionText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  txCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  txLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  catIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  txMeta: {
    flex: 1,
  },
  txDesc: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  txSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  txCatName: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  txDot: {
    fontSize: 8,
  },
  txDate: {
    fontSize: 10.5,
  },
  recurringBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    marginLeft: 2,
  },
  recurringBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  txRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  incomeText: {
    color: '#10B981',
  },
  expenseText: {
    color: '#EF4444',
  },
  txActionsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  miniActionBtn: {
    padding: 4,
    borderRadius: 6,
  },
});
