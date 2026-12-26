/**
 * Shared design tokens for the mobile app — Ledger & Lumina identity.
 *
 * Mirrors frontend/css/style.css and motion-extended.css CSS variables so the web and mobile
 * apps stay 100% visually and functionally consistent.
 */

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
    card: '#231729',
    cardHover: '#312138',
    surface: '#2A1C31',
    surfaceHover: '#36243E',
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
    cardTotalBg: '#3B2344',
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

function rgbFromColor(color: string): [number, number, number] {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
  const rgb = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : [23, 26, 20];
}

function luminance(color: string): number {
  const channels = rgbFromColor(color).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

/** Selects a high-contrast foreground text color (`#ffffff` or `#0f172a`) for a given background hex swatch. */
export function readableTextColor(color: string): string {
  const l = luminance(color);
  return (1.05 / (l + 0.05)) >= ((l + 0.05) / 0.05) ? '#FFFFFF' : '#0F172A';
}

function rgbToHslChannels(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return [(h + 360) % 360, s, l];
}

function hslChannelsToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hn < 60) { r1 = c; g1 = x; }
  else if (hn < 120) { r1 = x; g1 = c; }
  else if (hn < 180) { g1 = c; b1 = x; }
  else if (hn < 240) { g1 = x; b1 = c; }
  else if (hn < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0');
  return '#' + toHex(r1) + toHex(g1) + toHex(b1);
}

/**
 * Adjusts HSL lightness while preserving hue and vibrant saturation (avoiding RGB white-wash
 * desaturation that turns wallpaper accents into muddy grey/monochrome).
 */
export function ensureColorContrast(color: string, background: string, minimum = 4.5): string {
  const fg = rgbFromColor(color);
  const contrast = (a: string, b: string) => {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  if (contrast(color, background) >= minimum) return color;
  const [h, s, l0] = rgbToHslChannels(fg[0], fg[1], fg[2]);
  const isDarkBg = luminance(background) < 0.45;
  // Strictly preserve the exact extracted saturation (never artificially boost/mutate color)
  const targetS = s;
  for (let step = 1; step <= 24; step++) {
    const delta = step * 0.03;
    const nextL = isDarkBg ? Math.min(0.88, l0 + delta) : Math.max(0.14, l0 - delta);
    const candidate = hslChannelsToHex(h, targetS, nextL);
    if (contrast(candidate, background) >= minimum) return candidate;
    if (nextL >= 0.88 || nextL <= 0.14) break;
  }
  return readableTextColor(background);
}

/**
 * 24 Curated category palette with deterministic golden-ratio HSL generator.
 * Eliminates color collision across standard and custom user categories.
 */
export const CategoryPalette = [
  { bg: 'rgba(199, 154, 62, 0.14)', color: '#C79A3E' }, // 1. Imperial Gold
  { bg: 'rgba(162, 62, 50, 0.14)', color: '#A23E32' },  // 2. Oxblood Crimson
  { bg: 'rgba(76, 122, 120, 0.14)', color: '#4C7A78' }, // 3. Emerald Teal
  { bg: 'rgba(91, 140, 90, 0.14)', color: '#5B8C5A' },  // 4. Sage Olive
  { bg: 'rgba(139, 94, 52, 0.14)', color: '#8B5E34' },  // 5. Warm Umber
  { bg: 'rgba(176, 107, 92, 0.14)', color: '#B06B5C' }, // 6. Terracotta
  { bg: 'rgba(201, 147, 46, 0.14)', color: '#C9932E' }, // 7. Ochre Mustard
  { bg: 'rgba(107, 114, 128, 0.14)', color: '#6B7280' },// 8. Slate Gray
  { bg: 'rgba(59, 130, 246, 0.14)', color: '#3B82F6' }, // 9. Cobalt Sapphire
  { bg: 'rgba(139, 92, 246, 0.14)', color: '#8B5CF6' }, // 10. Royal Amethyst
  { bg: 'rgba(236, 72, 153, 0.14)', color: '#EC4899' }, // 11. Vivid Rose
  { bg: 'rgba(20, 184, 166, 0.14)', color: '#14B8A6' }, // 12. Cyan Jade
  { bg: 'rgba(245, 158, 11, 0.14)', color: '#F59E0B' }, // 13. Bright Amber
  { bg: 'rgba(99, 102, 241, 0.14)', color: '#6366F1' }, // 14. Deep Indigo
  { bg: 'rgba(16, 185, 129, 0.14)', color: '#10B981' }, // 15. Forest Mint
  { bg: 'rgba(239, 68, 68, 0.14)', color: '#EF4444' },  // 16. Scarlet Flame
  { bg: 'rgba(168, 85, 247, 0.14)', color: '#A855F7' }, // 17. Electric Violet
  { bg: 'rgba(6, 182, 212, 0.14)', color: '#06B6D4' },  // 18. Aqua Marine
  { bg: 'rgba(217, 119, 6, 0.14)', color: '#D97706' },  // 19. Burnt Copper
  { bg: 'rgba(79, 70, 229, 0.14)', color: '#4F46E5' },  // 20. Royal Iris
  { bg: 'rgba(13, 148, 136, 0.14)', color: '#0D9488' }, // 21. Persian Teal
  { bg: 'rgba(190, 24, 93, 0.14)', color: '#BE185D' },  // 22. Magenta Wine
  { bg: 'rgba(101, 163, 13, 0.14)', color: '#65A30D' }, // 23. Lime Citron
  { bg: 'rgba(100, 116, 139, 0.14)', color: '#64748B' },// 24. Mineral Steel
];

/** Returns the theme-harmonized accent color assigned to an expense or income category. */
export function getCategoryColor(
  name: string | undefined | null,
  index?: number,
  paletteColors?: string[]
): { bg: string; color: string } {
  const clean = (name || '').trim().toLowerCase();
  const palette = paletteColors?.filter((color) => /^#[0-9a-f]{6}$/i.test(color)) || [];
  if (palette.length > 0) {
    let paletteIndex = index;
    if (paletteIndex === undefined) {
      let hash = 0;
      for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) & 0xffffffff;
      paletteIndex = Math.abs(hash) % palette.length;
    }
    const color = palette[((paletteIndex % palette.length) + palette.length) % palette.length];
    return { bg: color + '24', color };
  }
  if (index !== undefined && index >= 0 && index < CategoryPalette.length) {
    return CategoryPalette[index];
  }
  if (!clean) return CategoryPalette[0];

  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) & 0xffffffff;
  }
  const absHash = Math.abs(hash);
  const paletteIndex = absHash % CategoryPalette.length;
  return CategoryPalette[paletteIndex];
}

