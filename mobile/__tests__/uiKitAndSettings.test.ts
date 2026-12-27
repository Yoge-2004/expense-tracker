/**
 * @file uiKitAndSettings.test.ts
 * @description Verifies standardized SRP/OCP UI kit exports, Settings composition components,
 * and 12-color wallpaper palette extraction.
 */

import {
  AppCard,
  AppButton,
  AppChip,
  AppInput,
  CategoryIcon,
  ModalHeader,
  SectionHeader,
  LuxurySwitch,
  PressScale,
  AnimatedSheetModal,
  SignaturePulseMark,
  SyncStatusRibbon,
  DashboardSkeleton,
  AnimatedCurrencyText,
} from '../components/ui';
import { SettingsRow, SettingsToggleRow } from '../components/settings/SettingsRow';
import { SettingsSection } from '../components/settings/SettingsSection';
import { quantizePixels } from '../services/palette/paletteExtractor';
import { Colors, getCategoryColor } from '../constants/theme';

describe('Standardized UI kit (SRP / OCP)', () => {
  it('exports all reusable primitives', () => {
    expect(AppCard).toBeTruthy();
    expect(AppButton).toBeTruthy();
    expect(AppChip).toBeTruthy();
    expect(AppInput).toBeTruthy();
    expect(CategoryIcon).toBeTruthy();
    expect(ModalHeader).toBeTruthy();
    expect(SectionHeader).toBeTruthy();
    expect(LuxurySwitch).toBeTruthy();
    expect(PressScale).toBeTruthy();
    expect(AnimatedSheetModal).toBeTruthy();
    expect(SignaturePulseMark).toBeTruthy();
    expect(SyncStatusRibbon).toBeTruthy();
    expect(DashboardSkeleton).toBeTruthy();
    expect(AnimatedCurrencyText).toBeTruthy();
    expect(SettingsRow).toBeTruthy();
    expect(SettingsToggleRow).toBeTruthy();
    expect(SettingsSection).toBeTruthy();
  });
});

describe('Multi-color wallpaper extraction & category hues', () => {
  it('extracts 12 swatches from a rich multi-color image buffer', () => {
    const swatches = [
      [218, 165, 203],
      [87, 202, 149],
      [210, 170, 135],
      [242, 123, 142],
      [235, 184, 89],
      [56, 189, 248],
      [139, 92, 246],
      [20, 184, 166],
      [249, 115, 22],
      [236, 72, 153],
      [99, 102, 241],
      [132, 204, 22],
    ];
    const pixels = new Uint8Array(swatches.length * 100 * 4);
    for (let s = 0; s < swatches.length; s++) {
      for (let p = 0; p < 100; p++) {
        const idx = (s * 100 + p) * 4;
        pixels[idx] = swatches[s][0];
        pixels[idx + 1] = swatches[s][1];
        pixels[idx + 2] = swatches[s][2];
        pixels[idx + 3] = 255;
      }
    }
    const result = quantizePixels(pixels, false);
    expect(result.paletteColors?.length).toBe(12);
    expect(new Set((result.paletteColors || []).map((c) => c.toLowerCase())).size).toBeGreaterThanOrEqual(8);
  });

  it('gives distinct default categories distinct colors from the 12-color theme palette', () => {
    const names = ['Food', 'Transport', 'Utilities', 'Entertainment', 'Shopping', 'Health', 'Education', 'Groceries'];
    const colorsDark = names.map((n) => getCategoryColor(n, undefined, Colors.dark.paletteColors).color);
    const colorsLight = names.map((n) => getCategoryColor(n, undefined, Colors.light.paletteColors).color);
    expect(Colors.dark.paletteColors.length).toBe(12);
    expect(Colors.light.paletteColors.length).toBe(12);
    expect(new Set(colorsDark).size).toBeGreaterThanOrEqual(5);
    expect(new Set(colorsLight).size).toBeGreaterThanOrEqual(5);
  });
});
