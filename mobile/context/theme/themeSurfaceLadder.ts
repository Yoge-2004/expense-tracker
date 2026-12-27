/**
 * @file themeSurfaceLadder.ts
 * @description Luminance-anchored surface elevation ladder builder for light and dark themes (SRP).
 */
import type { ThemeColors } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/palette/paletteExtractor';
import {
  clampVal,
  colorLuminance,
  fromHsl,
  hueDiff,
  normalizeToHex,
  rgbColorDistance,
  toHsl,
} from './themeColorMath';

export interface DerivedThemeSurfaces {
  primaryHsl: { h: number; s: number; l: number };
  isNeutral: boolean;
  appSurface: string;
  cardSurface: string;
  elevatedSurface: string;
  inputBg: string;
  cardHover: string;
  surfaceHover: string;
  keyBg: string;
  cardTotalBg: string;
  cardCountBg: string;
}

const isExplicitHex = (value?: string): value is string => !!value && /^#[0-9a-f]{6}$/i.test(value.trim());

/** Builds canvas -> card -> input well -> elevated sheet -> hero/stat card surfaces from active hues. */
export function deriveThemeSurfaces(
  isLight: boolean,
  baseColors: ThemeColors,
  activePalette: ExtractedPalette,
  hasCustomPalette: boolean
): DerivedThemeSurfaces {
  const seedAccent = activePalette.primary || baseColors.primary;
  const secondarySeed = activePalette.accent || baseColors.accent;
  const primaryHsl = toHsl(seedAccent);
  const accentHsl = toHsl(secondarySeed);
  const isNeutral = primaryHsl.s < 0.14;
  const huesAreClose = hueDiff(primaryHsl.h, accentHsl.h) < 28;
  const secondaryHue = isNeutral
    ? (primaryHsl.h + 150) % 360
    : huesAreClose
      ? (primaryHsl.h + 42) % 360
      : accentHsl.h;

  const surfaceMatchesMode = (color: string) =>
    isLight ? colorLuminance(color) >= 0.48 : colorLuminance(color) < 0.40;

  let appSurface: string;
  let cardSurface: string;
  let elevatedSurface: string;
  let inputBg: string;
  let cardHover: string;
  let surfaceHover: string;
  let keyBg: string;
  let cardTotalBg: string;
  let cardCountBg: string;

  if (isLight) {
    const bgSat = isNeutral ? 0.05 : clampVal(primaryHsl.s * 0.30, 0.09, 0.24);
    const cardSat = isNeutral ? 0.04 : clampVal(primaryHsl.s * 0.22, 0.06, 0.18);
    appSurface = fromHsl(primaryHsl.h, bgSat, 0.858);
    const defaultCard = fromHsl(primaryHsl.h, cardSat, 0.968);
    const explicitCard =
      hasCustomPalette && isExplicitHex(activePalette.card) && surfaceMatchesMode(activePalette.card) && rgbColorDistance(appSurface, activePalette.card) >= 24
        ? normalizeToHex(activePalette.card)
        : null;
    cardSurface = explicitCard ?? defaultCard;
    const cardLightness = toHsl(cardSurface).l;
    const defaultElevated = fromHsl(
      primaryHsl.h,
      clampVal(cardSat * 0.75, 0.03, 0.14),
      clampVal(Math.max(0.982, cardLightness + 0.014), 0.96, 0.992)
    );
    const explicitSurface =
      hasCustomPalette &&
      isExplicitHex(activePalette.surface) &&
      surfaceMatchesMode(activePalette.surface) &&
      colorLuminance(activePalette.surface) >= colorLuminance(cardSurface) &&
      rgbColorDistance(cardSurface, activePalette.surface) >= 14
        ? normalizeToHex(activePalette.surface)
        : null;
    elevatedSurface = explicitSurface ?? defaultElevated;
    inputBg = fromHsl(primaryHsl.h, clampVal(bgSat + 0.03, 0.06, 0.26), 0.896);
    cardHover = fromHsl(primaryHsl.h, clampVal(bgSat + 0.04, 0.07, 0.28), 0.910);
    surfaceHover = fromHsl(primaryHsl.h, clampVal(bgSat + 0.04, 0.07, 0.28), 0.928);
    keyBg = cardSurface;
    cardTotalBg = fromHsl(primaryHsl.h, isNeutral ? 0.08 : clampVal(primaryHsl.s * 0.56, 0.18, 0.36), 0.842);
    cardCountBg = fromHsl(
      secondaryHue,
      isNeutral ? 0.20 : clampVal(Math.max(accentHsl.s, 0.36) * 0.56, 0.22, 0.38),
      0.898
    );
  } else {
    const bgSat = isNeutral ? 0.06 : clampVal(primaryHsl.s * 0.42, 0.16, 0.34);
    const cardSat = isNeutral ? 0.08 : clampVal(primaryHsl.s * 0.38, 0.16, 0.32);
    appSurface = fromHsl(primaryHsl.h, bgSat, 0.060);
    const defaultCard = fromHsl(primaryHsl.h, cardSat, 0.132);
    const explicitCard =
      hasCustomPalette && isExplicitHex(activePalette.card) && surfaceMatchesMode(activePalette.card) && rgbColorDistance(appSurface, activePalette.card) >= 24
        ? normalizeToHex(activePalette.card)
        : null;
    cardSurface = explicitCard ?? defaultCard;
    const cardLightness = toHsl(cardSurface).l;
    const defaultElevated = fromHsl(
      primaryHsl.h,
      clampVal(cardSat + 0.02, 0.08, 0.34),
      clampVal(Math.max(0.172, cardLightness + 0.042), 0.16, 0.34)
    );
    const explicitSurface =
      hasCustomPalette &&
      isExplicitHex(activePalette.surface) &&
      surfaceMatchesMode(activePalette.surface) &&
      colorLuminance(activePalette.surface) > colorLuminance(cardSurface) &&
      rgbColorDistance(cardSurface, activePalette.surface) >= 14
        ? normalizeToHex(activePalette.surface)
        : null;
    elevatedSurface = explicitSurface ?? defaultElevated;
    inputBg = fromHsl(primaryHsl.h, clampVal(bgSat + 0.04, 0.07, 0.32), 0.084);
    cardHover = fromHsl(primaryHsl.h, clampVal(cardSat + 0.05, 0.10, 0.36), 0.192);
    surfaceHover = fromHsl(primaryHsl.h, clampVal(cardSat + 0.06, 0.10, 0.38), 0.218);
    keyBg = fromHsl(primaryHsl.h, clampVal(cardSat + 0.03, 0.09, 0.34), 0.170);
    cardTotalBg = fromHsl(primaryHsl.h, isNeutral ? 0.10 : clampVal(primaryHsl.s * 0.62, 0.24, 0.44), 0.210);
    cardCountBg = fromHsl(
      secondaryHue,
      isNeutral ? 0.26 : clampVal(Math.max(accentHsl.s, 0.36) * 0.60, 0.24, 0.44),
      isNeutral ? 0.255 : 0.215
    );
  }

  if (rgbColorDistance(cardTotalBg, cardCountBg) < 20) {
    const countHsl = toHsl(cardCountBg);
    cardCountBg = fromHsl(
      (countHsl.h + 45) % 360,
      clampVal(Math.max(countHsl.s, 0.26), 0.26, 0.44),
      isLight ? 0.905 : 0.26
    );
  }

  return {
    primaryHsl,
    isNeutral,
    appSurface,
    cardSurface,
    elevatedSurface,
    inputBg,
    cardHover,
    surfaceHover,
    keyBg,
    cardTotalBg,
    cardCountBg,
  };
}
