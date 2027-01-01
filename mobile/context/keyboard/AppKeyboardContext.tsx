/**
 * @file AppKeyboardContext.tsx
 * @description Global provider coordinating the app-owned soft keyboard on mobile
 * and touch-first web devices so the OS virtual keyboard stays suppressed inside
 * `ThemedTextInput` fields while reporting live keyboard height for viewport avoidance.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BackHandler, Platform, type TextInputProps } from 'react-native';
import {
  applyKeyInput,
  type AppKeyboardMode,
  type KeyAction,
} from '../../components/keyboard/keyboardLayouts';

export interface ActiveInputSession {
  id: string;
  mode: AppKeyboardMode;
  value: string;
  maxLength?: number;
  returnKeyType?: TextInputProps['returnKeyType'];
  onChangeText?: (next: string) => void;
  onSubmitEditing?: () => void;
  blur: () => void;
}

export interface AppKeyboardContextValue {
  /** True on Android/iOS or coarse-pointer touch web devices. */
  isTouchOverrideEnabled: boolean;
  /** Currently focused input session, or null when the keyboard is hidden. */
  activeSession: ActiveInputSession | null;
  /** Measured height (dp) of the currently visible in-app keyboard sheet, or 0 when hidden. */
  keyboardHeight: number;
  reportKeyboardHeight: (height: number) => void;
  focusInput: (session: ActiveInputSession) => void;
  syncInputValue: (id: string, value: string) => void;
  blurInput: (id: string) => void;
  dispatchKey: (action: KeyAction) => void;
  submitActive: () => void;
  dismissKeyboard: () => void;
}

const AppKeyboardContext = createContext<AppKeyboardContextValue | null>(null);

/** Detects whether the current runtime is a mobile or coarse-pointer touch device. */
export function detectTouchKeyboardOverride(): boolean {
  if (Platform.OS === 'android' || Platform.OS === 'ios') return true;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(pointer: coarse)').matches;
  }
  return false;
}

/** Provides global state and dispatch actions for the in-app touch keyboard. */
export function AppKeyboardProvider({ children }: { children: React.ReactNode }) {
  const isTouchOverrideEnabled = useMemo(() => detectTouchKeyboardOverride(), []);
  const [activeSession, setActiveSession] = useState<ActiveInputSession | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const sessionRef = useRef<ActiveInputSession | null>(null);

  const setSession = useCallback((next: ActiveInputSession | null) => {
    sessionRef.current = next;
    setActiveSession(next);
    if (!next) {
      setKeyboardHeight(0);
    }
  }, []);

  const reportKeyboardHeight = useCallback((height: number) => {
    const rounded = Number.isFinite(height) && height > 0 ? Math.ceil(height) : 0;
    setKeyboardHeight((prev) => (Math.abs(prev - rounded) >= 2 ? rounded : prev));
  }, []);

  const focusInput = useCallback(
    (session: ActiveInputSession) => {
      if (!isTouchOverrideEnabled) return;
      setSession(session);
    },
    [isTouchOverrideEnabled, setSession]
  );

  const syncInputValue = useCallback((id: string, value: string) => {
    const current = sessionRef.current;
    if (!current || current.id !== id || current.value === value) return;
    const updated = { ...current, value };
    sessionRef.current = updated;
    setActiveSession(updated);
  }, []);

  const blurInput = useCallback(
    (id: string) => {
      if (sessionRef.current?.id === id) {
        setSession(null);
      }
    },
    [setSession]
  );

  const dismissKeyboard = useCallback(() => {
    const current = sessionRef.current;
    setSession(null);
    current?.blur();
  }, [setSession]);

  const dispatchKey = useCallback((action: KeyAction) => {
    const current = sessionRef.current;
    if (!current) return;
    const nextValue = applyKeyInput(current.value, action, {
      mode: current.mode,
      maxLength: current.maxLength,
    });
    const updated = { ...current, value: nextValue };
    sessionRef.current = updated;
    setActiveSession(updated);
    current.onChangeText?.(nextValue);
  }, []);

  const submitActive = useCallback(() => {
    const current = sessionRef.current;
    if (!current) return;
    setSession(null);
    current.blur();
    current.onSubmitEditing?.();
  }, [setSession]);

  useEffect(() => {
    if (!activeSession || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissKeyboard();
      return true;
    });
    return () => sub.remove();
  }, [activeSession, dismissKeyboard]);

  const value = useMemo<AppKeyboardContextValue>(
    () => ({
      isTouchOverrideEnabled,
      activeSession,
      keyboardHeight,
      reportKeyboardHeight,
      focusInput,
      syncInputValue,
      blurInput,
      dispatchKey,
      submitActive,
      dismissKeyboard,
    }),
    [
      isTouchOverrideEnabled,
      activeSession,
      keyboardHeight,
      reportKeyboardHeight,
      focusInput,
      syncInputValue,
      blurInput,
      dispatchKey,
      submitActive,
      dismissKeyboard,
    ]
  );

  return <AppKeyboardContext.Provider value={value}>{children}</AppKeyboardContext.Provider>;
}

/** Returns the active keyboard context if mounted inside `AppKeyboardProvider`, or `null` otherwise. */
export function useOptionalAppKeyboard(): AppKeyboardContextValue | null {
  return useContext(AppKeyboardContext);
}
