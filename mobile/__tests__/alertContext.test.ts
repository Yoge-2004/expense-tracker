/**
 * @file alertContext.test.ts
 * @description Pure Node Jest tests for `AlertProvider`, `useAlert`, and `AlertModalView`
 * covering all haptic branches, animation callbacks, chained alerts, button styles, and error guards.
 */

let mockContextValue: unknown = undefined;
const mockStates: unknown[] = [];
let mockStateIdx = 0;
const mockRefs: Array<{ current: unknown }> = [];
let mockRefIdx = 0;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultVal: unknown) => ({ _currentValue: defaultVal }),
    useContext: () => mockContextValue,
    useState: (initial: unknown) => {
      const idx = mockStateIdx++;
      if (!(idx in mockStates)) {
        mockStates[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (next: unknown) => {
        mockStates[idx] = typeof next === 'function' ? (next as (...mockArgs: unknown[]) => unknown)(mockStates[idx]) : next;
      };
      return [mockStates[idx], setter];
    },
    useRef: (initial: unknown) => {
      const idx = mockRefIdx++;
      if (!(idx in mockRefs)) {
        mockRefs[idx] = { current: initial };
      }
      return mockRefs[idx];
    },
    useCallback: (fn: unknown) => fn,
  };
});

const mockNotifAsync = jest.fn(() => Promise.resolve());
const mockImpactAsync = jest.fn(() => Promise.resolve());
jest.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Error: 'error', Success: 'success', Warning: 'warning' },
  ImpactFeedbackStyle: { Light: 'light' },
  notificationAsync: (...args: unknown[]) => mockNotifAsync(...args),
  impactAsync: (...args: unknown[]) => mockImpactAsync(...args),
}));

jest.mock('../context/auth/AuthContext', () => ({
  useAuth: () => ({ theme: 'dark', themeColors: null }),
}));

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('../components/primitives/ThemedText', () => ({
  ThemedText: 'ThemedText',
}));

import { Animated } from 'react-native';
import { AlertProvider, useAlert } from '../context/alert/AlertContext';
import { AlertModalView } from '../context/alert/AlertModalView';
import { Colors } from '../constants/theme';

