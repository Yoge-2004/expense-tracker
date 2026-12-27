/**
 * @file AnimatedCurrencyText.tsx
 * @description Smoothly rolls displayed currency figures on period switches or live refreshes
 * using cubic ease-out, tabular numerals, and instant fallback under reduced motion.
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleProp, TextStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { ThemedText as Text } from '../../primitives/ThemedText';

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
