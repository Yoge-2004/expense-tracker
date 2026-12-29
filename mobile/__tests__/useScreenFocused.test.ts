/**
 * @file useScreenFocused.test.ts
 * @description Unit tests verifying focus and blur state transitions in `useScreenFocused`.
 */

const mockFocusState: {
  value: boolean;
  initialized: boolean;
  callback: (() => void | (() => void)) | null;
} = {
  value: false,
  initialized: false,
  callback: null,
};

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: boolean) => {
      if (!mockFocusState.initialized) {
        mockFocusState.value = initial;
        mockFocusState.initialized = true;
      }
      return [
        mockFocusState.value,
        (next: boolean | ((prev: boolean) => boolean)) => {
          mockFocusState.value = typeof next === 'function' ? next(mockFocusState.value) : next;
        },
      ];
    },
    useCallback: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  };
});

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    mockFocusState.callback = cb;
  },
}));

import { useScreenFocused } from '../hooks/useScreenFocused';

describe('useScreenFocused', () => {
  beforeEach(() => {
    mockFocusState.value = false;
    mockFocusState.initialized = false;
    mockFocusState.callback = null;
  });

  it('tracks focus and blur transitions via expo-router useFocusEffect', () => {
    expect(useScreenFocused()).toBe(true);
    expect(typeof mockFocusState.callback).toBe('function');

    const cleanup = mockFocusState.callback?.();
    expect(useScreenFocused()).toBe(true);

    if (typeof cleanup === 'function') cleanup();
    expect(useScreenFocused()).toBe(false);

    mockFocusState.callback?.();
    expect(useScreenFocused()).toBe(true);
  });
});
