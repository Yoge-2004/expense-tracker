import { clearThemeColorsCache, createThemeColors } from '../context/theme/PreferencesContext';
import {
  PRESET_BACKGROUNDS,
  isVideoWallpaperUrl,
  quantizePixels,
  validateRemoteImageContentType,
} from '../services/palette/paletteExtractor';
import { shouldAutoScanClipboardOnActive } from '../utils/clipboardGuard';

function toRgb(color: string): [number, number, number] {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) {
    return [
      Number.parseInt(hex.slice(0, 2), 16),
      Number.parseInt(hex.slice(2, 4), 16),
      Number.parseInt(hex.slice(4, 6), 16),
    ];
  }
  const rgba = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!rgba) throw new Error(`Unsupported color token: ${color}`);
  return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])];
}

function rgbDistance(a: string, b: string): number {
  const [r1, g1, b1] = toRgb(a);
  const [r2, g2, b2] = toRgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function luminance(color: string): number {
  const [r, g, b] = toRgb(color).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function makeWallpaperBuffer(stops: [number, number, number][], width = 64, height = 64): Uint8Array {
  const buf = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = stops[i % stops.length];
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = 255;
  }
  return buf;
}

const WALLPAPER_FIXTURES: Record<string, [number, number, number][]> = {
  ocean: [[10, 90, 180], [20, 175, 220], [8, 45, 95]],
  forest: [[18, 120, 72], [82, 180, 110], [22, 60, 42]],
  sunset: [[235, 115, 50], [210, 58, 90], [250, 195, 70]],
  crimson: [[190, 35, 65], [120, 20, 55], [240, 110, 125]],
  pastel: [[235, 215, 240], [205, 232, 225], [248, 228, 205]],
  darkMono: [[28, 30, 34], [52, 54, 60], [18, 18, 22]],
  vibrantMulti: [[224, 90, 60], [45, 185, 145], [58, 118, 232], [190, 72, 210], [242, 192, 52]],
};

describe('Clipboard auto-scan guard', () => {
  it('blocks silent foreground clipboard reads on Android and web to prevent native paste toasts', () => {
    expect(shouldAutoScanClipboardOnActive('android')).toBe(false);
    expect(shouldAutoScanClipboardOnActive('web')).toBe(false);
    expect(shouldAutoScanClipboardOnActive('ios')).toBe(true);
  });
});

describe('Theme engine container hierarchy across defaults, presets, and extracted wallpapers', () => {
  beforeEach(() => {
    clearThemeColorsCache();
  });

  it('keeps default dark and light Velvet Plum surfaces clearly differentiated', () => {
    const dark = createThemeColors('dark', null, 'default');
    expect(rgbDistance(dark.bg, dark.card)).toBeGreaterThanOrEqual(24);
    expect(rgbDistance(dark.card, dark.inputBg)).toBeGreaterThanOrEqual(18);
    expect(rgbDistance(dark.card, dark.cardTotalBg)).toBeGreaterThanOrEqual(28);
    expect(rgbDistance(dark.cardTotalBg, dark.cardCountBg)).toBeGreaterThanOrEqual(18);
    expect(rgbDistance(dark.card, dark.surface)).toBeGreaterThanOrEqual(10);
    expect(luminance(dark.card)).toBeGreaterThan(luminance(dark.bg));

    const light = createThemeColors('light', null, 'default');
    expect(rgbDistance(light.bg, light.card)).toBeGreaterThanOrEqual(40);
    expect(rgbDistance(light.card, light.inputBg)).toBeGreaterThanOrEqual(28);
    expect(rgbDistance(light.card, light.cardTotalBg)).toBeGreaterThanOrEqual(40);
    expect(rgbDistance(light.cardTotalBg, light.cardCountBg)).toBeGreaterThanOrEqual(24);
    expect(luminance(light.card)).toBeGreaterThan(luminance(light.bg));
    expect(light.keyBg.toLowerCase()).toBe(light.card.toLowerCase());
  });

  it.each(PRESET_BACKGROUNDS.map((p) => p.id))(
    'maintains crisp layered separation and WCAG contrast for preset "%s" in both dark and light modes',
    (presetId) => {
      for (const mode of ['dark', 'light'] as const) {
        const c = createThemeColors(mode, null, presetId);
        expect(rgbDistance(c.bg, c.card)).toBeGreaterThanOrEqual(24);
        expect(rgbDistance(c.card, c.inputBg)).toBeGreaterThanOrEqual(18);
        expect(rgbDistance(c.card, c.cardTotalBg)).toBeGreaterThanOrEqual(28);
        expect(rgbDistance(c.cardTotalBg, c.cardCountBg)).toBeGreaterThanOrEqual(18);
        expect(rgbDistance(c.card, c.cardHover)).toBeGreaterThanOrEqual(18);
        expect(luminance(c.card)).toBeGreaterThan(luminance(c.bg));
        expect(contrast(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.text, c.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.textMuted, c.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);
        if (mode === 'light') {
          expect(c.card.toLowerCase()).not.toBe('#ffffff');
          expect(c.keyBg.toLowerCase()).toBe(c.card.toLowerCase());
        } else {
          expect(luminance(c.bg)).toBeLessThan(0.08);
        }
      }
    }
  );

  it.each(Object.entries(WALLPAPER_FIXTURES))(
    'extracts and adapts "%s" wallpaper cleanly across dark and light modes without flattening containers',
    (_name, stops) => {
      const pixels = makeWallpaperBuffer(stops);

      const darkPalette = quantizePixels(pixels, false);
      expect(darkPalette.paletteColors?.length).toBeGreaterThanOrEqual(8);
      const dark = createThemeColors('dark', darkPalette, 'default');

      const lightPalette = quantizePixels(pixels, true);
      expect(lightPalette.paletteColors?.length).toBeGreaterThanOrEqual(8);
      const light = createThemeColors('light', lightPalette, 'default');

      for (const [mode, c] of [['dark', dark], ['light', light]] as const) {
        expect(rgbDistance(c.bg, c.card)).toBeGreaterThanOrEqual(24);
        expect(rgbDistance(c.card, c.inputBg)).toBeGreaterThanOrEqual(18);
        expect(rgbDistance(c.card, c.cardTotalBg)).toBeGreaterThanOrEqual(28);
        expect(rgbDistance(c.cardTotalBg, c.cardCountBg)).toBeGreaterThanOrEqual(18);
        expect(rgbDistance(c.card, c.cardHover)).toBeGreaterThanOrEqual(18);
        expect(luminance(c.card)).toBeGreaterThan(luminance(c.bg));
        expect(contrast(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.text, c.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.textMuted, c.card)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(4.5);

        if (mode === 'dark') {
          expect(luminance(c.bg)).toBeLessThan(0.08);
          expect(luminance(c.surface)).toBeGreaterThan(luminance(c.card));
        } else {
          expect(c.card.toLowerCase()).not.toBe('#ffffff');
          expect(c.keyBg.toLowerCase()).toBe(c.card.toLowerCase());
          expect(luminance(c.surface)).toBeGreaterThanOrEqual(luminance(c.card));
        }
      }
    }
  );

  it('produces genuinely distinct palettes for different wallpapers and preserves mode hygiene on toggles', () => {
    const ocean = createThemeColors('dark', quantizePixels(makeWallpaperBuffer(WALLPAPER_FIXTURES.ocean), false));
    const sunset = createThemeColors('dark', quantizePixels(makeWallpaperBuffer(WALLPAPER_FIXTURES.sunset), false));
    const forest = createThemeColors('dark', quantizePixels(makeWallpaperBuffer(WALLPAPER_FIXTURES.forest), false));

    expect(rgbDistance(ocean.bg, sunset.bg)).toBeGreaterThanOrEqual(12);
    expect(rgbDistance(ocean.cardTotalBg, forest.cardTotalBg)).toBeGreaterThanOrEqual(24);
    expect(rgbDistance(sunset.cardTotalBg, forest.cardTotalBg)).toBeGreaterThanOrEqual(24);

    // Switching light mode using a dark-extracted wallpaper palette must still stay airy and bright.
    const darkSunsetPal = quantizePixels(makeWallpaperBuffer(WALLPAPER_FIXTURES.sunset), false);
    const lightFromDarkPal = createThemeColors('light', darkSunsetPal);
    expect(luminance(lightFromDarkPal.bg)).toBeGreaterThan(0.60);
    expect(luminance(lightFromDarkPal.card)).toBeGreaterThan(luminance(lightFromDarkPal.bg));
  });

  it('honors explicit elevated hex overrides from ColorsTab while ignoring dark canvas surfaces for sheets', () => {
    const manual = {
      primary: '#7C3AED',
      primaryGradientEnd: '#6D28D9',
      accent: '#EC4899',
      highlight: '#38BDF8',
      card: '#2A1D45',
      surface: '#3A285C',
      borderAccent: 'rgba(124, 58, 237, 0.4)',
    };
    const dark = createThemeColors('dark', manual);
    expect(dark.card).toBe('#2a1d45');
    expect(dark.surface).toBe('#3a285c');

    // A darker canvas surface value (as produced by quantizePixels) must NOT darken the elevated modal surface.
    const inverted = { ...manual, surface: '#0B0714' };
    const fixed = createThemeColors('dark', inverted);
    expect(luminance(fixed.surface)).toBeGreaterThan(luminance(fixed.card));
  });

  it('falls back safely on pure black, pure white, or fully transparent wallpaper buffers', () => {
    const transparent = new Uint8Array(64 * 64 * 4);
    const pureWhite = makeWallpaperBuffer([[255, 255, 255]]);
    const pureBlack = makeWallpaperBuffer([[0, 0, 0]]);

    for (const buf of [transparent, pureWhite, pureBlack]) {
      const dark = createThemeColors('dark', quantizePixels(buf, false));
      const light = createThemeColors('light', quantizePixels(buf, true));
      expect(contrast(dark.text, dark.card)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light.text, light.card)).toBeGreaterThanOrEqual(4.5);
      expect(rgbDistance(dark.bg, dark.card)).toBeGreaterThanOrEqual(24);
      expect(rgbDistance(light.bg, light.card)).toBeGreaterThanOrEqual(24);
    }
  });

  it('prefers usable mid-tone vibrant hues over dark shadows so extracted primary matches applied theme', () => {
    // 60% dark navy mountain shadow + 40% warm coral/gold sunset
    const buf = new Uint8Array(100 * 100 * 4);
    for (let i = 0; i < 100 * 100; i++) {
      const isShadow = i < 6000;
      buf[i * 4] = isShadow ? 14 : 235;
      buf[i * 4 + 1] = isShadow ? 32 : 115;
      buf[i * 4 + 2] = isShadow ? 62 : 70;
      buf[i * 4 + 3] = 255;
    }
    const pal = quantizePixels(buf, false);
    const applied = createThemeColors('dark', pal);
    expect(luminance(pal.primary)).toBeGreaterThan(0.12);
    expect(rgbDistance(pal.primary, applied.primary)).toBeLessThan(30);
  });
});

describe('Wallpaper URL & media type validation', () => {
  it('flags direct video URLs including query strings and fragments', () => {
    expect(isVideoWallpaperUrl('https://cdn.example.com/bg.mp4')).toBe(true);
    expect(isVideoWallpaperUrl('https://cdn.example.com/loop.WEBM?token=123#t=2')).toBe(true);
    expect(isVideoWallpaperUrl('https://cdn.example.com/clip.mov')).toBe(true);
    expect(isVideoWallpaperUrl('https://cdn.example.com/stream.m3u8')).toBe(true);
    expect(isVideoWallpaperUrl('https://cdn.example.com/photo.jpg')).toBe(false);
    expect(isVideoWallpaperUrl('https://cdn.example.com/anim.gif')).toBe(false);
    expect(isVideoWallpaperUrl('https://cdn.example.com/art.webp?w=1080')).toBe(false);
  });

  it('rejects video and HTML Content-Types while allowing image/* and missing headers', () => {
    expect(() => validateRemoteImageContentType('image/jpeg')).not.toThrow();
    expect(() => validateRemoteImageContentType('image/gif; charset=binary')).not.toThrow();
    expect(() => validateRemoteImageContentType('image/webp')).not.toThrow();
    expect(() => validateRemoteImageContentType(null)).not.toThrow();
    expect(() => validateRemoteImageContentType('video/mp4')).toThrow(/video/i);
    expect(() => validateRemoteImageContentType('text/html; charset=utf-8')).toThrow(/direct image/i);
    expect(() => validateRemoteImageContentType('application/json')).toThrow(/direct image/i);
  });
});
