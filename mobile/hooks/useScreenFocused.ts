/**
 * @file useScreenFocused.ts
 * @description Tracks whether the active Expo Router screen is focused using `expo-router`'s
 * `useFocusEffect` so screens never depend on a mismatched `@react-navigation/native` context.
 */

import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * Returns `true` while the enclosing Expo Router screen is focused and `false` once blurred.
 */
export function useScreenFocused(): boolean {
  const [isFocused, setIsFocused] = useState(true);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => {
        setIsFocused(false);
      };
    }, [])
  );

  return isFocused;
}
