import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import * as Haptics from 'expo-haptics';
import { UnifiedTxItem } from '../dashboardTypes';

interface UseTransactionRowSwipeParams {
  tx: UnifiedTxItem;
  onEdit: (tx: UnifiedTxItem) => void;
  onDelete: (tx: UnifiedTxItem) => void;
}

/**
 * Encapsulates horizontal swipe-to-edit / swipe-to-delete gesture handling and
 * interpolated reveal animations for TransactionRow (SRP).
 */
export function useTransactionRowSwipe({ tx, onEdit, onDelete }: UseTransactionRowSwipeParams) {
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

  return { pan, isSwiping, panResponder, animatedNodes };
}
