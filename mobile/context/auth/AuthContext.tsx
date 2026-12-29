/**
 * @file AuthContext.tsx
 * @description React Context Provider managing identity state, secure token lifecycle,
 * global currency preference, UI theme switching (Dark / Light), and Biometrics (Face ID / Fingerprint).
 */

import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { ExtractedPalette } from '../../services/palette/paletteExtractor';
import { PreferencesProvider, usePreferences, BackgroundAssetConfig } from '../theme/PreferencesContext';
import { useBiometricAuth } from '../../hooks/auth/useBiometricAuth';
import { ThemeColors } from '../../constants/theme';
import { AuthContextType, AuthStateContextType } from './authTypes';
import { useAuthActions } from './useAuthActions';
import { useAuthSessionLifecycle } from './useAuthSessionLifecycle';

export { usePreferences } from '../theme/PreferencesContext';
export type { AuthContextType } from './authTypes';

const AuthContext = createContext<AuthStateContextType | undefined>(undefined);

function AuthInnerProvider({ children }: { children: React.ReactNode }) {
  const [isLoading, setIsLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [profilePicture, setProfilePicture] = useState<string | null>(null);

  const { setCurrencyState, syncAppearanceFromCloud } = usePreferences();

  const clearAuthState = useCallback(() => {
    setToken(null);
    setUserId(null);
    setUserName(null);
    setProfilePicture(null);
  }, []);

  const handleBiometricSessionRestored = useCallback(
    (savedToken: string, savedUserId: string, savedName: string) => {
      setToken(savedToken);
      setUserId(savedUserId);
      setUserName(savedName);
      syncAppearanceFromCloud(savedUserId).catch(() => {});
    },
    [syncAppearanceFromCloud]
  );

  const {
    isBiometricsAvailable,
    isBiometricEnabled,
    biometricLabel,
    biometricIcon,
    checkBiometricsSupport,
    saveBiometricCredentials,
    loginWithBiometrics,
    toggleBiometrics,
  } = useBiometricAuth({
    token,
    userId,
    userName,
    onSessionRestored: handleBiometricSessionRestored,
  });

  const {
    refreshUserProfile,
    loginWithGoogle,
    login,
    sendSignupOtp,
    register,
    logout,
    updateUserProfile,
    updateUserName,
  } = useAuthActions({
    userId,
    userName,
    setIsLoading,
    setToken,
    setUserId,
    setUserName,
    setProfilePicture,
    clearAuthState,
    setCurrencyState,
    syncAppearanceFromCloud,
    saveBiometricCredentials,
  });

  useAuthSessionLifecycle({
    token,
    userId,
    setIsLoading,
    setToken,
    setUserId,
    setUserName,
    setProfilePicture,
    clearAuthState,
    refreshUserProfile,
    syncAppearanceFromCloud,
    checkBiometricsSupport,
  });

  const authContextValue = useMemo(
    () => ({
      isLoading,
      token,
      userId,
      userName,
      profilePicture,
      updateUserName,
      updateUserProfile,
      refreshUserProfile,
      login,
      loginWithGoogle,
      sendSignupOtp,
      register,
      logout,
      isBiometricsAvailable,
      isBiometricEnabled,
      biometricLabel,
      biometricIcon,
      loginWithBiometrics,
      toggleBiometrics,
    }),
    [
      isLoading,
      token,
      userId,
      userName,
      profilePicture,
      updateUserName,
      updateUserProfile,
      refreshUserProfile,
      login,
      loginWithGoogle,
      sendSignupOtp,
      register,
      logout,
      isBiometricsAvailable,
      isBiometricEnabled,
      biometricLabel,
      biometricIcon,
      loginWithBiometrics,
      toggleBiometrics,
    ]
  );

  return <AuthContext.Provider value={authContextValue}>{children}</AuthContext.Provider>;
}

/** Context provider managing authenticated user state, token lifecycle, Google Sign-In, and sign-out cleanup. */
export function AuthProvider({
  children,
  initialTheme,
  initialPalette,
  initialBgAsset,
  initialColors,
  initialCustomApplied,
}: {
  children: React.ReactNode;
  initialTheme?: 'dark' | 'light';
  initialPalette?: ExtractedPalette | null;
  initialBgAsset?: BackgroundAssetConfig | null;
  initialColors?: ThemeColors;
  initialCustomApplied?: boolean;
}) {
  return (
    <PreferencesProvider
      initialTheme={initialTheme}
      initialPalette={initialPalette}
      initialBgAsset={initialBgAsset}
      initialThemeColors={initialColors}
      initialCustomApplied={initialCustomApplied}
    >
      <AuthInnerProvider>{children}</AuthInnerProvider>
    </PreferencesProvider>
  );
}

/** Hook returning the active authentication context (`user`, `signIn`, `signOut`, `refreshUser`). */
export function useAuth(): AuthContextType {
  const auth = useContext(AuthContext);
  const prefs = usePreferences();
  if (!auth) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  const { updateCurrency: prefsUpdateCurrency } = prefs;
  const updateCurrency = useCallback(
    async (code: string) => {
      await prefsUpdateCurrency(code, auth.userId);
    },
    [prefsUpdateCurrency, auth.userId]
  );

  return useMemo(
    () => ({
      ...auth,
      theme: prefs.theme,
      toggleTheme: prefs.toggleTheme,
      currency: prefs.currency,
      updateCurrency,
      isStealthMode: prefs.isStealthMode,
      toggleStealthMode: prefs.toggleStealthMode,
      themeColors: prefs.themeColors,
      activeFonts: prefs.activeFonts,
      backgroundAsset: prefs.backgroundAsset,
    }),
    [
      auth,
      prefs.theme,
      prefs.toggleTheme,
      prefs.currency,
      updateCurrency,
      prefs.isStealthMode,
      prefs.toggleStealthMode,
      prefs.themeColors,
      prefs.activeFonts,
      prefs.backgroundAsset,
    ]
  );
}
