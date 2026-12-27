/**
 * @file SyncStatusRibbon.tsx
 * @description Inline refresh ribbon that smoothly reveals during pull/sync with a sweeping
 * light beam and SignaturePulseMark, then settles into a brief confirmation pill.
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../../constants/theme';
import { SignaturePulseMark } from './SignatureLoader';

const SHIMMER_EASE = Easing.bezier(0.23, 1, 0.32, 1);

export interface SyncStatusRibbonProps {
  refreshing: boolean;
  colors: ThemeColors;
  label?: string;
  doneLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export const SyncStatusRibbon: React.FC<SyncStatusRibbonProps> = React.memo(({
  refreshing,
  colors: c,
  label = 'Refreshing ledger...',
  doneLabel = 'Up to date',
  style,
}) => {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'idle' | 'syncing' | 'done'>(refreshing ? 'syncing' : 'idle');
  const wasRefreshing = useRef(refreshing);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beamX = useSharedValue(-160);

  useEffect(() => {
    if (refreshing) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setPhase('syncing');
      if (!reduced) {
        beamX.set(-160);
        beamX.set(
          withRepeat(
            withTiming(420, { duration: 1150, easing: SHIMMER_EASE }),
            -1,
            false
          )
        );
      }
    } else if (wasRefreshing.current) {
      cancelAnimation(beamX);
      setPhase('done');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      timerRef.current = setTimeout(() => {
        setPhase('idle');
        timerRef.current = null;
      }, 1350);
    }
    wasRefreshing.current = refreshing;
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [refreshing, reduced, beamX]);

  const beamStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: beamX.get() }],
  }));

  if (phase === 'idle') return null;

  const isDone = phase === 'done';
  const toneColor = isDone ? c.success : c.primary;
  const ink = ensureColorContrast(toneColor, c.cardTotalBg, 4.5);

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      entering={reduced ? undefined : FadeInDown.duration(180)}
      exiting={reduced ? undefined : FadeOutUp.duration(220)}
      style={[
        styles.ribbon,
        { backgroundColor: c.cardTotalBg },
        style,
      ]}
    >
      <View style={styles.ribbonRow}>
        {isDone ? (
          <Ionicons name="checkmark-circle" size={16} color={ink} />
        ) : (
          <SignaturePulseMark color={ink} accentColor={c.accent} size="sm" />
        )}
        <Text style={[styles.ribbonText, { color: c.text }]}>
          {isDone ? doneLabel : label}
        </Text>
      </View>

      {!isDone && !reduced && (
        <View pointerEvents="none" style={styles.ribbonBeamTrack}>
          <Animated.View style={[styles.ribbonBeam, beamStyle]}>
            <LinearGradient
              colors={['transparent', c.primary, c.accent, 'transparent']}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      )}
    </Animated.View>
  );
});
SyncStatusRibbon.displayName = 'SyncStatusRibbon';

const styles = StyleSheet.create({
  ribbon: {
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginBottom: 12,
    alignSelf: 'center',
    minWidth: 168,
    position: 'relative',
  },
  ribbonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  ribbonText: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  ribbonBeamTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    overflow: 'hidden',
  },
  ribbonBeam: {
    width: 120,
    height: 2,
  },
});
