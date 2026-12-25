/**
 * @file StatusBarScrim.tsx
 * @description Edge-to-edge translucent top protection scrim matching the active theme canvas
 * per official Android edge-to-edge guidance so scrolling content never clashes with status bar icons.
 */

import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface StatusBarScrimProps {
  backgroundColor: string;
}

function toRgba(hexOrColor: string, alpha: number): string {
  const m = hexOrColor.match(/^#([0-9a-f]{6})$/i);
  if (m) {
    const h = m[1];
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hexOrColor;
}

export const StatusBarScrim = memo(function StatusBarScrim({ backgroundColor }: StatusBarScrimProps) {
  const insets = useSafeAreaInsets();
  const scrimHeight = Math.max(insets.top, 20) + 24;

  return (
    <View pointerEvents="none" style={[styles.container, { height: scrimHeight }]}>
      <LinearGradient
        colors={[
          toRgba(backgroundColor, 0.98),
          toRgba(backgroundColor, 0.80),
          toRgba(backgroundColor, 0),
        ]}
        locations={[0, 0.62, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
});

StatusBarScrim.displayName = 'StatusBarScrim';

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
});
