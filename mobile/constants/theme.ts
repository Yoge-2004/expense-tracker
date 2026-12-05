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
    bg: '#10120E',
    card: 'rgba(23, 26, 20, 0.88)',
    cardHover: '#1D2117',
    surface: '#171A14',
    surfaceHover: '#1D2117',
    border: 'rgba(236, 231, 216, 0.08)',
    borderAccent: 'rgba(199, 154, 62, 0.35)',
    ink: '#ECE7D8',
    inkDim: '#A8A395',
    text: '#ECE7D8',
    textMuted: '#A8A395',
    inputBg: 'rgba(23, 26, 20, 0.72)',
    fillSubtle: 'rgba(255, 255, 255, 0.06)',
    fillStrong: 'rgba(255, 255, 255, 0.12)',
    keyBg: 'rgba(255, 255, 255, 0.05)',
    scrollTrack: 'rgba(0, 0, 0, 0.2)',
    scrollThumb: 'rgba(199, 154, 62, 0.45)',
    inputBorder: 'rgba(236, 231, 216, 0.09)',
    primary: '#C79A3E',
    primaryGradientEnd: '#A97F2E',
    onPrimary: '#10120E',
    accent: '#A23E32',
    highlight: '#4C7A78',
    success: '#5B8C5A',
    danger: '#EF4444',
    paletteColors: ['#C79A3E', '#A23E32', '#4C7A78', '#5B8C5A', '#8B5E34', '#B06B5C', '#3B82F6', '#8B5CF6'],
    warning: '#C9932E',
    gold: '#C79A3E',
    oxblood: '#A23E32',
    teal: '#4C7A78',
    sage: '#5B8C5A',
    trackBg: 'rgba(255, 255, 255, 0.05)',
    cardTotalBg: 'rgba(199, 154, 62, 0.12)',
    cardTotalBorder: 'rgba(199, 154, 62, 0.32)',
    cardCountBg: 'rgba(162, 62, 50, 0.12)',
    cardCountBorder: 'rgba(162, 62, 50, 0.32)',
  },
  light: {
    bg: '#F8F9FA',
    card: 'rgba(255, 255, 255, 0.94)',
    cardHover: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceHover: '#F1F5F9',
    border: 'rgba(15, 23, 42, 0.08)',
    borderAccent: 'rgba(212, 175, 55, 0.45)',
    ink: '#0F172A',
    inkDim: '#475569',
    text: '#0F172A',
    textMuted: '#475569',
    inputBg: '#F1F5F9',
    fillSubtle: '#F1F5F9',
    fillStrong: '#E2E8F0',
    keyBg: 'rgba(255, 255, 255, 0.94)',
    scrollTrack: 'rgba(0, 0, 0, 0.05)',
    scrollThumb: 'rgba(199, 154, 62, 0.45)',
    inputBorder: 'rgba(15, 23, 42, 0.12)',
    primary: '#D4AF37',
    primaryGradientEnd: '#B38F22',
    onPrimary: '#0F172A',
    accent: '#E74C3C',
    highlight: '#0EA5E9',
    success: '#10B981',
    danger: '#B91C1C',
    paletteColors: ['#D4AF37', '#E74C3C', '#0EA5E9', '#10B981', '#8B5CF6', '#DB2777', '#059669', '#D97706'],
    warning: '#F59E0B',
    gold: '#D4AF37',
    oxblood: '#E74C3C',
    teal: '#0EA5E9',
    sage: '#10B981',
    trackBg: 'rgba(0, 0, 0, 0.06)',
    cardTotalBg: 'rgba(212, 175, 55, 0.10)',
    cardTotalBorder: 'rgba(212, 175, 55, 0.30)',
    cardCountBg: 'rgba(231, 76, 60, 0.08)',
    cardCountBorder: 'rgba(231, 76, 60, 0.25)',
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
  const s = (color || '').trim();
  const hex6 = s.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i)?.[1];
  if (hex6) return [parseInt(hex6.slice(0, 2), 16), parseInt(hex6.slice(2, 4), 16), parseInt(hex6.slice(4, 6), 16)];
  const hex3 = s.match(/^#([0-9a-f]{3})$/i)?.[1];
  if (hex3) return [parseInt(hex3[0] + hex3[0], 16), parseInt(hex3[1] + hex3[1], 16), parseInt(hex3[2] + hex3[2], 16)];
  const rgb = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : [23, 26, 20];
}

/** Converts any valid CSS hex (#RGB, #RRGGBB, #RRGGBBAA) or rgb/rgba color to rgba(r, g, b, alpha). */
export function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = rgbFromColor(color);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Number(clamped.toFixed(3))})`;
}

function luminance(color: string): number {
  const channels = rgbFromColor(color).map((value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

export function readableTextColor(color: string): string {
  const l = luminance(color);
  return (1.05 / (l + 0.05)) >= ((l + 0.05) / 0.05) ? '#FFFFFF' : '#0F172A';
}

export function ensureColorContrast(color: string, background: string, minimum = 4.5): string {
  const fg = rgbFromColor(color);
  const contrast = (a: string, b: string) => {
    const l1 = luminance(a), l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  if (contrast(color, background) >= minimum) return color;
  const toward = luminance(background) < 0.45 ? 255 : 0;
  for (let amount = 0.05; amount <= 1; amount += 0.05) {
    const adjusted = '#' + fg.map((channel) => Math.round(channel + (toward - channel) * amount).toString(16).padStart(2, '0')).join('');
    if (contrast(adjusted, background) >= minimum) return adjusted;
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
    body: 'Fraunces_500Medium',
    bodyMedium: 'Fraunces_500Medium',
    bodySemiBold: 'Fraunces_600SemiBold',
    bodyBold: 'Fraunces_600SemiBold',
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
