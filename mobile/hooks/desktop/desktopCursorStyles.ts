/**
 * @file desktopCursorStyles.ts
 * @description Theme-synchronized SVG cursor builders and web desktop `:focus-visible`
 * and scrollbar stylesheet injection.
 */

import { useEffect } from 'react';
import { Platform } from 'react-native';
import { ThemeColors } from '../../constants/theme';
import { applyNativeAndroidCursor } from '../../modules/pointer-cursor';
import {
  CursorStyleId,
  CustomCursorConfig,
  getCurrentCursorStyle,
  getCurrentCustomCursor,
} from './desktopCursorStore';

function buildSvgCursorUrl(svg: string, hotspotX: number, hotspotY: number, fallback: string): string {
  const encoded = encodeURIComponent(svg.trim().replace(/\s+/g, ' '));
  return `url("data:image/svg+xml,${encoded}") ${hotspotX} ${hotspotY}, ${fallback}`;
}

function isSafeCursorUri(uri: string): boolean {
  const trimmed = uri.trim();
  return (
    /^data:image\/(png|jpeg|jpg|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|gif);base64,/i.test(trimmed) ||
    /^https?:\/\//i.test(trimmed)
  );
}

function buildScaledCustomCursor(config: CustomCursorConfig, fallback: string): string {
  const safeUri = config.imageUri.trim().replace(/"/g, '%22');
  const size = Math.max(16, Math.min(48, Math.round(config.size || 28)));
  const hx = Math.max(0, Math.min(size, Math.round(config.hotspotX ?? 4)));
  const hy = Math.max(0, Math.min(size, Math.round(config.hotspotY ?? 4)));
  const wrapperSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><image href="${safeUri}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  return buildSvgCursorUrl(wrapperSvg, hx, hy, fallback);
}

function resolveCustomCursors(
  styleId: CursorStyleId,
  colors: ThemeColors,
  customConfig: CustomCursorConfig | null
): { base: string; pointer: string } {
  if (styleId === 'custom' && customConfig && isSafeCursorUri(customConfig.imageUri)) {
    return {
      base: buildScaledCustomCursor(customConfig, 'default'),
      pointer: buildScaledCustomCursor(customConfig, 'pointer'),
    };
  }
  const accent = colors.primary;
  const ink = colors.text;
  const surface = colors.bg;

  if (styleId === 'luxe') {
    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.72"/><circle cx="12" cy="12" r="2.4" fill="${accent}"/></svg>`;
    const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="10.5" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="1.8"/><circle cx="14" cy="14" r="3" fill="${accent}"/></svg>`;
    return {
      base: buildSvgCursorUrl(baseSvg, 12, 12, 'default'),
      pointer: buildSvgCursorUrl(pointerSvg, 14, 14, 'pointer'),
    };
  }

  if (styleId === 'minimal') {
    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="3.5" fill="${accent}" stroke="${surface}" stroke-width="1.2"/></svg>`;
    const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="5.5" fill="${accent}" fill-opacity="0.88" stroke="${surface}" stroke-width="1.4"/></svg>`;
    return {
      base: buildSvgCursorUrl(baseSvg, 8, 8, 'default'),
      pointer: buildSvgCursorUrl(pointerSvg, 10, 10, 'pointer'),
    };
  }

  if (styleId === 'high-contrast') {
    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="none" stroke="${surface}" stroke-width="4"/><circle cx="16" cy="16" r="11" fill="none" stroke="${ink}" stroke-width="2"/><circle cx="16" cy="16" r="3.2" fill="${accent}"/></svg>`;
    const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="${accent}" fill-opacity="0.24" stroke="${surface}" stroke-width="4"/><circle cx="16" cy="16" r="12" fill="none" stroke="${accent}" stroke-width="2.4"/><circle cx="16" cy="16" r="3.6" fill="${ink}"/></svg>`;
    return {
      base: buildSvgCursorUrl(baseSvg, 16, 16, 'default'),
      pointer: buildSvgCursorUrl(pointerSvg, 16, 16, 'pointer'),
    };
  }

  return { base: 'auto', pointer: 'pointer' };
}

const DESKTOP_STYLE_ID = 'expense-tracker-desktop-a11y';

/**
 * Injects theme-synchronized `:focus-visible` outlines, customizable SVG mouse cursors,
 * semantic input/disabled cursors, and styled scrollbars on web / desktop runtimes.
 */
export function useDesktopCursorAndFocusStyles(
  colors: ThemeColors,
  cursorStyle: CursorStyleId = getCurrentCursorStyle(),
  customCursor: CustomCursorConfig | null = getCurrentCustomCursor()
): void {
  useEffect(() => {
    if (Platform.OS === 'android') {
      applyNativeAndroidCursor(cursorStyle, colors.primary, colors.surface, customCursor);
      return;
    }
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    let styleEl = document.getElementById(DESKTOP_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = DESKTOP_STYLE_ID;
      document.head.appendChild(styleEl);
    }

    const cursors = resolveCustomCursors(cursorStyle, colors, customCursor);

    styleEl.textContent = `
      html, body {
        cursor: ${cursors.base};
      }
      [role="button"], [role="tab"], [role="switch"], [role="link"], button, a {
        cursor: ${cursors.pointer} !important;
      }
      [aria-disabled="true"], :disabled {
        cursor: not-allowed !important;
      }
      input, textarea {
        cursor: text !important;
      }
      :focus {
        outline: none;
      }
      :focus-visible {
        outline: 2px solid ${colors.primary} !important;
        outline-offset: 2px !important;
      }
      ::-webkit-scrollbar {
        width: 8px;
        height: 8px;
      }
      ::-webkit-scrollbar-track {
        background: ${colors.scrollTrack};
      }
      ::-webkit-scrollbar-thumb {
        background: ${colors.scrollThumb};
        border-radius: 999px;
      }
    `;
  }, [colors, cursorStyle, customCursor]);
}
