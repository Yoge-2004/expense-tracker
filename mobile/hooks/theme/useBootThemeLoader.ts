/** Loads cached boot theme snapshots synchronously to prevent flash-of-unstyled-theme on launch. */
import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { ThemeColors } from '../../constants/theme';
import { ExtractedPalette } from '../../services/palette/paletteExtractor';
import { readSavedTheme, safeStorageGet } from '../../services/api';
import { BootTheme, buildBootTheme, readBootTheme, writeBootTheme } from '../../utils/bootTheme';
import { createThemeColors, BackgroundAssetConfig } from '../../context/theme/PreferencesContext';

const bootColors = (snapshot: BootTheme): ThemeColors =>
  createThemeColors(
    snapshot.theme,
    snapshot.customApplied ? snapshot.palette : null,
    snapshot.customApplied ? snapshot.bg?.presetId || 'default' : 'default'
  );

export function useBootThemeLoader() {
  const systemScheme = useColorScheme();
  const systemTheme: 'dark' | 'light' = systemScheme === 'light' ? 'light' : 'dark';

  const [boot] = useState(() => readBootTheme());
  const [themeLoaded, setThemeLoaded] = useState(!!boot);
  const [initialTheme, setInitialTheme] = useState<'dark' | 'light'>(boot?.theme ?? systemTheme);
  const [initialColors, setInitialColors] = useState<ThemeColors>(() =>
    boot ? bootColors(boot) : createThemeColors(systemTheme, null)
  );
  const [initialPalette, setInitialPalette] = useState<ExtractedPalette | null>(boot?.palette ?? null);
  const [initialBgAsset, setInitialBgAsset] = useState<BackgroundAssetConfig | null>(boot?.bg ?? null);
  const [initialCustomApplied, setInitialCustomApplied] = useState<boolean>(boot?.customApplied ?? false);

  useEffect(() => {
    if (boot) return;
    let mounted = true;
    const giveUp = setTimeout(() => {
      if (mounted) setThemeLoaded(true);
    }, 3000);

    Promise.all([
      readSavedTheme().catch(() => null),
      safeStorageGet('app_custom_palette').catch(() => null),
      safeStorageGet('app_bg_asset').catch(() => null),
      safeStorageGet('app_custom_applied').catch(() => null),
    ])
      .then(([saved, savedPalette, savedBackground, savedApplied]) => {
        if (!mounted) return;
        const resolvedTheme = saved === 'light' || saved === 'dark' ? saved : systemTheme;
        let palette: ExtractedPalette | null = null;
        try {
          const parsed = savedPalette ? JSON.parse(savedPalette) : null;
          if (parsed && typeof parsed === 'object') palette = parsed as ExtractedPalette;
        } catch (e) {
          console.debug('[AppLayout] Failed parsing savedPalette:', e);
        }
        let bgConfig: BackgroundAssetConfig | null = null;
        try {
          if (savedBackground) bgConfig = JSON.parse(savedBackground);
        } catch {
          /* ignore */
        }
        const customApplied = savedApplied === 'true';
        const snapshot = buildBootTheme({ theme: resolvedTheme, customApplied, palette, bg: bgConfig });
        writeBootTheme(snapshot);
        setInitialTheme(resolvedTheme);
        setInitialPalette(palette);
        setInitialBgAsset(bgConfig);
        setInitialCustomApplied(customApplied);
        setInitialColors(bootColors(snapshot));
        setThemeLoaded(true);
      })
      .catch(() => {
        if (!mounted) return;
        setInitialTheme(systemTheme);
        setInitialColors(createThemeColors(systemTheme, null));
        setThemeLoaded(true);
      });

    return () => {
      mounted = false;
      clearTimeout(giveUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    themeLoaded,
    initialTheme,
    initialColors,
    initialPalette,
    initialBgAsset,
    initialCustomApplied,
  };
}
