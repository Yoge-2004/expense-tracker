import React, { useState, useRef, useMemo, memo } from 'react';
import {
  StyleSheet,
  View,
  Pressable,
  Animated,
  PanResponder,
} from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ensureColorContrast, radius, spacing } from '../../constants/theme';
import { CategoryIcon } from '../ui/CategoryIcon';
import { AppTooltip } from '../ui/AppTooltip';
import { DesktopContextMenu } from '../ui/DesktopContextMenu';
import { kindOf } from '../../utils/moneyFlow';
import { TransactionRowProps } from './dashboardTypes';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../hooks/useDesktopInteractions';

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
    prev.hideDate === next.hideDate &&
    prev.colors === next.colors &&
    prev.onPress === next.onPress &&
    prev.onEdit === next.onEdit &&
    prev.onDelete === next.onDelete
  );
}

/**
 * Quiet banking-grade transaction row:
 * - Subtle monochrome category glyph (no rainbow circles).
 * - Clean single-value amount aligned right (tap row for details/edit, swipe left/right for delete/edit).
 */
export const TransactionRow = memo(function TransactionRow({
  tx,
  colors,
  currSymbol,
  isStealth,
  hideDate = false,
  onPress,
  onEdit,
  onDelete,
}: TransactionRowProps) {
  const { isAtLeastExpanded } = useWindowSizeClass();
  const rowPointer = usePointerAndFocusState();
  const editPointer = usePointerAndFocusState();
  const deletePointer = usePointerAndFocusState();
  const showInlineRowActions =
    isAtLeastExpanded ||
    rowPointer.isHovered ||
    rowPointer.isFocused ||
    editPointer.isHovered ||
    editPointer.isFocused ||
    deletePointer.isHovered ||
    deletePointer.isFocused;
  const isIncome = tx.type === 'income';
  const resolvedKind = isIncome
    ? kindOf({ kind: tx.incomeKind ?? tx.incomeRaw?.kind, source: tx.incomeRaw?.source ?? tx.categoryOrSource })
    : null;
  const isCustody = resolvedKind === 'CUSTODY';
  const isReimbursement = resolvedKind === 'REIMBURSEMENT';

  const amountColor = isCustody
    ? colors.textMuted
    : isIncome
      ? ensureColorContrast(colors.success, colors.card, 4.5)
      : ensureColorContrast(colors.danger, colors.card, 4.5);

  const [pan] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [ctxMenu, setCtxMenu] = useState<{ visible: boolean; x: number; y: number }>({ visible: false, x: 0, y: 0 });
  const contextMenuProps = { onContextMenu: (e: { preventDefault?: () => void; nativeEvent?: { pageX?: number; pageY?: number }; clientX?: number; clientY?: number }) => { e.preventDefault?.(); setCtxMenu({ visible: true, x: e.clientX ?? e.nativeEvent?.pageX ?? 120, y: e.clientY ?? e.nativeEvent?.pageY ?? 120 }); } } as Record<string, unknown>;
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

  const metaTag = isCustody
    ? 'Safekeeping'
    : isReimbursement
      ? 'Reimbursement'
      : tx.isRecurring
        ? (isIncome ? 'Recurring' : 'Subscription')
        : null;

  const subtitleParts = [
    isIncome ? (isCustody ? 'Excluded' : tx.categoryOrSource || 'Inflow') : tx.categoryOrSource,
    metaTag,
    !hideDate && tx.date ? tx.date : null,
  ].filter(Boolean);

  return (
    <View style={styles.swipeRowWrapper} {...rowPointer.pointerHandlers} {...contextMenuProps}>
      <Animated.View
        style={[
          styles.swipeRowBg,
          { backgroundColor: colors.surfaceHover, opacity: bgOpacity },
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

      <Animated.View
        style={[
          styles.rowOuter,
          { transform: [{ translateX: pan.x }] },
        ]}
        {...panResponder.panHandlers}
      >
        <Pressable
          focusable
          {...rowPointer.focusHandlers}
          onPress={() => {
            if (!isSwiping.current) onPress(tx);
          }}
          onLongPress={() => onPress(tx)}
          accessibilityRole="button"
          accessibilityLabel={`${tx.title}, ${isIncome ? '+' : '-'}${currSymbol}${tx.amount}`}
          accessibilityActions={[
            { name: 'edit', label: `Edit ${tx.title}` },
            { name: 'delete', label: `Delete ${tx.title}` },
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'edit') onEdit(tx);
            else if (event.nativeEvent.actionName === 'delete') onDelete(tx);
          }}
          style={(pressState) => {
            const { pressed, hovered, focused } = readPressState(pressState, rowPointer);
            return [
              styles.row,
              getPointerCursorStyle(false),
              { backgroundColor: pressed || hovered ? colors.fillSubtle : 'transparent' },
              getFocusRingStyle(focused, colors.primary, 10),
            ];
          }}
        >
          <View style={styles.left}>
            <CategoryIcon
              colors={colors}
              name={tx.categoryOrSource || 'General'}
              iconOverride={
                isIncome
                  ? (isCustody ? 'shield-checkmark-outline' : 'arrow-down-outline')
                  : undefined
              }
              colorOverride={
                isCustody
                  ? colors.textMuted
                  : isIncome
                    ? colors.success
                    : undefined
              }
              size="md"
              shape="squircle"
            />

            <View style={styles.meta}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {tx.title}
              </Text>
              <Text style={[styles.subLine, { color: colors.textMuted }]} numberOfLines={1}>
                {subtitleParts.join(' · ')}
              </Text>
            </View>
          </View>

          <Text
            numeric
            style={[styles.amount, { color: amountColor }]}
            numberOfLines={1}
          >
            {isIncome ? (isCustody ? '' : '+') : '-'}
            {currSymbol}
            {isStealth ? '••••' : tx.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </Text>
        </Pressable>

        {showInlineRowActions ? (
          <View style={styles.desktopRowActions}>
            <AppTooltip label="Edit" colors={colors} placement="top">
            <Pressable
              focusable
              {...editPointer.interactiveHandlers}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${tx.title}`}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                onEdit(tx);
              }}
              style={(pressState) => {
                const { pressed, hovered, focused } = readPressState(pressState, editPointer);
                return [
                  styles.desktopActionBtn,
                  getPointerCursorStyle(false),
                  {
                    backgroundColor: pressed || hovered ? colors.fillStrong : 'transparent',
                    borderColor: hovered || focused ? colors.primary : colors.border,
                  },
                  getFocusRingStyle(focused, colors.primary, 8),
                ];
              }}
            >
              <Ionicons name="pencil-outline" size={14} color={colors.textMuted} />
            </Pressable>
            </AppTooltip>

            <AppTooltip label="Delete" colors={colors} placement="top">
            <Pressable
              focusable
              {...deletePointer.interactiveHandlers}
              accessibilityRole="button"
              accessibilityLabel={`Delete ${tx.title}`}
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                onDelete(tx);
              }}
              style={(pressState) => {
                const { pressed, hovered, focused } = readPressState(pressState, deletePointer);
                return [
                  styles.desktopActionBtn,
                  getPointerCursorStyle(false),
                  {
                    backgroundColor: pressed || hovered ? colors.danger : 'transparent',
                    borderColor: hovered || focused ? colors.danger : colors.border,
                  },
                  getFocusRingStyle(focused, colors.danger, 8),
                ];
              }}
            >
              {(pressState) => {
                const { pressed, hovered } = readPressState(pressState, deletePointer);
                return (
                  <Ionicons
                    name="trash-outline"
                    size={14}
                    color={pressed || hovered ? colors.onDanger : colors.danger}
                  />
                );
              }}
            </Pressable>
            </AppTooltip>
          </View>
        ) : null}
      </Animated.View>
      <DesktopContextMenu
        visible={ctxMenu.visible}
        position={{ x: ctxMenu.x, y: ctxMenu.y }}
        colors={colors}
        onClose={() => setCtxMenu((prev) => ({ ...prev, visible: false }))}
        items={[
          { id: 'view', label: 'View details', icon: 'eye-outline', shortcut: 'Enter', onPress: () => onPress(tx) },
          { id: 'edit', label: 'Edit', icon: 'pencil-outline', onPress: () => onEdit(tx) },
          { id: 'delete', label: 'Delete', icon: 'trash-outline', destructive: true, onPress: () => onDelete(tx) },
        ]}
      />
    </View>
  );
}, areRowPropsEqual);

const styles = StyleSheet.create({
  swipeRowWrapper: {
    position: 'relative',
  },
  swipeRowBg: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  swipeActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
  },
  swipeActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rowOuter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  row: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
    minHeight: 58,
  },
  desktopRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 12,
    flexShrink: 0,
  },
  desktopActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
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
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  subLine: {
    fontSize: 12.5,
    fontWeight: '400',
  },
  amount: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 0,
  },
});