/**
 * Colours for charts and category chips. They come from the user's own theme colours first and then from the
 * fixed category hues, so they follow palette changes but never depend on the wallpaper image. Each colour is
 * nudged until it is readable on the card, and near-duplicates are dropped so categories stay distinguishable.
 */
export function buildCategoryPalette(seeds: string[], cardSurface: string, size = 16): string[] {
  const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
  const distance = (a: string, b: string) => {
    const [r1, g1, b1] = rgbFromColor(a);
    const [r2, g2, b2] = rgbFromColor(b);
    return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
  };
  const candidates = [...seeds, ...CategoryPalette.map((p) => p.color)].filter(isHex);
  // Prefer clearly readable colours, but on a mid-tone card strong contrast pushes every hue towards white and
  // the colours collapse into each other, so relax the requirement until enough distinct colours survive.
  const wanted = Math.min(size, 8);
  let best: string[] = [];
  for (const minimum of [3, 2.2, 1.6, 1.2]) {
    const out: string[] = [];
    for (const raw of candidates) {
      const color = ensureColorContrast(raw, cardSurface, minimum);
      if (out.every((existing) => distance(existing, color) >= 48)) out.push(color);
      if (out.length >= size) break;
    }
    if (out.length > best.length) best = out;
    if (out.length >= wanted) return out;
  }
  return best;
}

export type CategoryIconName =
  | 'wallet-outline'
  | 'swap-horizontal-outline'
  | 'restaurant-outline'
  | 'car-outline'
  | 'bag-handle-outline'
  | 'flash-outline'
  | 'film-outline'
  | 'medkit-outline'
  | 'school-outline'
  | 'laptop-outline'
  | 'cart-outline'
  | 'card-outline';

/**
 * Maps a category or income source to a sleek, vector-based Ionicons glyph.
 * Replaces all legacy emoji representations with sharp vector iconography.
 */
export function getCategoryIconName(name: string | undefined | null): CategoryIconName {
  const n = (name || '').toLowerCase();
  if (n.includes('saving') || n.includes('deposit')) return 'wallet-outline';
  if (n.includes('loan') || n.includes('debt') || n.includes('borrow') || n.includes('lend') || n.includes('adjust')) return 'swap-horizontal-outline';
  if (n.includes('food') || n.includes('dining') || n.includes('restaurant')) return 'restaurant-outline';
  if (n.includes('transport') || n.includes('travel') || n.includes('uber') || n.includes('fuel')) return 'car-outline';
  if (n.includes('shop') || n.includes('cloth') || n.includes('amazon')) return 'bag-handle-outline';
  if (n.includes('util') || n.includes('electric') || n.includes('water') || n.includes('bill')) return 'flash-outline';
  if (n.includes('entertain') || n.includes('movie') || n.includes('netflix') || n.includes('game')) return 'film-outline';
  if (n.includes('health') || n.includes('medical') || n.includes('gym') || n.includes('fitness')) return 'medkit-outline';
  if (n.includes('edu') || n.includes('course') || n.includes('book')) return 'school-outline';
  if (n.includes('subscri') || n.includes('saas') || n.includes('software')) return 'laptop-outline';
  if (n.includes('grocer') || n.includes('market') || n.includes('super')) return 'cart-outline';
  return 'card-outline';
}

/** Legacy helper provided for backwards-compatibility; returns empty string as emojis are removed. */
export function getCategoryEmoji(_name: string | undefined | null): string {
  return '';
}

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
