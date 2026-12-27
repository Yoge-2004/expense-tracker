/**
 * @file paletteExtractor.ts
 * @description Zero-native-dependency, client-side dynamic theming and color quantization facade.
 * Color math lives in `./paletteColorMath`; K-means quantization lives in `./paletteQuantizer`.
 */

import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { ExtractedPalette } from './palettePresets';
import {
  decodeBase64ToUint8,
  isVideoWallpaperUrl,
  validateRemoteImageContentType,
} from './paletteColorMath';
import { quantizePixels } from './paletteQuantizer';

export type { ExtractedPalette, PresetBackground } from './palettePresets';
export { PRESET_BACKGROUNDS } from './palettePresets';
export type { RGB } from './paletteColorMath';
export {
  rgbToHex,
  hexToRgb,
  getPerceivedLuminance,
  rgbToHsl,
  hslToHex,
  hueDistance,
  derivedGradientEnd,
  hasCustomGradient,
  adjustBrightness,
  decodeBase64ToUint8,
  isVideoWallpaperUrl,
  validateRemoteImageContentType,
} from './paletteColorMath';
export { quantizePixels } from './paletteQuantizer';

/** Extracts a dynamic theme palette from a local or remote image URI (web canvas or native JPEG decode). */
export async function extractPaletteFromImageUri(
  uri: string,
  isLight: boolean
): Promise<ExtractedPalette> {
  try {
    if (isVideoWallpaperUrl(uri)) {
      throw new Error('Video links aren’t supported as wallpapers yet. Use a JPG, PNG, WebP, or GIF image link.');
    }
    if (Platform.OS === 'web') {
      return await new Promise<ExtractedPalette>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const maxDim = 80;
            const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
            canvas.width = Math.max(1, Math.floor(img.width * scale));
            canvas.height = Math.max(1, Math.floor(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('Image processing is unavailable.'));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            resolve(quantizePixels(imgData.data, isLight));
          } catch {
            reject(new Error('This image URL does not allow palette extraction. Try downloading the image first.'));
          }
        };
        img.onerror = () => reject(new Error('Image could not be loaded. Check the URL and access permissions.'));
        img.src = uri;
      });
    }

    let sourceUri = uri;
    let downloadedUri: string | null = null;
    if (/^https?:\/\//i.test(uri)) {
      if (!FileSystem.cacheDirectory) throw new Error('Image cache is unavailable.');
      const extension = uri.split(/[?#]/)[0].match(/\.(jpe?g|png|webp|gif)$/i)?.[1]?.toLowerCase() || 'img';
      const destination = `${FileSystem.cacheDirectory}palette-${Date.now()}.${extension}`;
      const download = await FileSystem.downloadAsync(uri, destination);
      if (download.status < 200 || download.status >= 300) {
        await FileSystem.deleteAsync(download.uri, { idempotent: true }).catch(() => {});
        throw new Error(`Couldn’t download that image (HTTP ${download.status}). Check the link and try again.`);
      }
      const headers = (download.headers ?? {}) as Record<string, string>;
      const contentType = headers['content-type'] ?? headers['Content-Type'] ?? null;
      try {
        validateRemoteImageContentType(contentType);
      } catch (typeErr) {
        await FileSystem.deleteAsync(download.uri, { idempotent: true }).catch(() => {});
        throw typeErr;
      }
      sourceUri = download.uri;
      downloadedUri = download.uri;
    }

    let normalized: Awaited<ReturnType<typeof ImageManipulator.manipulateAsync>>;
    try {
      normalized = await ImageManipulator.manipulateAsync(
        sourceUri,
        [{ resize: { width: 160 } }],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
    } finally {
      if (downloadedUri) await FileSystem.deleteAsync(downloadedUri, { idempotent: true }).catch(() => {});
    }
    const base64 = normalized.base64;
    if (!base64) throw new Error('Could not decode image pixels.');

    const bytes = decodeBase64ToUint8(base64);
    const jpeg = require('jpeg-js');
    const rawImage = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 64 });

    if (rawImage && rawImage.data) {
      return quantizePixels(rawImage.data, isLight);
    }
    throw new Error('Could not decode image pixels.');
  } catch (err) {
    console.warn('[PaletteExtractor] Image decode failed:', err);
    throw err instanceof Error ? err : new Error('Could not extract colors from this image.');
  }
}
