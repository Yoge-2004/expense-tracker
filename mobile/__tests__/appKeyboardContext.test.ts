/**
 * @file appKeyboardContext.test.ts
 * @description Unit tests for `AppKeyboardProvider`, `useOptionalAppKeyboard`,
 * `AppKeypadView`, and `AppKeyboardSheet` lifecycle, key dispatch, and Android
 * hardware back-button dismissal.
 */

const mockStates: unknown[] = [];
const mockRefs: Array<{ current: unknown }> = [];
const mockEffects: Array<() => void | (() => void)> = [];
let mockStateIdx = 0;
let mockRefIdx = 0;
let mockContextVal: unknown = null;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultVal: unknown) => ({ _currentValue: defaultVal, Provider: 'Provider' }),
    useContext: () => mockContextVal,
    useState: (initial: unknown) => {
      const idx = mockStateIdx++;
      if (!(idx in mockStates)) {
        mockStates[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (next: unknown) => {
        mockStates[idx] =
          typeof next === 'function'
            ? (next as (...mockArgs: unknown[]) => unknown)(mockStates[idx])
            : next;
      };
      return [mockStates[idx], setter];
    },
    useRef: (initial: unknown) => {
      const idx = mockRefIdx++;
      if (!mockRefs[idx]) {
        mockRefs[idx] = { current: initial };
      }
      return mockRefs[idx];
    },
    useMemo: (fn: () => unknown) => fn(),
    useCallback: (fn: unknown) => fn,
    useEffect: (fn: () => void | (() => void)) => {
      mockEffects.push(fn);
    },
  };
});

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('../context/auth/AuthContext', () => ({
  useAuth: () => ({
    theme: 'dark',
    themeColors: {
      bg: '#111116',
      card: '#1a1a22',
      surface: '#24242f',
      text: '#f5f5f7',
      textMuted: '#a0a0b0',
      border: '#2f2f3d',
      primary: '#d4af37',
      onPrimary: '#111116',
    },
  }),
}));

jest.mock('../components/primitives/ThemedText', () => ({
  ThemedText: 'ThemedText',
}));

import React from 'react';
import { BackHandler, Keyboard, Platform } from 'react-native';
import {
  AppKeyboardProvider,
  useOptionalAppKeyboard,
  type ActiveInputSession,
  type AppKeyboardContextValue,
} from '../context/keyboard/AppKeyboardContext';
import { AppKeypadView } from '../components/keyboard/AppKeypadView';
import { AppKeyboardSheet } from '../components/keyboard/AppKeyboardSheet';
import { Colors } from '../constants/theme';

function renderProvider(): AppKeyboardContextValue {
  mockStateIdx = 0;
  mockRefIdx = 0;
  mockEffects.length = 0;
  const el = AppKeyboardProvider({ children: null }) as React.ReactElement<{
    value: AppKeyboardContextValue;
  }>;
  return el.props.value;
}

