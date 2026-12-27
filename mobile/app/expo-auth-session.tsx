/**
 * @module app/expo-auth-session
 * @description OAuth2 redirect callback screen for `expo-auth-session` Google Sign-In flows.
 * Completes the browser auth session handshake and routes the user back to the active app stack.
 *
 * @example
 * // Registered automatically by Expo Router at `/expo-auth-session`
 * // Redirect URI: expensetracker://expo-auth-session
 */
import React, { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/auth/AuthContext';
import { Colors } from '../constants/theme';

WebBrowser.maybeCompleteAuthSession();

/** OAuth2 redirect callback screen completing `expo-auth-session` authentication flows. */
export default function ExpoAuthSessionScreen() {
  const router = useRouter();
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
    // Fallback: If not automatically handled, route back to login
    const timer = setTimeout(() => {
      router.replace('/login');
    }, 1000);
    return () => clearTimeout(timer);
  }, [router]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg }}>
      <ActivityIndicator size="large" color={c.primary} />
    </View>
  );
}
