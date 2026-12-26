import { ExtractedPalette } from '../services/paletteExtractor';
/**
 * @file AuthContext.tsx
 * @description React Context Provider managing identity state, secure token lifecycle,
 * global currency preference, UI theme switching (Dark / Light), and Biometrics (Face ID / Fingerprint).
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import {
  getSession,
  saveSession,
  clearSession,
  apiRequest,
  getEffectiveApiBaseUrl,
  safeStorageGet,
  safeStorageSet,
  safeStorageDelete,
  isJwtExpired,
  subscribeSessionExpired,
  notifySessionExpired,
} from '../services/api';
import nativeCapture from '../modules/notification-capture';
import { ensurePushPermissionsAndRegister, unregisterPushToken } from '../services/notifications';
import { PreferencesProvider, usePreferences, BackgroundAssetConfig } from './PreferencesContext';
import { useBiometricAuth } from '../hooks/useBiometricAuth';
import { ThemeColors, FontTokens } from '../constants/theme';

export { usePreferences } from './PreferencesContext';

interface AuthResponse {
  token?: string;
  userId?: string | number;
  name?: string;
  profilePictureUrl?: string | null;
  currency?: string;
}

interface AuthStateContextType {
  isLoading: boolean;
  token: string | null;
  userId: string | null;
  userName: string | null;
  profilePicture: string | null;
  updateUserName: (name: string) => Promise<void>;
  updateUserProfile: (params: { name?: string; profilePictureUrl?: string }) => Promise<void>;
  refreshUserProfile: (targetUserId?: string) => Promise<void>;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  loginWithGoogle: (idToken: string, rememberMe?: boolean) => Promise<void>;
  sendSignupOtp: (email: string, name: string) => Promise<void>;
  register: (name: string, username: string, email: string, password: string, otp: string, currency?: string, securityPin?: string) => Promise<void>;
  logout: () => Promise<void>;
  isBiometricsAvailable: boolean;
  isBiometricEnabled: boolean;
  loginWithBiometrics: () => Promise<boolean>;
  toggleBiometrics: (enabled: boolean) => Promise<boolean>;
}

export interface AuthContextType extends AuthStateContextType {
  currency: string;
  theme: 'dark' | 'light';
  toggleTheme: () => Promise<void>;
  updateCurrency: (currency: string) => Promise<void>;
  isStealthMode: boolean;
  toggleStealthMode: () => Promise<void>;
  themeColors: ThemeColors;
  activeFonts: FontTokens;
  backgroundAsset: BackgroundAssetConfig;
}

const AuthContext = createContext<AuthStateContextType | undefined>(undefined);

function AuthInnerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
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

  useEffect(() => {
    return subscribeSessionExpired(() => {
      clearAuthState();
    });
  }, [clearAuthState]);

  const refreshUserProfile = useCallback(async (targetUserId?: string): Promise<void> => {
    const uid = targetUserId || userId;
    if (!uid) return;
    try {
      const profile = await apiRequest<{
        profilePictureUrl?: string | null;
        name?: string;
        currency?: string;
      }>(`/users/${uid}`, { skipCache: true });
      if (profile) {
        if (profile.profilePictureUrl !== undefined) {
          const photo = profile.profilePictureUrl || null;
          setProfilePicture(photo);
          if (photo) {
            await safeStorageSet('user_photo', photo);
          } else {
            await safeStorageDelete('user_photo');
          }
        }
        if (profile.name) {
          setUserName(profile.name);
          await safeStorageSet('user_name', profile.name);
        }
        if (profile.currency) {
          setCurrencyState(profile.currency);
          await safeStorageSet('user_currency', profile.currency);
        }
      }
    } catch (e) {
      console.warn('[AuthContext] Could not refresh user profile:', e);
    }
  }, [userId, setCurrencyState]);

  const initialLoadDoneRef = useRef(false);
  useEffect(() => {
    if (initialLoadDoneRef.current) return;
    initialLoadDoneRef.current = true;
    async function loadSession() {
      try {
        const session = await getSession();

        if (session && session.token && session.userId) {
          setToken(session.token);
          setUserId(session.userId);
          setUserName(session.name);
          setProfilePicture(session.photo || null);

          // Ensure existing logged-in users upgrading from older builds immediately get native background recording.
          try {
            nativeCapture?.setCaptureSession?.(getEffectiveApiBaseUrl(), session.userId, session.token);
          } catch {
            // non-fatal outside native build
          }

          // Proactively sync latest profile picture and profile info from server (matches website behavior)
          refreshUserProfile(session.userId).catch(() => {});
          syncAppearanceFromCloud(session.userId).catch(() => {});
        }

        // Biometrics check runs non-blockingly
        checkBiometricsSupport().catch(() => {});
      } catch (e) {
        console.error('[AuthContext] Critical failure loading session:', e);
      } finally {
        setIsLoading(false);
      }
    }
    void loadSession();
  }, [refreshUserProfile, syncAppearanceFromCloud, checkBiometricsSupport]);

  // Revalidate active JWT when returning to the foreground so expired tokens redirect cleanly.
  const lastSessionValidationRef = useRef(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !token || !userId) return;
      if (isJwtExpired(token)) {
        clearSession()
          .then(() => notifySessionExpired())
          .catch(() => clearAuthState());
        return;
      }
      const now = Date.now();
      if (now - lastSessionValidationRef.current < 15_000) return;
      lastSessionValidationRef.current = now;
      apiRequest(`/users/${userId}`, { skipCache: true }).catch(() => {
        // 401 is handled inside apiRequest via clearSession + notifySessionExpired.
      });
    });
    return () => subscription.remove();
  }, [token, userId, clearAuthState]);

  const applyAuthenticatedSession = useCallback(
    async (data: AuthResponse, rememberMe: boolean, missingCredsMessage: string): Promise<void> => {
      if (!data || !data.token || !data.userId) {
        throw new Error(missingCredsMessage);
      }
      const photo = data.profilePictureUrl || null;
      const displayName = data.name || 'User';
      const uidStr = data.userId.toString();
      await saveSession(data.token, uidStr, displayName, photo, rememberMe);
      if (rememberMe && (await safeStorageGet('biometric_enabled')) === 'true') {
        await saveBiometricCredentials(data.token, uidStr, displayName).catch(() => {});
      }
      setToken(data.token);
      setUserId(uidStr);
      setUserName(displayName);
      setProfilePicture(photo);

      if (data.currency) {
        setCurrencyState(data.currency);
        try {
          await safeStorageSet('user_currency', data.currency);
        } catch (e) {
          console.warn('[AuthContext] Failed saving currency preference:', e);
        }
      }
      syncAppearanceFromCloud(uidStr).catch(() => {});
    },
    [saveBiometricCredentials, setCurrencyState, syncAppearanceFromCloud]
  );

  const loginWithGoogle = useCallback(async (idToken: string, rememberMe: boolean = true): Promise<void> => {
    setIsLoading(true);
    try {
      const data = await apiRequest<AuthResponse>('/auth/oauth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken, rememberMe }),
      });
      await applyAuthenticatedSession(data, rememberMe, 'Google OAuth failed: Incomplete response credentials.');
    } finally {
      setIsLoading(false);
    }
  }, [applyAuthenticatedSession]);

  const login = useCallback(async (email: string, password: string, rememberMe: boolean = true): Promise<void> => {
    setIsLoading(true);
    try {
      const data = await apiRequest<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, rememberMe }),
      });
      await applyAuthenticatedSession(data, rememberMe, 'Authentication response was missing security credentials.');
    } finally {
      setIsLoading(false);
    }
  }, [applyAuthenticatedSession]);

  const sendSignupOtp = useCallback(async (email: string, name: string): Promise<void> => {
    await apiRequest('/auth/signup/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), name: name.trim() }),
    });
  }, []);

  const register = useCallback(async (
    name: string,
    username: string,
    email: string,
    password: string,
    otp: string,
    userCurrency: string = 'INR',
    securityPin?: string
  ): Promise<void> => {
    setIsLoading(true);
    try {
      const sanitizedUsername = (username || name.toLowerCase().replace(/[^a-z0-9_.]/g, '')).trim();
      const payload: Record<string, string> = {
        name: name.trim(),
        username: sanitizedUsername,
        email: email.trim(),
        password,
        otp: (otp || '').trim(),
        currency: userCurrency,
      };
      if (securityPin && securityPin.trim().length === 6) {
        payload.securityPin = securityPin.trim();
      }
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setCurrencyState(userCurrency);
      try {
        await safeStorageSet('user_currency', userCurrency);
      } catch (e) {
        console.warn('[AuthContext] Failed to persist currency:', e);
      }
    } finally {
      setIsLoading(false);
    }
  }, [setCurrencyState]);

  // Ensure push permission is requested once if undetermined and register this phone for server push.
  useEffect(() => {
    if (userId) void ensurePushPermissionsAndRegister(userId);
  }, [userId]);

  const logout = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      // Needs the session, so it must run before the session is cleared.
      if (userId) await unregisterPushToken(userId);
      await clearSession();
      clearAuthState();
    } catch (e) {
      console.error('[AuthContext] Error during logout:', e);
    } finally {
      setIsLoading(false);
    }
  }, [userId, clearAuthState]);

  const updateUserProfile = useCallback(async ({ name, profilePictureUrl }: { name?: string; profilePictureUrl?: string }): Promise<void> => {
    if (!userId) return;
    const body: Record<string, string> = {
      name: (name ?? userName ?? 'User').trim(),
    };
    if (profilePictureUrl !== undefined) {
      body.profilePictureUrl = profilePictureUrl.trim();
    }
    const updated = await apiRequest<{ name?: string; profilePictureUrl?: string | null }>(`/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
    if (updated) {
      if (updated.name) {
        setUserName(updated.name);
        await safeStorageSet('user_name', updated.name);
      }
      if (updated.profilePictureUrl !== undefined) {
        const photo = updated.profilePictureUrl || null;
        setProfilePicture(photo);
        if (photo) {
          await safeStorageSet('user_photo', photo);
        } else {
          await safeStorageDelete('user_photo');
        }
      }
    }
  }, [userId, userName]);

  const updateUserName = useCallback(async (newName: string): Promise<void> => {
    const cleanName = newName.trim();
    if (!cleanName) return;

    if (userId) {
      await apiRequest(`/users/${userId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: cleanName }),
      });
    }

    try {
      await safeStorageSet('user_name', cleanName);
      setUserName(cleanName);
    } catch (e) {
      console.warn('[AuthContext] Failed to save display name:', e);
    }
  }, [userId]);

  const authContextValue = useMemo(() => ({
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
    loginWithBiometrics,
    toggleBiometrics,
  }), [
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
    loginWithBiometrics,
    toggleBiometrics,
  ]);

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  );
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
