/**
 * Color contrast math, category palette generation, and vector category icons (SRP).
 */

function rgbFromColor(color: string): [number, number, number] {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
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

/** Selects a high-contrast foreground text color (`#FFFFFF` or `#0F172A`) for a given background swatch. */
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
 */
export const CategoryPalette = [
  { bg: 'rgba(199, 154, 62, 0.14)', color: '#C79A3E' },
  { bg: 'rgba(162, 62, 50, 0.14)', color: '#A23E32' },
  { bg: 'rgba(76, 122, 120, 0.14)', color: '#4C7A78' },
  { bg: 'rgba(91, 140, 90, 0.14)', color: '#5B8C5A' },
  { bg: 'rgba(139, 94, 52, 0.14)', color: '#8B5E34' },
  { bg: 'rgba(176, 107, 92, 0.14)', color: '#B06B5C' },
  { bg: 'rgba(201, 147, 46, 0.14)', color: '#C9932E' },
  { bg: 'rgba(107, 114, 128, 0.14)', color: '#6B7280' },
  { bg: 'rgba(59, 130, 246, 0.14)', color: '#3B82F6' },
  { bg: 'rgba(139, 92, 246, 0.14)', color: '#8B5CF6' },
  { bg: 'rgba(236, 72, 153, 0.14)', color: '#EC4899' },
  { bg: 'rgba(20, 184, 166, 0.14)', color: '#14B8A6' },
  { bg: 'rgba(245, 158, 11, 0.14)', color: '#F59E0B' },
  { bg: 'rgba(99, 102, 241, 0.14)', color: '#6366F1' },
  { bg: 'rgba(16, 185, 129, 0.14)', color: '#10B981' },
  { bg: 'rgba(239, 68, 68, 0.14)', color: '#EF4444' },
  { bg: 'rgba(168, 85, 247, 0.14)', color: '#A855F7' },
  { bg: 'rgba(6, 182, 212, 0.14)', color: '#06B6D4' },
  { bg: 'rgba(217, 119, 6, 0.14)', color: '#D97706' },
  { bg: 'rgba(79, 70, 229, 0.14)', color: '#4F46E5' },
  { bg: 'rgba(13, 148, 136, 0.14)', color: '#0D9488' },
  { bg: 'rgba(190, 24, 93, 0.14)', color: '#BE185D' },
  { bg: 'rgba(101, 163, 13, 0.14)', color: '#65A30D' },
  { bg: 'rgba(100, 116, 139, 0.14)', color: '#64748B' },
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
  return CategoryPalette[Math.abs(hash) % CategoryPalette.length];
}

/**
 * Builds readable, distinguishable chart and chip colors anchored on user theme seeds.
 */
export function buildCategoryPalette(seeds: string[], cardSurface: string, size = 16): string[] {
  const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
  const distance = (a: string, b: string) => {
    const [r1, g1, b1] = rgbFromColor(a);
    const [r2, g2, b2] = rgbFromColor(b);
    return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
  };
  const candidates = [...seeds, ...CategoryPalette.map((p) => p.color)].filter(isHex);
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

/** Maps a category or income source to a vector Ionicons glyph. */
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
