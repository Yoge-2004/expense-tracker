/**
 * @file SignatureLoader.tsx
 * @description Signature editorial loading, refresh, skeleton, and animated numeral primitives
 * built on Reanimated 4 UI-thread transforms + LinearGradient. Zero stock spinning circles,
 * zero layout-thrashing height/width animations, full reduced-motion support.
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors, ensureColorContrast, radius, spacing } from '../../constants/theme';

const WAVE_EASE = Easing.bezier(0.37, 0, 0.63, 1);
const SHIMMER_EASE = Easing.bezier(0.23, 1, 0.32, 1);

export interface SignaturePulseMarkProps {
  color: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

const BAR_HEIGHT_RATIOS = [0.55, 0.92, 0.72, 1.0] as const;

interface PulseBarProps {
  width: number;
  maxHeight: number;
  ratio: number;
  delayMs: number;
  color: string;
  reduced: boolean;
}

const PulseBar: React.FC<PulseBarProps> = ({ width, maxHeight, ratio, delayMs, color, reduced }) => {
  const scale = useSharedValue(ratio);

  useEffect(() => {
    if (reduced) {
      scale.set(ratio);
      return;
    }
    scale.set(
      withDelay(
        delayMs,
        withRepeat(
          withSequence(
            withTiming(1.0, { duration: 420, easing: WAVE_EASE }),
            withTiming(0.28, { duration: 420, easing: WAVE_EASE })
          ),
          -1,
          false
        )
      )
    );
    return () => cancelAnimation(scale);
  }, [delayMs, ratio, reduced, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: scale.get() }],
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height: maxHeight,
          borderRadius: width,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
};

/**
 * 4-bar rhythmic ledger waveform mark (UI-thread scaleY transforms).
 * Replaces stock Material spinners and generic double-ring loaders across the app.
 */
export const SignaturePulseMark: React.FC<SignaturePulseMarkProps> = React.memo(({
  color,
  accentColor,
  size = 'md',
  style,
}) => {
  const reduced = useReducedMotion();
  const dims =
    size === 'sm'
      ? { barW: 2.5, maxH: 13, gap: 2.5 }
      : size === 'lg'
        ? { barW: 6, maxH: 34, gap: 5 }
        : { barW: 4, maxH: 22, gap: 3.5 };

  return (
    <View
      style={[styles.pulseRow, { gap: dims.gap, height: dims.maxH }, style]}
      accessibilityRole="progressbar"
    >
      {BAR_HEIGHT_RATIOS.map((ratio, idx) => (
        <PulseBar
          key={idx}
          width={dims.barW}
          maxHeight={dims.maxH}
          ratio={ratio}
          delayMs={idx * 110}
          color={accentColor && idx % 2 === 1 ? accentColor : color}
          reduced={reduced}
        />
      ))}
    </View>
  );
});
SignaturePulseMark.displayName = 'SignaturePulseMark';

