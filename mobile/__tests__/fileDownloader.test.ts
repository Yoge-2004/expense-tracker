/**
 * @file fileDownloader.test.ts
 * @description Unit tests for `saveFileToDevice()` covering Android SAF writes,
 * permission denial and error fallbacks to share sheet, iOS sharing, and unavailable handlers.
 */

const mockRequestDirPermissions = jest.fn();
const mockCreateFileAsync = jest.fn();
const mockReadAsStringAsync = jest.fn();
const mockWriteAsStringAsync = jest.fn();
const mockIsShareAvailable = jest.fn();
const mockShareAsync = jest.fn();

jest.mock('expo-file-system/legacy', () => ({
  EncodingType: { Base64: 'base64' },
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: () => mockRequestDirPermissions(),
    createFileAsync: (dir: string, name: string, mime: string) => mockCreateFileAsync(dir, name, mime),
  },
  readAsStringAsync: (uri: string, opts: unknown) => mockReadAsStringAsync(uri, opts),
  writeAsStringAsync: (uri: string, content: string, opts: unknown) => mockWriteAsStringAsync(uri, content, opts),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockIsShareAvailable(),
  shareAsync: (uri: string, opts: unknown) => mockShareAsync(uri, opts),
}));

import { Platform } from 'react-native';
import { saveFileToDevice } from '../utils/fileDownloader';

const originalOs = Platform.OS;

describe('saveFileToDevice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockIsShareAvailable.mockResolvedValue(true);
    mockShareAsync.mockResolvedValue(undefined);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('saves via Android StorageAccessFramework when directory permission is granted', async () => {
    mockRequestDirPermissions.mockResolvedValue({ granted: true, directoryUri: 'content://dir/1' });
    mockReadAsStringAsync.mockResolvedValue('QUJDRA==');
    mockCreateFileAsync.mockResolvedValue('content://dir/1/report.csv');
    mockWriteAsStringAsync.mockResolvedValue(undefined);
    const onComplete = jest.fn();

    const mode = await saveFileToDevice('file:///tmp/report.csv', 'report.csv', 'text/csv', undefined, {
      onComplete,
    });

    expect(mode).toBe('device');
    expect(mockReadAsStringAsync).toHaveBeenCalledWith('file:///tmp/report.csv', { encoding: 'base64' });
    expect(mockCreateFileAsync).toHaveBeenCalledWith('content://dir/1', 'report.csv', 'text/csv');
    expect(mockWriteAsStringAsync).toHaveBeenCalledWith('content://dir/1/report.csv', 'QUJDRA==', {
      encoding: 'base64',
    });
    expect(onComplete).toHaveBeenCalledWith('device');
    expect(mockShareAsync).not.toHaveBeenCalled();
  });

  it('falls back to share sheet when Android SAF permission is denied', async () => {
    mockRequestDirPermissions.mockResolvedValue({ granted: false });
    const onComplete = jest.fn();

    const mode = await saveFileToDevice('file:///tmp/report.pdf', 'report.pdf', 'application/pdf', 'com.adobe.pdf', {
      onComplete,
    });

    expect(mode).toBe('share');
    expect(mockShareAsync).toHaveBeenCalledWith('file:///tmp/report.pdf', {
      mimeType: 'application/pdf',
      dialogTitle: 'Save "report.pdf"',
      UTI: 'com.adobe.pdf',
    });
    expect(onComplete).toHaveBeenCalledWith('share');
  });

  it('falls back to share sheet when Android SAF throws', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockRequestDirPermissions.mockRejectedValue(new Error('SAF error'));

    const mode = await saveFileToDevice('file:///tmp/a.json', 'a.json', 'application/json');

    expect(mode).toBe('share');
    expect(warnSpy).toHaveBeenCalled();
    expect(mockShareAsync).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it('skips SAF on iOS and throws when sharing is unavailable', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    mockIsShareAvailable.mockResolvedValue(false);

    await expect(saveFileToDevice('file:///tmp/export.csv', 'export.csv', 'text/csv')).rejects.toThrow(
      'No file-saving method is available for export.csv.'
    );
    expect(mockRequestDirPermissions).not.toHaveBeenCalled();
  });
});
