/**
 * @file AmbientAura.tsx
 * @description Rich, theme-reactive atmospheric mesh background rendered with SVG radial gradients
 * and delicate topographic contour lines so native Android, iOS, and web all share genuine visual depth
 * without relying on web-only CSS blur filters.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Image,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type ImageStyle,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useOptionalPreferences, BackgroundAssetConfig } from '../../context/theme/PreferencesContext';
import { Colors, ThemeColors } from '../../constants/theme';
import { AmbientAuraMesh } from './AmbientAuraMesh';

interface AmbientAuraProps {
  /** Optional touch pass-through configuration (defaults to 'none'). */
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  customColors?: ThemeColors;
  theme?: 'dark' | 'light';
  backgroundAsset?: BackgroundAssetConfig;
}

/**
 * Multi-layer atmospheric backdrop:
 * 1. Base tonal diagonal wash and feathered SVG radial-gradient blooms (delegated to AmbientAuraMesh).
 * 2. Optional custom wallpaper image with blur & overlay tint.
 * 3. Optional slow breathing drift on the top bloom (native driver, pauses in background / reduced motion).
 */
export const AmbientAura: React.FC<AmbientAuraProps> = React.memo(({
  pointerEvents = 'none',
  customColors,
  theme: propTheme,
  backgroundAsset: propBackgroundAsset,
}) => {
  const prefs = useOptionalPreferences();
  const theme = propTheme || prefs?.theme || 'dark';
  const themeColors = customColors || prefs?.themeColors || Colors[theme];
  const isCustomApplied = prefs?.isCustomApplied ?? false;
  const backgroundAsset =
    propBackgroundAsset ||
    (isCustomApplied ? prefs?.backgroundAsset : undefined) ||
    { type: 'preset', presetId: 'default' };

  const { width, height } = useWindowDimensions();
  const isLight = theme === 'light';
  const [reduceMotion, setReduceMotion] = useState(false);

  const orbsVisible = backgroundAsset.type === 'preset';
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  const driftAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(enabled);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion || !orbsVisible || !appActive) {
      driftAnim.stopAnimation();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(driftAnim, { toValue: 1, duration: 10000, useNativeDriver: true }),
        Animated.timing(driftAnim, { toValue: 0, duration: 10000, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, orbsVisible, appActive, driftAnim]);

  const bloomX = driftAnim.interpolate({ inputRange: [0, 1], outputRange: [-14, 18] });
  const bloomY = driftAnim.interpolate({ inputRange: [0, 1], outputRange: [-10, 16] });
  const bloomScale = driftAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.08, 1] });

  const hasCustomBg = backgroundAsset.type === 'custom' && !!backgroundAsset.uri;
  const meshW = Math.max(width, 360);
  const meshH = Math.max(height, 740);
  const bloomSize = Math.min(meshW, meshH) * 1.15;

  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents={pointerEvents}>
      {hasCustomBg && (
        <>
          <Image
            source={{ uri: backgroundAsset.uri }}
            style={[
              StyleSheet.absoluteFill,
              Platform.OS === 'web' && (backgroundAsset.blurIntensity ?? 0) > 0
                ? ({ filter: `blur(${Math.round(backgroundAsset.blurIntensity ?? 0)}px)` } as unknown as ImageStyle)
                : null,
            ]}
            blurRadius={Platform.OS === 'web' ? 0 : Math.round(backgroundAsset.blurIntensity ?? 0)}
            resizeMode="cover"
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: isLight ? themeColors.card : themeColors.bg,
                opacity: backgroundAsset.overlayOpacity ?? 0.35,
              },
            ]}
          />
        </>
      )}

      {orbsVisible && (
        <>
          <AmbientAuraMesh meshW={meshW} meshH={meshH} isLight={isLight} themeColors={themeColors} />
          <Animated.View
            style={[
              styles.driftingLayer,
              {
                width: bloomSize,
                height: bloomSize,
                top: -bloomSize * 0.42,
                right: -bloomSize * 0.32,
                transform: [
                  { translateX: bloomX },
                  { translateY: bloomY },
                  { scale: bloomScale },
                ],
              },
            ]}
          >
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Defs>
                <RadialGradient id="auraDriftGlow" cx="50%" cy="50%" rx="50%" ry="50%">
                  <Stop offset="0" stopColor={themeColors.primary} stopOpacity={isLight ? 0.18 : 0.22} />
                  <Stop offset="0.55" stopColor={themeColors.accent} stopOpacity={isLight ? 0.08 : 0.10} />
                  <Stop offset="1" stopColor={themeColors.primary} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="100" fill="url(#auraDriftGlow)" />
            </Svg>
          </Animated.View>
        </>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  driftingLayer: {
    position: 'absolute',
  },
});

AmbientAura.displayName = 'AmbientAura';
