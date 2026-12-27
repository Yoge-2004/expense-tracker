/**
 * @file wallpaperCropMath.ts
 * @description Normalized crop rectangle geometry and gesture math for WallpaperCropModal.
 */

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropGestureState {
  mode: 'select' | 'move' | 'resize';
  start: { x: number; y: number };
  original: CropRect | null;
}

export const MIN_SELECTION = 0.035;

export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export function normalizePoint(
  pageX: number,
  pageY: number,
  offset: { x: number; y: number },
  size: { width: number; height: number }
): { x: number; y: number } {
  return {
    x: clamp((pageX - offset.x) / Math.max(1, size.width), 0, 1),
    y: clamp((pageY - offset.y) / Math.max(1, size.height), 0, 1),
  };
}

export function resolveGestureMode(
  point: { x: number; y: number },
  original: CropRect | null
): 'select' | 'move' | 'resize' {
  const nearResizeHandle =
    !!original &&
    Math.abs(point.x - (original.x + original.width)) < 0.09 &&
    Math.abs(point.y - (original.y + original.height)) < 0.12;
  const insideSelection =
    !!original &&
    point.x >= original.x &&
    point.x <= original.x + original.width &&
    point.y >= original.y &&
    point.y <= original.y + original.height;
  return nearResizeHandle ? 'resize' : insideSelection ? 'move' : 'select';
}

export function computeNextSelection(
  active: CropGestureState,
  point: { x: number; y: number }
): CropRect {
  const origin = active.original;
  if (active.mode === 'move' && origin) {
    return {
      ...origin,
      x: clamp(origin.x + point.x - active.start.x, 0, 1 - origin.width),
      y: clamp(origin.y + point.y - active.start.y, 0, 1 - origin.height),
    };
  }
  if (active.mode === 'resize' && origin) {
    return {
      ...origin,
      width: clamp(origin.width + point.x - active.start.x, MIN_SELECTION, 1 - origin.x),
      height: clamp(origin.height + point.y - active.start.y, MIN_SELECTION, 1 - origin.y),
    };
  }
  const left = Math.min(active.start.x, point.x);
  const top = Math.min(active.start.y, point.y);
  return {
    x: left,
    y: top,
    width: Math.min(1 - left, Math.max(MIN_SELECTION, Math.abs(point.x - active.start.x))),
    height: Math.min(1 - top, Math.max(MIN_SELECTION, Math.abs(point.y - active.start.y))),
  };
}

export function toPixelCrop(selection: CropRect, imageWidth: number, imageHeight: number) {
  return {
    originX: Math.max(0, Math.round(selection.x * imageWidth)),
    originY: Math.max(0, Math.round(selection.y * imageHeight)),
    width: Math.max(1, Math.min(imageWidth, Math.round(selection.width * imageWidth))),
    height: Math.max(1, Math.min(imageHeight, Math.round(selection.height * imageHeight))),
  };
}
