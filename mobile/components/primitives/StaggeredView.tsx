/**
 * @module components/StaggeredView
 * @description Staggered entrance animation wrapper that sequences list/card children using
 * index-based delays while respecting `useReducedMotion`.
 *
 * @example
 * ```tsx
 * <StaggeredView index={2}>
 *   <TransactionRow item={expense} />
 * </StaggeredView>
 * ```
 */
import React, { useEffect, useState } from 'react';
import { Animated, ViewStyle, StyleProp } from 'react-native';
import { useReducedMotion } from '../../hooks/desktop/useReducedMotion';

interface StaggeredViewProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  direction?: 'up' | 'down' | 'left' | 'right';
  scale?: boolean;
}

export const StaggeredView: React.FC<StaggeredViewProps> = ({
  children,
  delay = 0,
  duration = 320,
  style,
  direction = 'up',
  scale = true,
}) => {
  const reducedMotion = useReducedMotion();
  const initialTranslate = getInitialTranslate(direction);
  const [fadeAnim] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [translateAnim] = useState(() => new Animated.Value(reducedMotion ? 0 : initialTranslate));
  const [scaleAnim] = useState(() => new Animated.Value(reducedMotion || !scale ? 1 : 0.965));

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;

    if (reducedMotion) {
      fadeAnim.setValue(1);
      translateAnim.setValue(0);
      scaleAnim.setValue(1);
      return;
    }

    timeout = setTimeout(() => {
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration, useNativeDriver: true }),
        Animated.spring(translateAnim, { toValue: 0, friction: 8, tension: 85, useNativeDriver: true }),
        ...(scale ? [Animated.spring(scaleAnim, { toValue: 1, friction: 7, tension: 90, useNativeDriver: true })] : []),
      ]).start();
    }, delay);

    return () => {
      if (timeout) clearTimeout(timeout);
      fadeAnim.stopAnimation();
      translateAnim.stopAnimation();
      scaleAnim.stopAnimation();
    };
  }, [delay, duration, fadeAnim, reducedMotion, scale, scaleAnim, translateAnim]);

  const isHorizontal = direction === 'left' || direction === 'right';

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: fadeAnim,
          transform: isHorizontal
            ? [{ translateX: translateAnim }, { scale: scaleAnim }]
            : [{ translateY: translateAnim }, { scale: scaleAnim }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

function getInitialTranslate(direction: 'up' | 'down' | 'left' | 'right'): number {
  switch (direction) {
    case 'up':
      return 18;
    case 'down':
      return -18;
    case 'left':
      return 18;
    case 'right':
      return -18;
    default:
      return 18;
  }
}