describe('AppKeyboardProvider & keyboard components', () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockRefs.length = 0;
    mockEffects.length = 0;
    mockStateIdx = 0;
    mockRefIdx = 0;
    mockContextVal = null;
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('returns null from useOptionalAppKeyboard outside provider and value inside', () => {
    expect(useOptionalAppKeyboard()).toBeNull();
    const fakeCtx = { isTouchOverrideEnabled: true } as AppKeyboardContextValue;
    mockContextVal = fakeCtx;
    expect(useOptionalAppKeyboard()).toBe(fakeCtx);
  });

  it('focuses an input without blurring via Keyboard.dismiss, dispatches keys, syncs value, and submits', () => {
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
    const onChangeText = jest.fn();
    const onSubmitEditing = jest.fn();
    const blur = jest.fn();

    const ctx = renderProvider();
    expect(ctx.isTouchOverrideEnabled).toBe(true);

    const session: ActiveInputSession = {
      id: 'amount-input',
      mode: 'decimal',
      value: '12',
      maxLength: 6,
      returnKeyType: 'done',
      onChangeText,
      onSubmitEditing,
      blur,
    };

    ctx.focusInput(session);
    expect(dismissSpy).not.toHaveBeenCalled();

    ctx.dispatchKey({ type: 'insert', text: '.' });
    ctx.dispatchKey({ type: 'insert', text: '5' });
    expect(onChangeText).toHaveBeenNthCalledWith(1, '12.');
    expect(onChangeText).toHaveBeenNthCalledWith(2, '12.5');

    ctx.syncInputValue('other-id', '99');
    ctx.syncInputValue('amount-input', '12.50');
    ctx.dispatchKey({ type: 'backspace' });
    expect(onChangeText).toHaveBeenLastCalledWith('12.5');

    ctx.submitActive();
    expect(blur).toHaveBeenCalledTimes(1);
    expect(onSubmitEditing).toHaveBeenCalledTimes(1);

    // Subsequent dispatch after submit is a safe no-op.
    ctx.dispatchKey({ type: 'insert', text: '9' });
    expect(onChangeText).toHaveBeenCalledTimes(3);
  });

  it('registers Android hardware back handler to dismiss active keyboard and cleans up', () => {
    const removeMock = jest.fn();
    let backCallback: (() => boolean) | null = null;
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_evt, cb) => {
      backCallback = cb;
      return { remove: removeMock };
    });

    const blur = jest.fn();
    let ctx = renderProvider();
    ctx.focusInput({ id: 'desc', mode: 'qwerty', value: 'Coffee', blur });

    ctx = renderProvider();
    expect(ctx.activeSession?.id).toBe('desc');
    const cleanups = mockEffects.map((effect) => effect()).filter(Boolean);
    expect(backCallback).not.toBeNull();
    expect(backCallback!()).toBe(true);
    expect(blur).toHaveBeenCalledTimes(1);

    cleanups.forEach((fn) => typeof fn === 'function' && fn());
    expect(removeMock).toHaveBeenCalledTimes(1);
  });

  it('ignores focusInput when touch override is disabled on desktop web and supports blurInput', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const ctxDesktop = renderProvider();
    expect(ctxDesktop.isTouchOverrideEnabled).toBe(false);
    ctxDesktop.focusInput({ id: 'web-input', mode: 'qwerty', value: '', blur: jest.fn() });
    expect(renderProvider().activeSession).toBeNull();

    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    mockStates.length = 0;
    mockRefs.length = 0;
    const ctxIos = renderProvider();
    ctxIos.focusInput({ id: 'ios-input', mode: 'qwerty', value: 'hi', blur: jest.fn() });
    ctxIos.blurInput('wrong-id');
    expect(renderProvider().activeSession?.id).toBe('ios-input');
    ctxIos.blurInput('ios-input');
    expect(renderProvider().activeSession).toBeNull();
  });

  it('renders AppKeypadView and AppKeyboardSheet cleanly when active or idle', () => {
    const keypadEl = AppKeypadView({
      mode: 'decimal',
      colors: Colors.dark,
      submitLabel: 'Done',
      onKey: jest.fn(),
      onSubmit: jest.fn(),
    });
    expect(keypadEl).toBeTruthy();

    mockContextVal = null;
    expect(AppKeyboardSheet()).toBeNull();

    mockContextVal = {
      isTouchOverrideEnabled: true,
      activeSession: {
        id: 'sheet-input',
        mode: 'qwerty',
        value: 'Rent',
        returnKeyType: 'search',
        blur: jest.fn(),
      },
      focusInput: jest.fn(),
      syncInputValue: jest.fn(),
      blurInput: jest.fn(),
      dispatchKey: jest.fn(),
      submitActive: jest.fn(),
      dismissKeyboard: jest.fn(),
    } satisfies AppKeyboardContextValue;
    const sheetEl = AppKeyboardSheet();
    expect(sheetEl).toBeTruthy();
  });
});