export interface SyncStatusRibbonProps {
  refreshing: boolean;
  colors: ThemeColors;
  label?: string;
  doneLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Crafted inline refresh ribbon that smoothly reveals during pull/sync with a sweeping
 * light beam and SignaturePulseMark, then settles into a brief green confirmation pill.
 */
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

export interface DashboardSkeletonProps {
  colors: ThemeColors;
  paddingTop?: number;
  paddingHorizontal?: number;
}

/**
 * Layout-mirrored shimmering skeleton replacing the blocking initial loading screen on Home.
 */
export const DashboardSkeleton: React.FC<DashboardSkeletonProps> = React.memo(({
  colors: c,
  paddingTop = 52,
  paddingHorizontal = 16,
}) => {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0.92);

  useEffect(() => {
    if (reduced) {
      pulse.set(0.85);
      return;
    }
    pulse.set(
      withRepeat(
        withSequence(
          withTiming(0.48, { duration: 750, easing: WAVE_EASE }),
          withTiming(0.96, { duration: 750, easing: WAVE_EASE })
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reduced]);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: pulse.get(),
  }));

  return (
    <View style={[styles.skelWrap, { backgroundColor: c.bg, paddingTop, paddingHorizontal }]}>
      <Animated.View style={[styles.skelStack, shimmerStyle]}>
        {/* Header bar */}
        <View style={styles.skelHeader}>
          <View style={[styles.skelAvatar, { backgroundColor: c.card }]} />
          <View style={[styles.skelPill, { width: 140, height: 18, backgroundColor: c.card }]} />
          <View style={{ flex: 1 }} />
          <View style={[styles.skelPill, { width: 84, height: 18, backgroundColor: c.card }]} />
        </View>

        {/* Segment bar */}
        <View style={styles.skelTabs}>
          {[76, 72, 60].map((w, i) => (
            <View key={i} style={[styles.skelPill, { width: w, height: 14, backgroundColor: c.card }]} />
          ))}
        </View>

        {/* Hero balance card */}
        <View style={[styles.skelHero, { backgroundColor: c.cardTotalBg }]}>
          <View style={[styles.skelPill, { width: 110, height: 12, backgroundColor: c.card + '90' }]} />
          <View style={[styles.skelPill, { width: 196, height: 38, marginTop: 12, backgroundColor: c.card + '90' }]} />
          <View style={[styles.skelPill, { width: '100%', height: 40, marginTop: 16, borderRadius: 12, backgroundColor: c.card + '70' }]} />
          <View style={styles.skelHeroFoot}>
            <View style={[styles.skelPill, { width: 88, height: 16, backgroundColor: c.card + '90' }]} />
            <View style={[styles.skelPill, { width: 88, height: 16, backgroundColor: c.card + '90' }]} />
          </View>
        </View>

        {/* 2-up Bento */}
        <View style={styles.skelBentoRow}>
          <View style={[styles.skelBento, { backgroundColor: c.card }]} />
          <View style={[styles.skelBento, { backgroundColor: c.card }]} />
        </View>

        {/* Top spend strip */}
        <View style={[styles.skelStrip, { backgroundColor: c.card }]} />

        {/* Activity rows */}
        <View style={[styles.skelFeed, { backgroundColor: c.card }]}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.skelTxRow, i < 3 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }]}>
              <View style={[styles.skelIcon, { backgroundColor: c.inputBg }]} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={[styles.skelPill, { width: `${55 + (i % 2) * 18}%`, height: 13, backgroundColor: c.inputBg }]} />
                <View style={[styles.skelPill, { width: 72, height: 10, backgroundColor: c.inputBg }]} />
              </View>
              <View style={[styles.skelPill, { width: 64, height: 14, backgroundColor: c.inputBg }]} />
            </View>
          ))}
        </View>
      </Animated.View>
    </View>
  );
});
DashboardSkeleton.displayName = 'DashboardSkeleton';

export interface AnimatedCurrencyTextProps {
  value: number;
  format: (v: number) => string;
  display?: boolean;
  style?: StyleProp<TextStyle>;
  durationMs?: number;
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
}

/**
 * Smoothly rolls displayed currency figures on period switches or live refreshes
 * using cubic ease-out, tabular numerals, and instant fallback under reduced motion.
 */
export const AnimatedCurrencyText: React.FC<AnimatedCurrencyTextProps> = React.memo(({
  value,
  format,
  display,
  style,
  durationMs = 420,
  numberOfLines = 1,
  adjustsFontSizeToFit,
  minimumFontScale,
}) => {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    const start = currentRef.current;
    const end = value;
    if (reduced || !Number.isFinite(start) || !Number.isFinite(end) || Math.abs(end - start) < 0.5) {
      currentRef.current = end;
      setShown(end);
      return;
    }

    let rafId = 0;
    const startTime = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = start + (end - start) * eased;
      currentRef.current = next;
      setShown(t < 1 ? next : end);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, reduced]);

  return (
    <Text
      display={display}
      numeric
      style={style}
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={adjustsFontSizeToFit}
      minimumFontScale={minimumFontScale}
    >
      {format(shown)}
    </Text>
  );
});
AnimatedCurrencyText.displayName = 'AnimatedCurrencyText';

const styles = StyleSheet.create({
  pulseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  skelWrap: {
    flex: 1,
  },
  skelStack: {
    gap: 14,
  },
  skelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  skelAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  skelTabs: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
  },
  skelPill: {
    borderRadius: 999,
  },
  skelHero: {
    borderRadius: 24,
    padding: 18,
  },
  skelHeroFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  skelBentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  skelBento: {
    flex: 1,
    height: 92,
    borderRadius: 18,
  },
  skelStrip: {
    height: 52,
    borderRadius: 16,
  },
  skelFeed: {
    borderRadius: 20,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  skelTxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  skelIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
  },
});
