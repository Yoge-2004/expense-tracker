/**
 * Unit tests for the Android `PointerCursor` native bridge (`applyNativeAndroidCursor`).
 */
import { Platform } from 'react-native';
import { applyNativeAndroidCursor, type PointerCursorNative } from '../modules/pointer-cursor';

describe('applyNativeAndroidCursor', () => {
  const originalOs = Platform.OS;

  const makeMockNative = (): jest.Mocked<PointerCursorNative> => ({
    setPresetCursor: jest.fn(() => true),
    setCustomImageCursor: jest.fn(() => true),
    clearCursor: jest.fn(() => true),
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('returns false outside Android or when native module is absent', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(applyNativeAndroidCursor('luxe', '#D4AF37', '#111116', null, makeMockNative())).toBe(false);

    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    expect(applyNativeAndroidCursor('luxe', '#D4AF37', '#111116', null, null)).toBe(false);
  });

  it('clears the native pointer icon when system style is selected', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const mockNative = makeMockNative();
    expect(applyNativeAndroidCursor('system', '#D4AF37', '#111116', null, mockNative)).toBe(true);
    expect(mockNative.clearCursor).toHaveBeenCalledTimes(1);
    expect(mockNative.setPresetCursor).not.toHaveBeenCalled();
  });

  it('dispatches preset styles with active theme colors', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const mockNative = makeMockNative();
    expect(applyNativeAndroidCursor('high-contrast', '#10B981', '#0B0B0F', null, mockNative)).toBe(true);
    expect(mockNative.setPresetCursor).toHaveBeenCalledWith('high-contrast', '#10B981', '#0B0B0F');
  });

  it('applies custom raster image cursor and falls back to luxe preset if native decode returns false', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    const mockNative = makeMockNative();
    const custom = {
      imageUri: 'data:image/png;base64,iVBORw0KGgo=',
      name: 'arrow.png',
      size: 32,
      hotspotX: 6,
      hotspotY: 6,
    };

    expect(applyNativeAndroidCursor('custom', '#D4AF37', '#111116', custom, mockNative)).toBe(true);
    expect(mockNative.setCustomImageCursor).toHaveBeenCalledWith(custom.imageUri, 32, 6, 6);
    expect(mockNative.setPresetCursor).not.toHaveBeenCalled();

    mockNative.setCustomImageCursor.mockReturnValueOnce(false);
    expect(applyNativeAndroidCursor('custom', '#D4AF37', '#111116', custom, mockNative)).toBe(true);
    expect(mockNative.setPresetCursor).toHaveBeenCalledWith('luxe', '#D4AF37', '#111116');
  });
});
