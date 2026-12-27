/**
 * Keeps a safety copy ("vault") of the ledger cached on this device and lets the owner push whatever the
 * server is missing back to it, using only the server's existing authenticated endpoints.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { saveFileToDevice } from '../utils/fileDownloader';
import { toLocalDateString } from '../utils/date';
import { LedgerData, isSuspiciousDrop, ledgerRichness, mergeLedgers } from '../utils/ledger/ledgerReconcile';
import {
  applyRestoreWith,
  computeRestorePlanWith,
  fetchServerLedger,
  PlanResult,
  RestoreFailure,
  RestoreResult,
} from './ledgerVaultRestore';

export type { PlanResult, RestoreFailure, RestoreResult };
export { fetchServerLedger };

export const cacheKeyFor = (userId: string | number) => `expense_cache_v4_${userId}`;
export const vaultKeyFor = (userId: string | number) => `expense_vault_v1_${userId}`;

export interface Vault {
  savedAt: number;
  reason: string;
  data: LedgerData;
}

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const readVault = (userId: string | number) => readJson<Vault>(vaultKeyFor(userId));

async function writeVault(userId: string | number, data: LedgerData, reason: string): Promise<void> {
  const vault: Vault = { savedAt: Date.now(), reason, data };
  await AsyncStorage.setItem(vaultKeyFor(userId), JSON.stringify(vault));
}

/** First run with this build: whatever is cached right now is the copy worth protecting. */
export async function captureVaultIfMissing(userId: string | number, cached: LedgerData | null): Promise<void> {
  try {
    if (!cached || ledgerRichness(cached) === 0) return;
    if (await readVault(userId)) return;
    await writeVault(userId, cached, 'first-run');
  } catch {
    /* the vault is a safety net; it must never break the dashboard */
  }
}

/**
 * Called right before the cache is overwritten with `incoming` (fresh server data). If the server now returns
 * far less than the device held, the previous copy is moved into the vault, unless the vault already holds more.
 */
export async function preserveBeforeOverwrite(userId: string | number, incoming: LedgerData): Promise<boolean> {
  try {
    const previous = await readJson<LedgerData & { savedAt?: number }>(cacheKeyFor(userId));
    if (!previous || !isSuspiciousDrop(previous, incoming)) return false;
    const vault = await readVault(userId);
    if (vault && ledgerRichness(vault.data) >= ledgerRichness(previous)) return false;
    await writeVault(userId, previous, 'before-suspicious-overwrite');
    return true;
  } catch {
    return false;
  }
}

/** The richer of the vault and the live cache: the best copy this device has. */
export async function getDeviceLedger(
  userId: string | number
): Promise<{ data: LedgerData; source: 'vault' | 'cache' } | null> {
  const [vault, cache] = await Promise.all([readVault(userId), readJson<LedgerData>(cacheKeyFor(userId))]);
  const vaultData = vault?.data ?? null;
  if (vaultData && ledgerRichness(vaultData) >= ledgerRichness(cache)) return { data: vaultData, source: 'vault' };
  if (cache && ledgerRichness(cache) > 0) return { data: cache, source: 'cache' };
  return null;
}

/** Writes the device copy to a JSON file the owner can keep. Works fully offline. */
export async function exportDeviceCopy(userId: string | number): Promise<{ ok: boolean; records: number }> {
  const device = await getDeviceLedger(userId);
  if (!device) return { ok: false, records: 0 };
  const filename = `expense-tracker-device-copy-user${userId}-${toLocalDateString()}.json`;
  const uri = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${filename}`;
  const payload = {
    format: 'expense-tracker-device-copy', version: 1, exportedAt: new Date().toISOString(),
    userId: String(userId), source: device.source, data: device.data,
  };
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(payload, null, 2));
  await saveFileToDevice(uri, filename, 'application/json');
  return { ok: true, records: ledgerRichness(device.data) };
}

/** Every account that has a cached or vaulted ledger on this phone (works while logged out). */
export async function listDeviceUserIds(): Promise<string[]> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const ids = new Set<string>();
    for (const key of keys) {
      for (const prefix of ['expense_cache_v4_', 'expense_vault_v1_']) {
        if (key.startsWith(prefix)) ids.add(key.slice(prefix.length));
      }
    }
    return [...ids];
  } catch {
    return [];
  }
}

/** Offline, login-free: writes one file per account found on this phone. */
export async function exportAllDeviceCopies(): Promise<{ files: number; records: number }> {
  let files = 0;
  let records = 0;
  for (const id of await listDeviceUserIds()) {
    const r = await exportDeviceCopy(id);
    if (r.ok) {
      files++;
      records += r.records;
    }
  }
  return { files, records };
}

/** How many more records the safety copy holds than the data the server just returned (0 = nothing to offer). */
export async function deviceCopyGap(userId: string | number, server: LedgerData): Promise<number> {
  const vault = await readVault(userId);
  return vault ? Math.max(0, ledgerRichness(vault.data) - ledgerRichness(server)) : 0;
}

/** Loads a device-copy file into this account's safety copy (merged, nothing is sent to the server yet). */
export async function importDeviceCopyFile(
  userId: string | number,
  uri: string
): Promise<{ records: number; added: number; fromUserId: string | null }> {
  const parsed = JSON.parse(await FileSystem.readAsStringAsync(uri));
  if (parsed?.format !== 'expense-tracker-device-copy' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('This is not an Expense Tracker device copy file.');
  }
  const incoming = ledgerRichness(parsed.data);
  if (incoming === 0) throw new Error('This device copy file contains no records.');
  const existing = (await readVault(userId))?.data ?? (await readJson<LedgerData>(cacheKeyFor(userId))) ?? {};
  const merged = mergeLedgers(existing, parsed.data);
  await writeVault(userId, merged, 'imported-file');
  return {
    records: incoming,
    added: Math.max(0, ledgerRichness(merged) - ledgerRichness(existing)),
    fromUserId: parsed.userId != null ? String(parsed.userId) : null,
  };
}

/** Read-only: what would be uploaded. */
export const computeRestorePlan = (userId: string | number): Promise<PlanResult | null> =>
  computeRestorePlanWith(getDeviceLedger, userId);

/**
 * Uploads only what the server lacks. Safe to run again after any interruption: every run starts from a fresh
 * comparison, so already-uploaded records are never sent twice. Never edits or deletes server data.
 */
export const applyRestore = (
  userId: string | number,
  onProgress?: (done: number, total: number, stage: string) => void,
  options: { includeConflicts?: boolean } = {}
): Promise<RestoreResult> => applyRestoreWith(getDeviceLedger, userId, onProgress, options);
