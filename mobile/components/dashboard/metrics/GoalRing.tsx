/**
 * @file GoalRing.tsx
 * @description Reusable SVG circular progress ring for savings goal summaries and cards (SRP).
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ThemedText as Text } from '../../primitives/ThemedText';

interface GoalRingProps {
  ratio: number;
  size: number;
  strokeWidth: number;
  color: string;
  trackColor: string;
  textColor: string;
}

/** Circular SVG progress gauge displaying clamped completion percentage. */
export function GoalRing({
  ratio,
  size,
  strokeWidth,
  color,
  trackColor,
  textColor,
}: GoalRingProps) {
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, ratio));
  const offset = circ * (1 - clamped / 100);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor} strokeWidth={strokeWidth} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          fill="none"
        />
      </Svg>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={styles.ringCenter}>
          <Text numeric style={{ fontSize: size >= 60 ? 13 : 10.5, fontWeight: '800', color: textColor }}>
            {clamped}%
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ringCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
