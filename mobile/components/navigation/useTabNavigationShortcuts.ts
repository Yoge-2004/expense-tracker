/**
 * @file useTabNavigationShortcuts.ts
 * @description Tab haptic feedback, add-record route reset, and desktop keyboard/mouse navigation shortcuts for `(tabs)/_layout.tsx`.
 */

import { useCallback, useMemo, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { usePathname, useRouter } from 'expo-router';
import {
  useKeyboardShortcuts,
  useMouseSideButtons,
} from '../../hooks/desktop/useDesktopInteractions';

const TAB_ORDER = ['/', '/add-expense', '/subscriptions', '/profile'] as const;

const RESET_ADD_PARAMS = {
  editId: '',
  editType: '',
  editDescription: '',
  editAmount: '',
  editCategoryId: '',
  editDate: '',
  editSource: '',
  editIsRecurring: '',
  editFrequency: '',
  editIntervalDays: '',
  editName: '',
  editTargetAmount: '',
  editCurrentAmount: '',
  editTargetDate: '',
  editRecurringAmount: '',
};

interface UseTabNavigationShortcutsOptions {
  toggleTheme: () => Promise<void> | void;
  toggleStealthMode: () => Promise<void> | void;
}

export function useTabNavigationShortcuts({
  toggleTheme,
  toggleStealthMode,
}: UseTabNavigationShortcutsOptions) {
  const pathname = usePathname();
  const router = useRouter();
  const [shortcutsVisible, setShortcutsVisible] = useState(false);

  const fireTabHaptic = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const navigateAddNew = useCallback(() => {
    fireTabHaptic();
    router.replace({ pathname: '/(tabs)/add-expense', params: RESET_ADD_PARAMS });
  }, [fireTabHaptic, router]);

  const cycleTab = useCallback(
    (delta: 1 | -1) => {
      const currentIdx = Math.max(
        0,
        TAB_ORDER.findIndex((p) => (p === '/' ? pathname === '/' || pathname === '/(tabs)' : pathname.endsWith(p)))
      );
      const next = TAB_ORDER[(currentIdx + delta + TAB_ORDER.length) % TAB_ORDER.length];
      if (next === '/add-expense') navigateAddNew();
      else if (next === '/') router.replace('/(tabs)');
      else if (next === '/subscriptions') router.replace('/(tabs)/subscriptions');
      else router.replace('/(tabs)/profile');
    },
    [navigateAddNew, pathname, router]
  );

  const shortcuts = useMemo(
    () => [
      { key: '1', alt: true, handler: () => router.replace('/(tabs)') },
      { key: '2', alt: true, handler: navigateAddNew },
      { key: 'n', alt: true, handler: navigateAddNew },
      { key: '3', alt: true, handler: () => router.replace('/(tabs)/subscriptions') },
      { key: '4', alt: true, handler: () => router.replace('/(tabs)/profile') },
      { key: 'ArrowLeft', alt: true, handler: () => cycleTab(-1) },
      { key: 'ArrowRight', alt: true, handler: () => cycleTab(1) },
      { key: 't', alt: true, handler: () => { void toggleTheme(); } },
      { key: 's', alt: true, handler: () => { void toggleStealthMode(); } },
      { key: '/', alt: true, handler: () => setShortcutsVisible((prev) => !prev) },
      { key: '?', handler: () => setShortcutsVisible((prev) => !prev) },
      { key: '/', shift: true, handler: () => setShortcutsVisible((prev) => !prev) },
    ],
    [cycleTab, navigateAddNew, router, toggleStealthMode, toggleTheme]
  );

  useKeyboardShortcuts(shortcuts);
  useMouseSideButtons({
    onBack: useCallback(() => {
      if (router.canGoBack()) router.back();
    }, [router]),
  });

  return {
    fireTabHaptic,
    navigateAddNew,
    shortcutsVisible,
    setShortcutsVisible,
  };
}
