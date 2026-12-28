/**
 * @file paletteQuantizerPresets.test.ts
 * @description Unit tests for RGBA K-means palette quantization, built-in preset wallpaper
 * palettes, and sample OCR receipt fixtures.
 */

import { PRESET_BACKGROUNDS } from '../services/palette/palettePresets';
import { quantizePixels } from '../services/palette/paletteQuantizer';
import { SAMPLE_RECEIPTS } from '../services/receipts/receiptSamples';

function fillRgba(colors: Array<[number, number, number, number]>, repeat = 1): Uint8ClampedArray {
  const out = new Uint8ClampedArray(colors.length * repeat * 4);
  let offset = 0;
  for (let r = 0; r < repeat; r++) {
    for (const [cr, cg, cb, ca] of colors) {
      out[offset++] = cr;
      out[offset++] = cg;
      out[offset++] = cb;
      out[offset++] = ca;
    }
  }
  return out;
}

describe('paletteQuantizer and palettePresets', () => {
  it('exposes complete dark and light palettes for every built-in preset', () => {
    expect(PRESET_BACKGROUNDS.length).toBeGreaterThanOrEqual(7);
    const ids = new Set(PRESET_BACKGROUNDS.map((p) => p.id));
    expect(ids.size).toBe(PRESET_BACKGROUNDS.length);
    for (const preset of PRESET_BACKGROUNDS) {
      expect(preset.darkPalette.primary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(preset.lightPalette.primary).toMatch(/^#[0-9a-f]{6}$/i);
      expect(preset.darkPalette.paletteColors?.length).toBeGreaterThanOrEqual(6);
      expect(preset.lightPalette.paletteColors?.length).toBeGreaterThanOrEqual(6);
    }
  });

  it('falls back to default preset palette when pixels are empty, transparent, or extreme', () => {
    const empty = fillRgba([
      [0, 0, 0, 0],
      [5, 5, 5, 255],
      [250, 250, 250, 255],
    ], 10);
    expect(quantizePixels(empty, false)).toEqual(PRESET_BACKGROUNDS[0].darkPalette);
    expect(quantizePixels(empty, true)).toEqual(PRESET_BACKGROUNDS[0].lightPalette);
  });

  it('quantizes a single-color buffer and pads output to 12 palette swatches', () => {
    const single = fillRgba([[80, 150, 180, 255]], 40);
    const dark = quantizePixels(single, false);
    const light = quantizePixels(single, true);

    expect(dark.paletteColors).toHaveLength(12);
    expect(light.paletteColors).toHaveLength(12);
    expect(dark.card).toMatch(/^rgba\(/);
    expect(light.card).toMatch(/^rgba\(/);
    expect(dark.borderAccent).toMatch(/^rgba\(/);
    expect(dark.surface).toMatch(/^#[0-9a-f]{6}$/i);
    expect(light.surface).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('quantizes a rich multi-hue buffer with downsampling (>6000 pixels)', () => {
    const colors: Array<[number, number, number, number]> = [
      [210, 60, 50, 255],
      [50, 160, 200, 255],
      [75, 175, 90, 255],
      [220, 180, 65, 255],
      [140, 80, 180, 255],
      [200, 110, 60, 255],
      [60, 190, 170, 255],
      [180, 60, 140, 255],
    ];
    const rich = fillRgba(colors, 1000);
    const dark = quantizePixels(rich, false);
    const light = quantizePixels(rich, true);

    expect(dark.paletteColors).toHaveLength(12);
    expect(light.paletteColors).toHaveLength(12);
    expect(dark.primary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(dark.primaryGradientEnd).toMatch(/^#[0-9a-f]{6}$/i);
    expect(light.accent).toMatch(/^#[0-9a-f]{6}$/i);
    expect(light.highlight).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('provides 5 realistic non-empty sample receipts for OCR testing', () => {
    expect(SAMPLE_RECEIPTS).toHaveLength(5);
    for (const sample of SAMPLE_RECEIPTS) {
      expect(sample.name.length).toBeGreaterThan(3);
      expect(sample.icon.length).toBeGreaterThan(3);
      expect(sample.text).toMatch(/Total|Payable/i);
    }
  });
});
