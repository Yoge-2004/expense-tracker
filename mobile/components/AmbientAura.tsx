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
import Svg, { Circle, Defs, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useOptionalPreferences, BackgroundAssetConfig } from '../context/PreferencesContext';
import { Colors, ThemeColors } from '../constants/theme';

interface AmbientAuraProps {
  /** Optional touch pass-through configuration (defaults to 'none'). */
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  customColors?: ThemeColors;
  theme?: 'dark' | 'light';
  backgroundAsset?: BackgroundAssetConfig;
}

/**
 * Multi-layer atmospheric backdrop:
 * 1. Base tonal diagonal wash (follows theme canvas & cardTotalBg).
 * 2. Soft feathered SVG radial-gradient blooms (primary / bronze accent / sage highlight) — no hard edges on Android.
 * 3. Hairline architectural contour ribbons for quiet luxury depth behind tonal cards.
 * 4. Optional slow breathing drift on the top bloom (native driver, pauses in background / reduced motion).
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

  // Tuned opacities so blooms feel rich and layered on both OLED dark and tinted light without sacrificing contrast
  const primaryPeak = isLight ? 0.28 : 0.34;
  const accentPeak = isLight ? 0.22 : 0.26;
  const highlightPeak = isLight ? 0.18 : 0.24;
  const ribbonOpacity = isLight ? 0.11 : 0.10;
  const meshW = Math.max(width, 360);
  const meshH = Math.max(height, 740);
  const bloomSize = Math.min(meshW, meshH) * 1.15;

  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents={pointerEvents}>
      {/* Optional Custom Background Image / Wallpaper */}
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

      {/* Rich Multi-Point Feathered Mesh + Subtle Contour Lines */}
      {orbsVisible && (
        <>
          <Svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${meshW} ${meshH}`}
            preserveAspectRatio="xMidYMid slice"
            style={StyleSheet.absoluteFill}
          >
            <Defs>
              {/* Diagonal tonal wash grounding the whole canvas */}
              <LinearGradient id="auraBaseWash" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={themeColors.cardTotalBg} stopOpacity={isLight ? 0.72 : 0.55} />
                <Stop offset="0.45" stopColor={themeColors.bg} stopOpacity={0} />
                <Stop offset="1" stopColor={themeColors.cardHover} stopOpacity={isLight ? 0.65 : 0.45} />
              </LinearGradient>

              {/* Soft feathered radial blooms (true circular falloff on native & web) */}
              <RadialGradient id="auraPrimary" cx="82%" cy="10%" rx="72%" ry="46%">
                <Stop offset="0" stopColor={themeColors.primary} stopOpacity={primaryPeak} />
                <Stop offset="0.45" stopColor={themeColors.primary} stopOpacity={primaryPeak * 0.42} />
                <Stop offset="1" stopColor={themeColors.primary} stopOpacity={0} />
              </RadialGradient>

              <RadialGradient id="auraAccent" cx="8%" cy="46%" rx="68%" ry="40%">
                <Stop offset="0" stopColor={themeColors.accent} stopOpacity={accentPeak} />
                <Stop offset="0.5" stopColor={themeColors.accent} stopOpacity={accentPeak * 0.38} />
                <Stop offset="1" stopColor={themeColors.accent} stopOpacity={0} />
              </RadialGradient>

              <RadialGradient id="auraHighlight" cx="86%" cy="84%" rx="65%" ry="40%">
                <Stop offset="0" stopColor={themeColors.highlight} stopOpacity={highlightPeak} />
                <Stop offset="0.5" stopColor={themeColors.highlight} stopOpacity={highlightPeak * 0.35} />
                <Stop offset="1" stopColor={themeColors.highlight} stopOpacity={0} />
              </RadialGradient>

              <RadialGradient id="auraSubtleCenter" cx="35%" cy="16%" rx="50%" ry="30%">
                <Stop offset="0" stopColor={themeColors.accent} stopOpacity={isLight ? 0.12 : 0.15} />
                <Stop offset="1" stopColor={themeColors.accent} stopOpacity={0} />
              </RadialGradient>

              <Pattern id="auraDotGrid" width="28" height="28" patternUnits="userSpaceOnUse">
                <Circle
                  cx="14"
                  cy="14"
                  r="1"
                  fill={themeColors.primary}
                  fillOpacity={isLight ? 0.10 : 0.09}
                />
              </Pattern>
            </Defs>

            <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraBaseWash)" />
            <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraPrimary)" />
            <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraAccent)" />
            <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraHighlight)" />
            <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraSubtleCenter)" />
            <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraDotGrid)" />

            {/* Architectural luxury contour arcs (reminiscent of fine guilloche / metal cards) */}
            <Path
              d={`M -40 ${meshH * 0.18} C ${meshW * 0.28} ${meshH * 0.04}, ${meshW * 0.58} ${meshH * 0.28}, ${meshW + 40} ${meshH * 0.11}`}
              fill="none"
              stroke={themeColors.primary}
              strokeOpacity={ribbonOpacity}
              strokeWidth={1.2}
            />
            <Path
              d={`M -40 ${meshH * 0.22} C ${meshW * 0.32} ${meshH * 0.08}, ${meshW * 0.62} ${meshH * 0.32}, ${meshW + 40} ${meshH * 0.16}`}
              fill="none"
              stroke={themeColors.accent}
              strokeOpacity={ribbonOpacity * 0.85}
              strokeWidth={1}
            />
            <Path
              d={`M -40 ${meshH * 0.72} C ${meshW * 0.25} ${meshH * 0.62}, ${meshW * 0.7} ${meshH * 0.86}, ${meshW + 40} ${meshH * 0.68}`}
              fill="none"
              stroke={themeColors.highlight}
              strokeOpacity={ribbonOpacity * 0.9}
              strokeWidth={1.1}
            />
            <Path
              d={`M -40 ${meshH * 0.76} C ${meshW * 0.22} ${meshH * 0.67}, ${meshW * 0.74} ${meshH * 0.90}, ${meshW + 40} ${meshH * 0.73}`}
              fill="none"
              stroke={themeColors.primary}
              strokeOpacity={ribbonOpacity * 0.65}
              strokeWidth={0.9}
            />
          </Svg>

          {/* Subtle drifting top atmospheric bloom (native transform only, zero re-renders) */}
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
