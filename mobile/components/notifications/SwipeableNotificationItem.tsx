/**
 * @file SwipeableNotificationItem.tsx
 * @description Tactile swipe-to-dismiss notification card with semantic type badge and unread indicator.
 */

import React, { useMemo, useState } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ensureColorContrast, type ThemeColors } from '../../constants/theme';
import { formatNotificationTime } from '../../utils/reminders/notificationDate';
import { getNotificationMeta, type NotificationItem } from './notificationMeta';
import { notificationsStyles as styles } from './notificationsStyles';

export interface SwipeableNotificationItemProps {
  item: NotificationItem;
  theme: ThemeColors;
  onOpen: (item: NotificationItem) => void;
  onClear: (id: number) => void;
}

/** Memoized notification row supporting horizontal swipe-to-dismiss gestures. */
export const SwipeableNotificationItem: React.FC<SwipeableNotificationItemProps> = React.memo(({
  item,
  theme: c,
  onOpen,
  onClear,
}) => {
  const [pan] = useState(() => new Animated.ValueXY());
  const meta = getNotificationMeta(item.type);
  const toneColor = c[meta.toneKey];
  const cardBg = item.read ? c.card : c.cardTotalBg;
  const toneInk = ensureColorContrast(toneColor, cardBg, 4.5);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 14 && Math.abs(gs.dy) < 12,
        onPanResponderMove: (_, gs) => {
          pan.x.setValue(gs.dx);
        },
        onPanResponderRelease: (_, gs) => {
          if (Math.abs(gs.dx) > 90) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            Animated.timing(pan.x, {
              toValue: gs.dx > 0 ? 450 : -450,
              duration: 180,
              useNativeDriver: true,
            }).start(() => onClear(item.id));
          } else {
            Animated.spring(pan.x, {
              toValue: 0,
              friction: 7,
              tension: 50,
              useNativeDriver: true,
            }).start();
          }
        },
      }),
    [item.id, onClear, pan.x]
  );

  const bgOpacity = pan.x.interpolate({
    inputRange: [-60, -15, 0, 15, 60],
    outputRange: [1, 0.3, 0, 0.3, 1],
    extrapolate: 'clamp',
  });

  const leftActionOpacity = pan.x.interpolate({
    inputRange: [0, 22, 68],
    outputRange: [0, 0.4, 1],
    extrapolate: 'clamp',
  });

  const rightActionOpacity = pan.x.interpolate({
    inputRange: [-68, -22, 0],
    outputRange: [1, 0.4, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.swipeContainer}>
      <Animated.View style={[styles.swipeBackground, { backgroundColor: c.danger, opacity: bgOpacity }]}>
        <Animated.View style={[styles.swipeAction, { opacity: leftActionOpacity }]}>
          <Ionicons name="checkmark-done-outline" size={18} color={c.onDanger} />
          <Text style={[styles.swipeActionText, { color: c.onDanger }]}>Dismiss</Text>
        </Animated.View>
        <Animated.View style={[styles.swipeAction, { opacity: rightActionOpacity }]}>
          <Text style={[styles.swipeActionText, { color: c.onDanger }]}>Dismiss</Text>
          <Ionicons name="trash-outline" size={17} color={c.onDanger} />
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[
          styles.itemCard,
          { backgroundColor: cardBg, transform: [{ translateX: pan.x }] },
        ]}
        {...panResponder.panHandlers}
      >
        {!item.read && (
          <View style={[styles.unreadRail, { backgroundColor: c.primary }]} />
        )}

        <PressScale
          haptic="light"
          scaleTo={0.985}
          onPress={() => onOpen(item)}
          style={styles.itemPressable}
          accessibilityLabel={`${meta.label}: ${item.title}. ${item.body}`}
        >
          <View style={[styles.typeBadge, { backgroundColor: toneColor + '22' }]}>
            <Ionicons name={meta.icon} size={19} color={toneInk} />
          </View>

          <View style={styles.itemContent}>
            <View style={styles.metaRow}>
              <Text style={[styles.categoryLabel, { color: toneInk }]} numberOfLines={1}>
                {meta.label}
              </Text>
              <View style={styles.timeGroup}>
                <Text numeric style={[styles.itemTime, { color: c.textMuted }]}>
                  {formatNotificationTime(item.createdAt)}
                </Text>
                {!item.read && (
                  <View style={[styles.unreadDot, { backgroundColor: c.primary }]} />
                )}
              </View>
            </View>

            <Text
              style={[
                styles.itemTitle,
                { color: c.text, fontWeight: item.read ? '600' : '700' },
              ]}
            >
              {item.title}
            </Text>

            <Text style={[styles.itemBody, { color: c.textMuted }]}>
              {item.body}
            </Text>
          </View>
        </PressScale>
      </Animated.View>
    </View>
  );
});

SwipeableNotificationItem.displayName = 'SwipeableNotificationItem';
