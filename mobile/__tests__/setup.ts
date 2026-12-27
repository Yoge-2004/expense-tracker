// Global test setup for mobile tests

// Mock AsyncStorage using its official Jest mock
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Mock expo-secure-store
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
  isAvailableAsync: jest.fn().mockResolvedValue(true),
}));

// Mock react-native-worklets and react-native-reanimated for Node Jest runs
jest.mock('react-native-worklets', () => ({}));
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View, Text, ScrollView } = require('react-native');
  const builder = () => ({
    duration: () => builder(),
    delay: () => builder(),
    springify: () => builder(),
  });
  return {
    __esModule: true,
    default: {
      View: (props: Record<string, unknown>) => React.createElement(View, props),
      Text: (props: Record<string, unknown>) => React.createElement(Text, props),
      ScrollView: (props: Record<string, unknown>) => React.createElement(ScrollView, props),
      createAnimatedComponent: (component: unknown) => component,
    },
    createAnimatedComponent: (component: unknown) => component,
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    interpolate: (value: number, input: number[], output: number[]) => output[0] ?? value,
    runOnJS: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
    View,
    Text,
    ScrollView,
    Easing: {
      bezier: () => (t: number) => t,
      linear: (t: number) => t,
      cubic: (t: number) => t,
      inOut: (fn: (t: number) => number) => fn,
      out: (fn: (t: number) => number) => fn,
    },
    FadeIn: builder(),
    FadeInDown: builder(),
    FadeOut: builder(),
    FadeOutUp: builder(),
    useSharedValue: (initial: unknown) => {
      let current = initial;
      return {
        get: () => current,
        set: (next: unknown) => {
          current = typeof next === 'function' ? next(current) : next;
        },
        value: current,
      };
    },
    useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
    useReducedMotion: () => false,
    withSpring: (toValue: unknown) => toValue,
    withTiming: (toValue: unknown) => toValue,
    withDelay: (_delay: number, value: unknown) => value,
    withRepeat: (value: unknown) => value,
    withSequence: (...values: unknown[]) => values[values.length - 1],
    cancelAnimation: () => undefined,
    cubicBezier: () => 'ease',
  };
});

// Mock react-native-gesture-handler for Node Jest runs (avoids native/worklet worker crash)
jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  const panBuilder = () => {
    const chain: Record<string, (...args: unknown[]) => unknown> = {};
    for (const method of ['enabled', 'activeOffsetX', 'activeOffsetY', 'failOffsetX', 'failOffsetY', 'onBegin', 'onStart', 'onUpdate', 'onEnd', 'onFinalize', 'runOnJS']) {
      chain[method] = () => chain;
    }
    return chain;
  };
  return {
    Gesture: {
      Pan: panBuilder,
      Tap: panBuilder,
      LongPress: panBuilder,
    },
    GestureDetector: ({ children }: { children?: unknown }) => children ?? null,
    GestureHandlerRootView: ({ children, ...props }: Record<string, unknown>) =>
      React.createElement(View, props, children),
  };
});

// Suppress console.warn from mocked modules during tests
const originalWarn = console.warn;
console.warn = (...args) => {
  // Suppress known noisy warnings from expo modules during testing
  if (typeof args[0] === 'string' && args[0].includes('[Currency]')) return;
  if (typeof args[0] === 'string' && args[0].includes('[AuthContext]')) return;
  originalWarn(...args);
};