describe('AlertContext & AlertModalView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockStateIdx = 0;
    mockRefs.length = 0;
    mockRefIdx = 0;
    mockContextValue = undefined;
    jest.useFakeTimers();
    jest.spyOn(Animated, 'parallel').mockReturnValue({
      start: (cb?: (result: { finished: boolean }) => void) => cb?.({ finished: true }),
      stop: jest.fn(),
      reset: jest.fn(),
    } as unknown as Animated.CompositeAnimation);
    jest.spyOn(Animated, 'timing').mockReturnValue({} as Animated.CompositeAnimation);
    jest.spyOn(Animated, 'spring').mockReturnValue({} as Animated.CompositeAnimation);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('guards useAlert outside provider and returns active value inside provider', () => {
    expect(() => useAlert()).toThrow('useAlert must be used within an AlertProvider');
    mockContextValue = { showAlert: jest.fn(), hideAlert: jest.fn() };
    expect(useAlert()).toBe(mockContextValue);
  });

  it('triggers matching haptics, updates config/visibility, and runs button callbacks', () => {
    const el = (AlertProvider as unknown as (p: { children: null }) => {
      props: { value: { showAlert: (...a: unknown[]) => void; hideAlert: () => void }; children: unknown[] };
    })({ children: null });

    const { showAlert, hideAlert } = el.props.value;
    const modalEl = el.props.children[1] as {
      props: { onButtonPress: (btn: { text: string; onPress?: () => void }) => void };
    };

    showAlert('Err', 'Failed', [], 'error');
    expect(mockNotifAsync).toHaveBeenLastCalledWith('error');
    expect(mockStates[0]).toBe(true);
    expect(mockStates[1]).toEqual({
      title: 'Err',
      message: 'Failed',
      buttons: [{ text: 'OK', style: 'default' }],
      type: 'error',
    });

    showAlert('Del', 'Delete?', [{ text: 'Yes' }], 'destructive');
    expect(mockNotifAsync).toHaveBeenLastCalledWith('error');

    showAlert('Ok', 'Saved', undefined, 'success');
    expect(mockNotifAsync).toHaveBeenLastCalledWith('success');

    showAlert('Warn', 'Low balance', undefined, 'warning');
    expect(mockNotifAsync).toHaveBeenLastCalledWith('warning');

    showAlert('Info', 'Heads up', undefined, 'info');
    expect(mockImpactAsync).toHaveBeenLastCalledWith('light');

    const onPress = jest.fn();
    modalEl.props.onButtonPress({ text: 'Confirm', onPress });
    expect(mockStates[0]).toBe(false);
    jest.advanceTimersByTime(150);
    expect(onPress).toHaveBeenCalledTimes(1);

    hideAlert();
    expect(mockStates[0]).toBe(false);
  });

  it('keeps a chained alert visible when hideAlert animation is interrupted by showAlert', () => {
    const pendingCallbacks: Array<(result: { finished: boolean }) => void> = [];
    jest.spyOn(Animated, 'parallel').mockImplementation(() => {
      let animCb: ((result: { finished: boolean }) => void) | undefined;
      return {
        start: (cb?: (result: { finished: boolean }) => void) => {
          animCb = cb;
          if (cb) pendingCallbacks.push(cb);
        },
        stop: () => {
          animCb?.({ finished: false });
        },
        reset: jest.fn(),
      } as unknown as Animated.CompositeAnimation;
    });

    const el = (AlertProvider as unknown as (p: { children: null }) => {
      props: { value: { showAlert: (...a: unknown[]) => void; hideAlert: () => void }; children: unknown[] };
    })({ children: null });

    const { showAlert } = el.props.value;
    const modalEl = el.props.children[1] as {
      props: { onButtonPress: (btn: { text: string; onPress?: () => void }) => void };
    };

    showAlert('Expense Actions', 'Coffee', [
      {
        text: 'Delete',
        onPress: () => showAlert('Delete Expense?', 'Remove Coffee?', [{ text: 'Delete' }], 'destructive'),
      },
    ]);
    expect(mockStates[0]).toBe(true);

    modalEl.props.onButtonPress({
      text: 'Delete',
      onPress: () => showAlert('Delete Expense?', 'Remove Coffee?', [{ text: 'Delete' }], 'destructive'),
    });

    // At 100ms, the button callback chains showAlert before the 140ms hide animation completes.
    jest.advanceTimersByTime(100);

    // Even if the stale hide callback fires later with finished: true, epoch guard keeps the new alert open.
    pendingCallbacks.forEach((cb) => cb({ finished: true }));

    expect(mockStates[0]).toBe(true);
    expect((mockStates[1] as { title: string }).title).toBe('Delete Expense?');
  });

  it('renders AlertModalView across all alert types and button palettes', () => {
    const fade = new Animated.Value(1);
    const scale = new Animated.Value(1);
    const types = ['success', 'error', 'destructive', 'warning', 'info', 'default'] as const;
    const buttons = [
      { text: 'Primary', style: 'default' as const },
      { text: 'Cancel', style: 'cancel' as const },
      { text: 'Delete', style: 'destructive' as const },
      { text: 'Alt', style: 'secondary' as const },
      { text: 'Ok', style: 'teal' as const },
      { text: 'Accent', style: 'accent' as const },
    ];

    for (const type of types) {
      const node = (AlertModalView as unknown as (p: Record<string, unknown>) => unknown)({
        visible: true,
        config: { title: `T-${type}`, message: `M-${type}`, buttons, type },
        colors: Colors.dark,
        fadeAnim: fade,
        scaleAnim: scale,
        onDismiss: jest.fn(),
        onButtonPress: jest.fn(),
      });
      expect(node).toBeDefined();
    }
  });
});
