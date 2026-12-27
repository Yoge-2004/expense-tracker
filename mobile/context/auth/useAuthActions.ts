/**
 * @file useAuthActions.ts
 * @description Encapsulates login, Google OAuth, OTP registration, logout, and user profile
 * refresh/update mutations for AuthInnerProvider.
 */

import { useCallback } from 'react';
import {
  saveSession,
  clearSession,
  apiRequest,
  safeStorageGet,
  safeStorageSet,
  safeStorageDelete,
} from '../../services/api';
import { unregisterPushToken } from '../../services/notifications/alerts/notifications';
import { AuthResponse } from './authTypes';

export interface UseAuthActionsParams {
  userId: string | null;
  userName: string | null;
  setIsLoading: (loading: boolean) => void;
  setToken: (token: string | null) => void;
  setUserId: (id: string | null) => void;
  setUserName: (name: string | null) => void;
  setProfilePicture: (photo: string | null) => void;
  clearAuthState: () => void;
  setCurrencyState: (currency: string) => void;
  syncAppearanceFromCloud: (uid: string) => Promise<void>;
  saveBiometricCredentials: (token: string, uid: string, name: string) => Promise<void>;
}

/** Hook encapsulating authentication API mutations and profile synchronization. */
export function useAuthActions({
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
}: UseAuthActionsParams) {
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
          if (photo) await safeStorageSet('user_photo', photo);
          else await safeStorageDelete('user_photo');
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
  }, [userId, setCurrencyState, setProfilePicture, setUserName]);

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
    [saveBiometricCredentials, setCurrencyState, syncAppearanceFromCloud, setToken, setUserId, setUserName, setProfilePicture]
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
  }, [applyAuthenticatedSession, setIsLoading]);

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
  }, [applyAuthenticatedSession, setIsLoading]);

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
      await apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(payload) });

      setCurrencyState(userCurrency);
      try {
        await safeStorageSet('user_currency', userCurrency);
      } catch (e) {
        console.warn('[AuthContext] Failed to persist currency:', e);
      }
    } finally {
      setIsLoading(false);
    }
  }, [setCurrencyState, setIsLoading]);

  const logout = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    try {
      if (userId) await unregisterPushToken(userId);
      await clearSession();
      clearAuthState();
    } catch (e) {
      console.error('[AuthContext] Error during logout:', e);
    } finally {
      setIsLoading(false);
    }
  }, [userId, clearAuthState, setIsLoading]);

  const updateUserProfile = useCallback(async ({ name, profilePictureUrl }: { name?: string; profilePictureUrl?: string }): Promise<void> => {
    if (!userId) return;
    const body: Record<string, string> = { name: (name ?? userName ?? 'User').trim() };
    if (profilePictureUrl !== undefined) body.profilePictureUrl = profilePictureUrl.trim();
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
        if (photo) await safeStorageSet('user_photo', photo);
        else await safeStorageDelete('user_photo');
      }
    }
  }, [userId, userName, setProfilePicture, setUserName]);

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
  }, [userId, setUserName]);

  return {
    refreshUserProfile,
    loginWithGoogle,
    login,
    sendSignupOtp,
    register,
    logout,
    updateUserProfile,
    updateUserName,
  };
}
