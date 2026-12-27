/**
 * Typography presets, spacing, border radius, and touch-target tokens (SRP).
 */

export type FontChoice = 'grotesk' | 'fraunces' | 'mono' | 'system' | 'custom';

export interface FontTokens {
  display: string;
  displaySemiBold: string;
  body: string;
  bodyMedium: string;
  bodySemiBold: string;
  bodyBold: string;
  mono: string;
  monoMedium: string;
  monoSemiBold: string;
}

export const FontPresets: Record<FontChoice, FontTokens> = {
  grotesk: {
    display: 'HankenGrotesk_700Bold',
    displaySemiBold: 'HankenGrotesk_600SemiBold',
    body: 'HankenGrotesk_400Regular',
    bodyMedium: 'HankenGrotesk_500Medium',
    bodySemiBold: 'HankenGrotesk_600SemiBold',
    bodyBold: 'HankenGrotesk_700Bold',
    mono: 'IBMPlexMono_400Regular',
    monoMedium: 'IBMPlexMono_500Medium',
    monoSemiBold: 'IBMPlexMono_600SemiBold',
  },
  fraunces: {
    display: 'Fraunces_600SemiBold',
    displaySemiBold: 'Fraunces_500Medium',
    body: 'HankenGrotesk_400Regular',
    bodyMedium: 'HankenGrotesk_500Medium',
    bodySemiBold: 'HankenGrotesk_600SemiBold',
    bodyBold: 'HankenGrotesk_700Bold',
    mono: 'IBMPlexMono_400Regular',
    monoMedium: 'IBMPlexMono_500Medium',
    monoSemiBold: 'IBMPlexMono_600SemiBold',
  },
  mono: {
    display: 'IBMPlexMono_600SemiBold',
    displaySemiBold: 'IBMPlexMono_500Medium',
    body: 'IBMPlexMono_400Regular',
    bodyMedium: 'IBMPlexMono_500Medium',
    bodySemiBold: 'IBMPlexMono_600SemiBold',
    bodyBold: 'IBMPlexMono_600SemiBold',
    mono: 'IBMPlexMono_400Regular',
    monoMedium: 'IBMPlexMono_500Medium',
    monoSemiBold: 'IBMPlexMono_600SemiBold',
  },
  system: {
    display: 'System',
    displaySemiBold: 'System',
    body: 'System',
    bodyMedium: 'System',
    bodySemiBold: 'System',
    bodyBold: 'System',
    mono: 'System',
    monoMedium: 'System',
    monoSemiBold: 'System',
  },
  custom: {
    display: 'System',
    displaySemiBold: 'System',
    body: 'System',
    bodyMedium: 'System',
    bodySemiBold: 'System',
    bodyBold: 'System',
    mono: 'IBMPlexMono_400Regular',
    monoMedium: 'IBMPlexMono_500Medium',
    monoSemiBold: 'IBMPlexMono_600SemiBold',
  },
};

export const Fonts: FontTokens = FontPresets.grotesk;

/** Canonical type-scale tokens (dp/pt) so screens avoid arbitrary font sizes. */
export const typeScale = {
  micro: 11,
  caption: 12,
  label: 13,
  body: 15,
  title: 20,
  display: 32,
} as const;

/** Canonical spacing, corner-radius, and minimum touch-target tokens. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  sheet: 26,
  pill: 999,
} as const;

export const hitSlop = {
  sm: { top: 8, right: 8, bottom: 8, left: 8 },
  md: { top: 10, right: 10, bottom: 10, left: 10 },
} as const;
