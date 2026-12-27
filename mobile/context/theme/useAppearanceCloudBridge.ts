/**
 * @file useAppearanceCloudBridge.ts
 * @description Custom hook managing coalesced, serialized cloud appearance pushes,
 * conflict-safe cloud pulls, and AppState foreground sync for PreferencesContext (SRP).
 */

import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { AppState } from 'react-native';
import { apiRequest, getSession } from '../../services/api';
import type { FontChoice } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/palette/paletteExtractor';
import {
  applyRemoteAppearancePayload,
  pushAppearanceSnapshotToCloud,
  type BackgroundAssetConfig,
  type CloudAppearancePayload,
} from './appearanceCloudSync';

export interface AppearanceSnapshot {
  fontChoice: FontChoice;
  customFontFamily: string | null;
  backgroundAsset: BackgroundAssetConfig;
  customPalette: ExtractedPalette | null;
  theme: 'dark' | 'light';
}

export interface AppearanceOverrides {
  font?: FontChoice;
  customFont?: string | null;
  bg?: BackgroundAssetConfig;
  palette?: ExtractedPalette | null;
  theme?: 'dark' | 'light';
}

interface CloudBridgeSetters {
  setFontChoiceState: Dispatch<SetStateAction<FontChoice>>;
  setCustomFontFamilyState: Dispatch<SetStateAction<string | null>>;
  setTheme: Dispatch<SetStateAction<'dark' | 'light'>>;
  setCustomPaletteState: Dispatch<SetStateAction<ExtractedPalette | null>>;
  setBackgroundAssetState: Dispatch<SetStateAction<BackgroundAssetConfig>>;
  setIsCustomApplied: Dispatch<SetStateAction<boolean>>;
}

/** Coordinates bidirectional cloud appearance synchronization with local-edit precedence. */
export function useAppearanceCloudBridge(
  current: AppearanceSnapshot,
  setters: CloudBridgeSetters
) {
  const latestAppearanceRef = useRef<AppearanceSnapshot>(current);
  useEffect(() => {
    latestAppearanceRef.current = current;
  }, [current.fontChoice, current.customFontFamily, current.backgroundAsset, current.customPalette, current.theme]);

  const settersRef = useRef(setters);
  settersRef.current = setters;

  const pushChainRef = useRef<Promise<void>>(Promise.resolve());
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushWaitersRef = useRef<(() => void)[]>([]);
  const pushInFlightRef = useRef(false);
  const lastLocalEditAtRef = useRef(0);
  const lastCloudPullRef = useRef(0);

  const markLocalEdit = useCallback(() => {
    lastLocalEditAtRef.current = Date.now();
  }, []);

  const pushAppearanceToCloud = useCallback((overrides?: AppearanceOverrides) => {
    if (overrides) {
      if ('font' in overrides && overrides.font !== undefined) {
        latestAppearanceRef.current.fontChoice = overrides.font;
      }
      if ('customFont' in overrides) {
        latestAppearanceRef.current.customFontFamily = overrides.customFont ?? null;
      }
      if ('bg' in overrides && overrides.bg !== undefined) {
        latestAppearanceRef.current.backgroundAsset = overrides.bg;
      }
      if ('palette' in overrides) {
        latestAppearanceRef.current.customPalette = overrides.palette ?? null;
      }
      if ('theme' in overrides && overrides.theme !== undefined) {
        latestAppearanceRef.current.theme = overrides.theme;
      }
    }

    const executeTask = async () => {
      try {
        await pushAppearanceSnapshotToCloud(latestAppearanceRef.current);
      } catch (e) {
        console.warn('[PreferencesContext] Cloud appearance push skipped/failed:', e);
      }
    };

    lastLocalEditAtRef.current = Date.now();
    return new Promise<void>((resolve) => {
      pushWaitersRef.current.push(resolve);
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      pushTimerRef.current = setTimeout(() => {
        pushTimerRef.current = null;
        pushInFlightRef.current = true;
        const waiters = pushWaitersRef.current.splice(0, pushWaitersRef.current.length);
        const next = pushChainRef.current.then(executeTask, executeTask).finally(() => {
          pushInFlightRef.current = false;
          waiters.forEach((done) => done());
        });
        pushChainRef.current = next;
      }, 120);
    });
  }, []);

  const syncAppearanceFromCloud = useCallback(async (explicitUserId?: string | null) => {
    try {
      if (pushTimerRef.current !== null || pushInFlightRef.current) return;
      const editStartedAt = lastLocalEditAtRef.current;
      if (editStartedAt > 0 && Date.now() - editStartedAt < 8_000) return;

      const uid = explicitUserId || (await getSession()).userId;
      if (!uid) return;

      const remote = await apiRequest<CloudAppearancePayload>(`/users/${uid}/appearance`, { skipCache: true });
      if (!remote) return;
      if (pushTimerRef.current !== null || pushInFlightRef.current || lastLocalEditAtRef.current !== editStartedAt) {
        return;
      }

      await applyRemoteAppearancePayload(remote, latestAppearanceRef.current, settersRef.current);
    } catch (e) {
      console.warn('[PreferencesContext] Cloud appearance pull skipped/failed:', e);
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = Date.now();
      if (now - lastCloudPullRef.current < 10_000) return;
      lastCloudPullRef.current = now;
      getSession()
        .then((session) => {
          if (session?.userId) syncAppearanceFromCloud(session.userId).catch(() => {});
        })
        .catch(() => {});
    });
    return () => {
      subscription.remove();
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    };
  }, [syncAppearanceFromCloud]);

  return { latestAppearanceRef, markLocalEdit, pushAppearanceToCloud, syncAppearanceFromCloud };
}
