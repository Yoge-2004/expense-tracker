# PointerCursor Expo Module (Android)

Native Expo Module (`mobile/modules/pointer-cursor`) that renders custom pointer icons on Android (API 24+) when a Bluetooth mouse, USB mouse, trackpad, or stylus is connected.

## Architecture

- **TypeScript bridge (`index.ts`)**: Exposes `applyNativeAndroidCursor(styleId, primaryHex, surfaceHex, customCursor)` and `isAndroidPointerCursorAvailable()`. Safely no-ops on iOS, web, or Expo Go builds where the native module is absent.
- **Kotlin implementation (`PointerCursorModule.kt`)**:
  - `setPresetCursor(styleId, primaryHex, surfaceHex)`: Draws crisp density-scaled bitmaps (`luxe`, `minimal`, `high-contrast`) using Android `Canvas` + `Paint` and applies `PointerIcon.create(bitmap, hotSpotX, hotSpotY)` to the active window decor view.
  - `setCustomCursor(imageUri, sizeDp, hotSpotX, hotSpotY)`: Decodes base64 / data-URI raster images (`png`, `jpeg`, `webp`), scales to the requested `dp` dimensions, and applies the custom `PointerIcon` (falling back to the `luxe` preset if decoding fails).
  - `clearCursor()`: Restores Android's default system pointer (`PointerIcon.TYPE_DEFAULT`).

## Autolinking

Configured via `expo-module.config.json` (`platforms: ["android"]`, `modules: ["expo.modules.pointercursor.PointerCursorModule"]`). Expo autolinking automatically includes this local module during `expo prebuild` and EAS / GitHub Actions Android APK builds—no manual Gradle registration required.

## Testing

Covered by Jest unit tests in:
- `mobile/__tests__/pointerCursorModule.test.ts` (bridge dispatch, preset routing, custom fallback, non-Android guards)
- `mobile/__tests__/mobileHardeningCoverage.test.ts` (`useDesktopCursorAndFocusStyles` Android hook dispatch)
