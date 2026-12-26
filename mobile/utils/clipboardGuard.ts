/**
 * @file clipboardGuard.ts
 * @description Controls automatic foreground clipboard scanning.
 *
 * On Android 12+, any automatic Clipboard.getStringAsync() call triggers an unavoidable
 * OS-level native toast ("<App> pasted from your clipboard"). Android already supports
 * background NotificationListenerService & SMS capture, so clipboard reads on Android
 * must only happen from explicit user actions (e.g. "Paste SMS" or "Ingest copied bank SMS").
 */

export function shouldAutoScanClipboardOnActive(platformOS: string): boolean {
  return platformOS === 'ios';
}
