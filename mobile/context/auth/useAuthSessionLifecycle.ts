/**
 * @file useAuthSessionLifecycle.ts
 * @description Manages initial session hydration, foreground JWT expiry revalidation,
 * session-expired subscription, and push token registration for AuthInnerProvider.
 */

import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import {
  getSession,
  clearSession,
  apiRequest,
  getEffectiveApiBaseUrl,
  isJwtExpired,
  subscribeSessionExpired,
  notifySessionExpired,
} from '../../services/api';
import nativeCapture from '../../modules/notification-capture';
import { ensurePushPermissionsAndRegister } from '../../services/notifications/alerts/notifications';

export interface UseAuthSessionLifecycleParams {
  token: string | null;
  userId: string | null;
  setIsLoading: (loading: boolean) => void;
  setToken: (token: string | null) => void;
  setUserId: (id: string | null) => void;
  setUserName: (name: string | null) => void;
  setProfilePicture: (photo: string | null) => void;
  clearAuthState: () => void;
  refreshUserProfile: (targetUserId?: string) => Promise<void>;
  syncAppearanceFromCloud: (uid: string) => Promise<void>;
  checkBiometricsSupport: () => Promise<void>;
}

/** Hook encapsulating session boot hydration, foreground JWT checks, and push registration. */
export function useAuthSessionLifecycle({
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
}: UseAuthSessionLifecycleParams) {
  useEffect(() => subscribeSessionExpired(() => clearAuthState()), [clearAuthState]);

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
          try {
            nativeCapture?.setCaptureSession?.(getEffectiveApiBaseUrl(), session.userId, session.token);
          } catch {
            // non-fatal outside native build
          }
          refreshUserProfile(session.userId).catch(() => {});
          syncAppearanceFromCloud(session.userId).catch(() => {});
        }
        checkBiometricsSupport().catch(() => {});
      } catch (e) {
        console.error('[AuthContext] Critical failure loading session:', e);
      } finally {
        setIsLoading(false);
      }
    }
    void loadSession();
  }, [refreshUserProfile, syncAppearanceFromCloud, checkBiometricsSupport, setIsLoading, setToken, setUserId, setUserName, setProfilePicture]);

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

  useEffect(() => {
    if (userId) void ensurePushPermissionsAndRegister(userId);
  }, [userId]);
}
