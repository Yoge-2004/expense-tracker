/**
 * @file _layout.tsx
 * @description Top-level Expo Router Layout and Navigation Graph.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { AuthProvider, useAuth } from '../context/auth/AuthContext';
import { AlertProvider, useAlert } from '../context/alert/AlertContext';
import { UpdateProvider, useUpdate } from '../context/update/UpdateContext';
import { UpdateBanner } from '../components/update/UpdateBanner';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, StatusBar } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as WebBrowser from 'expo-web-browser';
import { useFonts } from 'expo-font';
import { Fraunces_500Medium, Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import {
  HankenGrotesk_400Regular,
  HankenGrotesk_500Medium,
  HankenGrotesk_600SemiBold,
  HankenGrotesk_700Bold,
} from '@expo-google-fonts/hanken-grotesk';
import {
  IBMPlexMono_400Regular,
  IBMPlexMono_500Medium,
  IBMPlexMono_600SemiBold,
} from '@expo-google-fonts/ibm-plex-mono';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AppKeyboardProvider, useOptionalAppKeyboard } from '../context/keyboard/AppKeyboardContext';
import { AppTourProvider } from '../context/onboarding/AppTourContext';
import { AppKeyboardSheet } from '../components/keyboard/AppKeyboardSheet';
import { FloatingCalculator } from '../components/calculator/FloatingCalculator';
import { InteractiveTourOverlay } from '../components/onboarding/InteractiveTourOverlay';
import { GlobalTooltipOverlay } from '../components/ui/GlobalTooltipOverlay';
import { ImmersiveLoader } from '../components/ImmersiveLoader';
import {
  scheduleDailyExpenseReminders,
  getDailyRemindersEnabled,
  scheduleSmartReminders,
  registerIncomingNotificationListener,
} from '../services/notifications/alerts/notifications';
import { startAppBackgroundDaemons } from '../services/backgroundDaemons';
import { usePreferences } from '../context/theme/PreferencesContext';
import { useClipboardSmsWatcher } from '../hooks/capture/useClipboardSmsWatcher';
import { useBootThemeLoader } from '../hooks/theme/useBootThemeLoader';
import { useCursorPreference, useDesktopCursorAndFocusStyles } from '../hooks/desktop/useDesktopInteractions';

WebBrowser.maybeCompleteAuthSession();

function RootLayoutNav() {
  const { token, userId, isLoading, theme, themeColors } = useAuth();
  const { appearanceLoaded, backgroundAsset } = usePreferences();
  const { showAlert } = useAlert();
  const { hasUpdate } = useUpdate();
  const insets = useSafeAreaInsets();
  const appKeyboard = useOptionalAppKeyboard();
  const keyboardInset = appKeyboard?.activeSession ? appKeyboard.keyboardHeight : 0;
  const segments = useSegments();
  const router = useRouter();
  const remindersInitialized = useRef(false);

  useEffect(() => {
    if (isLoading) return;
    const isPublicAuthRoute = ['login', 'register', 'forgot-password', 'expo-auth-session'].includes(segments[0] as string);
    if (!token && !isPublicAuthRoute) {
      remindersInitialized.current = false;
      router.replace('/login');
    } else if (token && isPublicAuthRoute) {
      router.replace('/(tabs)');
    }
  }, [token, isLoading, segments, router]);

  useEffect(() => {
    if (isLoading || !token || remindersInitialized.current) return;
    remindersInitialized.current = true;
    void getDailyRemindersEnabled().then((enabled) => {
      if (enabled) scheduleDailyExpenseReminders().catch(() => {});
    }).catch(() => {});
    scheduleSmartReminders().catch(() => {});
  }, [isLoading, token]);

  useEffect(() => {
    if (isLoading || !token || !userId) return;
    return startAppBackgroundDaemons(userId);
  }, [isLoading, token, userId]);

  useEffect(() => {
    if (isLoading || !token) return;
    const sub = registerIncomingNotificationListener(userId);
    return () => {
      if (sub && typeof sub.remove === 'function') {
        sub.remove();
      }
    };
  }, [isLoading, token, userId]);

  const handleReviewDebit = useCallback(
    (params: { amount: string; description: string; merchant: string }) => {
      router.push({ pathname: '/(tabs)/add-expense', params });
    },
    [router]
  );

  useClipboardSmsWatcher({
    enabled: !isLoading && Boolean(token),
    userId,
    showAlert,
    onReviewDebit: handleReviewDebit,
  });

  const { cursorStyle, customCursor } = useCursorPreference();
  useDesktopCursorAndFocusStyles(themeColors, cursorStyle, customCursor);

  if (isLoading || !appearanceLoaded) {
    return (
      <ImmersiveLoader
        message="Synchronizing Ledger..."
        subMessage="Authenticating secure environment..."
        fullScreen
        customColors={themeColors}
        theme={theme}
        backgroundAsset={backgroundAsset}
      />
    );
  }

  return (
    <AppTourProvider>
      <StatusBar barStyle={theme === 'light' ? 'dark-content' : 'light-content'} />
      <View style={{ flex: 1, paddingBottom: keyboardInset }}>
        <UpdateBanner />
        <SafeAreaInsetsContext.Provider value={hasUpdate ? { ...insets, top: 0 } : insets}>
          <View style={{ flex: 1 }}>
            <ErrorBoundary sectionName="app screen" colors={themeColors}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: themeColors.bg },
                animation: 'fade_from_bottom',
                animationDuration: 240,
              }}
            >
              <Stack.Screen name="login" options={{ animation: 'fade' }} />
              <Stack.Screen name="register" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="forgot-password" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
              <Stack.Screen name="expo-auth-session" options={{ animation: 'fade' }} />
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
            </Stack>
            </ErrorBoundary>
          </View>
        </SafeAreaInsetsContext.Provider>
      </View>
      <InteractiveTourOverlay />
      <FloatingCalculator />
      <AppKeyboardSheet />
      <GlobalTooltipOverlay />
    </AppTourProvider>
  );
}

/** Root Expo Router layout mounting theme, auth, alert, and update providers alongside font loading and splash-screen coordination. */
export default function RootLayout() {
  const {
    themeLoaded,
    initialTheme,
    initialColors,
    initialPalette,
    initialBgAsset,
    initialCustomApplied,
  } = useBootThemeLoader();

  const [fontsLoaded] = useFonts({
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
    IBMPlexMono_400Regular,
    IBMPlexMono_500Medium,
    IBMPlexMono_600SemiBold,
  });

  if (!themeLoaded) {
    return <View style={{ flex: 1, backgroundColor: initialColors.bg }} />;
  }

  if (!fontsLoaded) {
    return (
      <ImmersiveLoader
        message="ExpenseTracker"
        subMessage="Initializing executive command center..."
        fullScreen
        customColors={initialColors}
        theme={initialTheme}
        backgroundAsset={initialBgAsset ?? undefined}
      />
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <ErrorBoundary>
      <AuthProvider
        initialTheme={initialTheme}
        initialPalette={initialPalette}
        initialBgAsset={initialBgAsset}
        initialColors={initialColors}
        initialCustomApplied={initialCustomApplied}
      >
        <AlertProvider>
          <UpdateProvider>
            <AppKeyboardProvider>
              <RootLayoutNav />
            </AppKeyboardProvider>
          </UpdateProvider>
        </AlertProvider>
      </AuthProvider>
    </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
