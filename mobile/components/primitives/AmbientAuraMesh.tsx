/**
 * @file AmbientAuraMesh.tsx
 * @description Static SVG radial-gradient bloom mesh, dot grid, and topographic contour arcs
 * extracted from AmbientAura.tsx (SRP).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { ThemeColors } from '../../constants/theme';

interface AmbientAuraMeshProps {
  meshW: number;
  meshH: number;
  isLight: boolean;
  themeColors: ThemeColors;
}

/** Renders the multi-point SVG radial gradient mesh and fine topographic contour ribbons. */
export const AmbientAuraMesh: React.FC<AmbientAuraMeshProps> = React.memo(({
  meshW,
  meshH,
  isLight,
  themeColors,
}) => {
  const primaryPeak = isLight ? 0.28 : 0.34;
  const accentPeak = isLight ? 0.22 : 0.26;
  const highlightPeak = isLight ? 0.18 : 0.24;
  const ribbonOpacity = isLight ? 0.11 : 0.10;

  return (
    <Svg
      width="100%"
      height="100%"
      viewBox={`0 0 ${meshW} ${meshH}`}
      preserveAspectRatio="xMidYMid slice"
      style={StyleSheet.absoluteFill}
    >
      <Defs>
        <LinearGradient id="auraBaseWash" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={themeColors.cardTotalBg} stopOpacity={isLight ? 0.72 : 0.55} />
          <Stop offset="0.45" stopColor={themeColors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={themeColors.cardHover} stopOpacity={isLight ? 0.65 : 0.45} />
        </LinearGradient>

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
          <Circle cx="14" cy="14" r="1" fill={themeColors.primary} fillOpacity={isLight ? 0.10 : 0.09} />
        </Pattern>
      </Defs>

      <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraBaseWash)" />
      <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraPrimary)" />
      <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraAccent)" />
      <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraHighlight)" />
      <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraSubtleCenter)" />
      <Rect x="0" y="0" width={meshW} height={meshH} fill="url(#auraDotGrid)" />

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
  );
});

AmbientAuraMesh.displayName = 'AmbientAuraMesh';
