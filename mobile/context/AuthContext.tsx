import { ExtractedPalette } from '../services/paletteExtractor';
/**
 * @file AuthContext.tsx
 * @description React Context Provider managing identity state, secure token lifecycle,
 * global currency preference, UI theme switching (Dark / Light), and Biometrics (Face ID / Fingerprint).
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import {
  ApiError,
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
import * as LocalAuthentication from 'expo-local-authentication';
import { ensurePushPermissionsAndRegister, unregisterPushToken } from '../services/notifications';
import { PreferencesProvider, usePreferences, BackgroundAssetConfig } from './PreferencesContext';
import { ThemeColors, FontTokens } from '../constants/theme';

export { usePreferences } from './PreferencesContext';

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
  const [isBiometricsAvailable, setIsBiometricsAvailable] = useState(false);
  const [isBiometricEnabled, setIsBiometricEnabled] = useState(false);

  const { setCurrencyState, syncAppearanceFromCloud } = usePreferences();

  const clearAuthState = useCallback(() => {
    setToken(null);
    setUserId(null);
    setUserName(null);
    setProfilePicture(null);
  }, []);

  useEffect(() => {
    return subscribeSessionExpired(() => {
      clearAuthState();
    });
  }, [clearAuthState]);

  const checkBiometricsSupport = async () => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      setIsBiometricsAvailable(hasHardware && isEnrolled);

      const savedPref = await safeStorageGet('biometric_enabled');
      const savedToken = await safeStorageGet('biometric_saved_token');
      const savedUserId = await safeStorageGet('biometric_saved_userId');
      if (savedToken && isJwtExpired(savedToken)) {
        await Promise.all([
          safeStorageDelete('biometric_saved_token'),
          safeStorageDelete('biometric_saved_userId'),
          safeStorageDelete('biometric_saved_name'),
          safeStorageDelete('biometric_enabled'),
        ]);
        setIsBiometricEnabled(false);
        return;
      }
      setIsBiometricEnabled(savedPref === 'true' && !!savedToken && !!savedUserId);
    } catch (e) {
      console.warn('[AuthContext] Error checking biometrics support:', e);
    }
  };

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
  }, [refreshUserProfile, syncAppearanceFromCloud]);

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

  /**
   * Stores a separate credential for biometric unlock.
   * This is called only after the user explicitly enables biometrics.
   */
  const saveBiometricCredentials = async (jwtToken: string, uid: string, name: string) => {
    try {
      await safeStorageSet('biometric_saved_token', jwtToken);
      await safeStorageSet('biometric_saved_userId', uid);
      await safeStorageSet('biometric_saved_name', name || 'User');
      await safeStorageSet('biometric_enabled', 'true');
      setIsBiometricEnabled(true);
    } catch (e) {
      console.warn('[AuthContext] Could not store biometric credentials:', e);
      throw e;
    }
  };

  /**
   * Removes the biometric unlock credential and preference completely.
   */
  const clearBiometricCredentials = async () => {
    await Promise.all([
      safeStorageDelete('biometric_saved_token'),
      safeStorageDelete('biometric_saved_userId'),
      safeStorageDelete('biometric_saved_name'),
      safeStorageDelete('biometric_enabled'),
    ]);
    setIsBiometricEnabled(false);
  };

  interface AuthResponse {
    token?: string;
    userId?: string | number;
    name?: string;
    profilePictureUrl?: string | null;
    currency?: string;
  }

  const loginWithGoogle = useCallback(async (idToken: string, rememberMe: boolean = true): Promise<void> => {
    setIsLoading(true);
    try {
      const data = await apiRequest<AuthResponse>('/auth/oauth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken, rememberMe }),
      });

      if (data && data.token && data.userId) {
        const photo = data.profilePictureUrl || null;
        const displayName = data.name || 'User';
        await saveSession(data.token, data.userId.toString(), displayName, photo, rememberMe);
        if (rememberMe && (await safeStorageGet('biometric_enabled')) === 'true') {
          await saveBiometricCredentials(data.token, data.userId.toString(), displayName).catch(() => {});
        }
        setToken(data.token);
        setUserId(data.userId.toString());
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
        syncAppearanceFromCloud(data.userId.toString()).catch(() => {});
      } else {
        throw new Error('Google OAuth failed: Incomplete response credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [setCurrencyState, syncAppearanceFromCloud]);

  const login = useCallback(async (email: string, password: string, rememberMe: boolean = true): Promise<void> => {
    setIsLoading(true);
    try {
      const data = await apiRequest<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, rememberMe }),
      });

      if (data && data.token && data.userId) {
        const photo = data.profilePictureUrl || null;
        const displayName = data.name || 'User';
        await saveSession(data.token, data.userId.toString(), displayName, photo, rememberMe);
        if (rememberMe && (await safeStorageGet('biometric_enabled')) === 'true') {
          await saveBiometricCredentials(data.token, data.userId.toString(), displayName).catch(() => {});
        }
        setToken(data.token);
        setUserId(data.userId.toString());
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
        syncAppearanceFromCloud(data.userId.toString()).catch(() => {});
      } else {
        throw new Error('Authentication response was missing security credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [setCurrencyState, syncAppearanceFromCloud]);

  const loginWithBiometrics = useCallback(async (): Promise<boolean> => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) return false;

      const savedToken = await safeStorageGet('biometric_saved_token');
      const savedUserId = await safeStorageGet('biometric_saved_userId');
      const savedName = await safeStorageGet('biometric_saved_name');
      const savedPref = await safeStorageGet('biometric_enabled');

      if (savedPref !== 'true' || !savedToken || !savedUserId) return false;
      if (isJwtExpired(savedToken)) {
        await clearBiometricCredentials();
        return false;
      }

      const authRes = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Expense Tracker',
        fallbackLabel: 'Use password',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });

      if (!authRes.success) return false;

      // Verify saved credential is still accepted by the backend when online so revoked sessions don't loop.
      try {
        await apiRequest(`/users/${savedUserId}`, {
          headers: { Authorization: `Bearer ${savedToken}` },
          skipAuthRedirect: true,
          skipCache: true,
        });
      } catch (verifyErr) {
        if (verifyErr instanceof ApiError && (verifyErr.status === 401 || verifyErr.status === 403)) {
          await clearBiometricCredentials();
          throw new Error('Saved biometric session expired or was revoked. Please sign in with your password once.');
        }
      }

      await saveSession(savedToken, savedUserId, savedName || 'User');
      setToken(savedToken);
      setUserId(savedUserId);
      setUserName(savedName || 'User');
      syncAppearanceFromCloud(savedUserId).catch(() => {});
      return true;
    } catch (e) {
      if (e instanceof Error && e.message.includes('revoked')) {
        throw e;
      }
      console.warn('[AuthContext] Biometric login error:', e);
      return false;
    }
  }, [syncAppearanceFromCloud]);

  const toggleBiometrics = useCallback(async (enabled: boolean): Promise<boolean> => {
    try {
      if (enabled) {
        if (!token || !userId) return false;

        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const isEnrolled = await LocalAuthentication.isEnrolledAsync();
        if (!hasHardware || !isEnrolled) return false;

        const authRes = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Confirm biometrics to enable quick unlock',
        });
        if (!authRes.success) return false;

        await saveBiometricCredentials(token, userId, userName || 'User');
        return true;
      }

      await clearBiometricCredentials();
      return true;
    } catch (e) {
      console.warn('[AuthContext] Error toggling biometrics:', e);
      return false;
    }
  }, [token, userId, userName]);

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
        otp: (otp || "").trim(),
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
      setToken(null);
      setUserId(null);
      setUserName(null);
      setProfilePicture(null);
    } catch (e) {
      console.error('[AuthContext] Error during logout:', e);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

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
