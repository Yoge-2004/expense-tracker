/**
 * Shared design tokens for the mobile app — Ledger & Lumina identity.
 *
 * Mirrors frontend/css/style.css and motion-extended.css CSS variables so the web and mobile
 * apps stay visually and functionally consistent. Color utilities live in `./themeColorUtils`
 * and typography/layout tokens live in `./themeTypography`.
 */

import { readableTextColor } from './themeColorUtils';

export {
  readableTextColor,
  ensureColorContrast,
  CategoryPalette,
  getCategoryColor,
  buildCategoryPalette,
  getCategoryIconName,
  getCategoryEmoji,
} from './themeColorUtils';
export type { CategoryIconName } from './themeColorUtils';

export { FontPresets, Fonts, typeScale, spacing, radius, hitSlop } from './themeTypography';
export type { FontChoice, FontTokens } from './themeTypography';

export type ThemeName = 'dark' | 'light';

export interface ThemeColors {
  bg: string;
  card: string;
  cardHover: string;
  surface: string;
  surfaceHover: string;
  border: string;
  borderAccent: string;
  ink: string;
  inkDim: string;
  text: string;
  textMuted: string;
  inputBg: string;
  /** Neutral fills for chips, keys and inset panels, derived from the text colour for each theme. */
  fillSubtle: string;
  fillStrong: string;
  /** Keypad-style key background. */
  keyBg: string;
  /** Readable text/icon colour on top of each semantic colour (chosen by contrast, so it follows the palette). */
  onSuccess: string;
  onWarning: string;
  onDanger: string;
  onAccent: string;
  onHighlight: string;
  /** Scrollbar track and thumb, matching the website's custom scrollbar (gold thumb, translucent track). */
  scrollTrack: string;
  scrollThumb: string;
  inputBorder: string;
  primary: string;
  primaryGradientEnd: string;
  onPrimary: string;
  accent: string;
  highlight: string;
  success: string;
  danger: string;
  paletteColors: string[];
  warning: string;
  gold: string;
  oxblood: string;
  teal: string;
  sage: string;
  trackBg: string;
  cardTotalBg: string;
  cardTotalBorder: string;
  cardCountBg: string;
  cardCountBorder: string;
}

type OnColorKey = 'onSuccess' | 'onWarning' | 'onDanger' | 'onAccent' | 'onHighlight';

const BaseColors: Record<ThemeName, Omit<ThemeColors, OnColorKey>> = {
  dark: {
    bg: '#110A14',
    card: '#2C1F33',
    cardHover: '#3A2A43',
    surface: '#362640',
    surfaceHover: '#43304F',
    border: 'rgba(218, 165, 203, 0.20)',
    borderAccent: 'rgba(218, 165, 203, 0.42)',
    ink: '#F6EFF4',
    inkDim: '#BEABBA',
    text: '#F6EFF4',
    textMuted: '#BEABBA',
    inputBg: '#170F1B',
    fillSubtle: 'rgba(218, 165, 203, 0.09)',
    fillStrong: 'rgba(218, 165, 203, 0.20)',
    keyBg: '#2E2036',
    scrollTrack: 'rgba(0, 0, 0, 0.25)',
    scrollThumb: 'rgba(255, 255, 255, 0.22)',
    inputBorder: 'rgba(218, 165, 203, 0.22)',
    primary: '#DAA5CB',
    primaryGradientEnd: '#C388B2',
    onPrimary: '#1F101B',
    accent: '#D2AA87',
    highlight: '#57CA95',
    success: '#57CA95',
    danger: '#F27B8E',
    paletteColors: ['#DAA5CB', '#57CA95', '#D2AA87', '#F27B8E', '#EBB859', '#6CB2EB', '#A78BFA', '#38BDF8', '#FB923C', '#2DD4BF', '#C084FC', '#B6C4AE'],
    warning: '#EBB859',
    gold: '#EBB859',
    oxblood: '#F27B8E',
    teal: '#7EB89E',
    sage: '#57CA95',
    trackBg: 'rgba(218, 165, 203, 0.16)',
    cardTotalBg: '#41264C',
    cardTotalBorder: 'rgba(218, 165, 203, 0.36)',
    cardCountBg: '#442632',
    cardCountBorder: 'rgba(242, 123, 142, 0.34)',
  },
  light: {
    bg: '#E3D4E2',
    card: '#FCF7FB',
    cardHover: '#EDDFEB',
    surface: '#FDF9FC',
    surfaceHover: '#F0E3EE',
    border: 'rgba(109, 59, 94, 0.16)',
    borderAccent: 'rgba(109, 59, 94, 0.34)',
    ink: '#241723',
    inkDim: '#5D485A',
    text: '#241723',
    textMuted: '#5D485A',
    inputBg: '#EBDEEA',
    fillSubtle: 'rgba(109, 59, 94, 0.075)',
    fillStrong: 'rgba(109, 59, 94, 0.16)',
    keyBg: '#FCF7FB',
    scrollTrack: 'rgba(0, 0, 0, 0.04)',
    scrollThumb: 'rgba(17, 17, 19, 0.22)',
    inputBorder: 'rgba(109, 59, 94, 0.22)',
    primary: '#6D3B5E',
    primaryGradientEnd: '#532B47',
    onPrimary: '#FFFFFF',
    accent: '#8E6546',
    highlight: '#1E7A50',
    success: '#1E7A50',
    danger: '#B83248',
    paletteColors: ['#6D3B5E', '#1E7A50', '#8E6546', '#B83248', '#9A5F10', '#1D6FA5', '#6D28D9', '#0E7490', '#C2410C', '#0F766E', '#9D174D', '#4D7C0F'],
    warning: '#9A5F10',
    gold: '#9A5F10',
    oxblood: '#B83248',
    teal: '#3E6E58',
    sage: '#1E7A50',
    trackBg: 'rgba(109, 59, 94, 0.14)',
    cardTotalBg: '#E6CDE3',
    cardTotalBorder: 'rgba(109, 59, 94, 0.28)',
    cardCountBg: '#F3D9CA',
    cardCountBorder: 'rgba(142, 101, 70, 0.26)',
  },
};

/** Adds the readable on-colour tokens, which depend on the final semantic colours. */
export function withOnColors<T extends Omit<ThemeColors, OnColorKey>>(base: T): T & Record<OnColorKey, string> {
  return {
    ...base,
    onSuccess: readableTextColor(base.success),
    onWarning: readableTextColor(base.warning),
    onDanger: readableTextColor(base.danger),
    onAccent: readableTextColor(base.accent),
    onHighlight: readableTextColor(base.highlight),
  };
}

export const Colors: Record<ThemeName, ThemeColors> = {
  dark: withOnColors(BaseColors.dark),
  light: withOnColors(BaseColors.light),
};
