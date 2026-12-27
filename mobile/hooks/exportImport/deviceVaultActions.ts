/**
 * @file deviceVaultActions.ts
 * @description Async executors for on-device ledger safety-copy export, import, diff, and restore.
 */
import * as DocumentPicker from 'expo-document-picker';
import {
  applyRestore,
  computeRestorePlan,
  exportDeviceCopy,
  importDeviceCopyFile,
} from '../../services/ledgerVault';
import { planSamples } from '../../utils/ledger/ledgerReconcile';
import { ExportImportActionContext } from './types';

function describePlan(p: {
  categories: unknown[];
  expenses: unknown[];
  incomes: unknown[];
  goals: unknown[];
  loans: unknown[];
  budgets: unknown[];
  subscriptions: unknown[];
}): string {
  return (
    `${p.expenses.length} expenses, ${p.incomes.length} incomes, ${p.goals.length} goals, ${p.loans.length} loans, ` +
    `${p.budgets.length} budgets, ${p.subscriptions.length} recurring, ${p.categories.length} categories`
  );
}

function conflictNote(n: number): string {
  return n > 0
    ? `\n\n${n} more look like records the server already has in an edited form; those are left alone.`
    : '';
}

/** Runs on-device safety-copy vault actions: export, import, compare, or restore to server. */
export async function executeDeviceVaultAction(
  ctx: ExportImportActionContext,
  key: 'export' | 'check' | 'restore' | 'import'
): Promise<void> {
  if (!ctx.userId) return;
  ctx.setBusy(`device-${key}`);
  try {
    if (key === 'export') {
      const r = await exportDeviceCopy(ctx.userId);
      ctx.showAlert(
        r.ok ? 'Device copy saved' : 'Nothing to export',
        r.ok ? `${r.records.toLocaleString()} records saved to a file.` : 'This device holds no cached data.'
      );
      return;
    }
    if (key === 'import') {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const r = await importDeviceCopyFile(ctx.userId, picked.assets[0].uri);
      const foreign =
        r.fromUserId && r.fromUserId !== String(ctx.userId)
          ? ' The file came from a different account id; records are still matched by content.'
          : '';
      ctx.showAlert(
        'Device copy loaded',
        `${r.records.toLocaleString()} records read, ${r.added.toLocaleString()} new to this phone's safety copy. Nothing has been sent to the server yet; use Compare with server, then Restore to server.${foreign}`
      );
      return;
    }
    const result = await computeRestorePlan(ctx.userId);
    if (!result) {
      ctx.showAlert('Nothing on this device', 'No cached data was found for this account on this phone.');
      return;
    }
    if (key === 'check') {
      ctx.showAlert(
        result.total === 0 ? 'Server is up to date' : 'Server is missing data',
        result.total === 0
          ? `All ${result.deviceRecords.toLocaleString()} records on this device are already on the server.`
          : `Missing on the server: ${describePlan(result.plan)}.\n\nExamples:\n${planSamples(result.plan).join('\n')}${conflictNote(result.conflicts)}`
      );
      return;
    }
    if (result.total === 0) {
      ctx.showAlert('Already in sync', 'The server already has everything this device holds.');
      return;
    }
    const activeUserId = ctx.userId;
    const startRestore = (includeConflicts: boolean) => {
      ctx.setBusy('device-restore');
      applyRestore(activeUserId, undefined, { includeConflicts })
        .then((r) => {
          ctx.onDataImported();
          ctx.showAlert(
            r.verified ? 'Restore verified' : 'Restore finished with gaps',
            r.verified
              ? `${r.created.toLocaleString()} records added. A fresh comparison shows the server now has everything on this device.${r.conflicts ? ` ${r.conflicts} look-alike records were left as the server has them.` : ''}`
              : `${r.created.toLocaleString()} of ${r.attempted.toLocaleString()} added. Still missing: ${r.remainingAfterVerify}. Failed: ${r.failures.length}. Run Restore again to retry.`
          );
        })
        .catch((e: unknown) => {
          const msg = e instanceof Error ? e.message : 'Could not reach the server. Nothing was lost; try again.';
          ctx.showAlert('Restore stopped', msg);
        })
        .finally(() => ctx.setBusy(null));
    };
    ctx.showAlert(
      'Restore to server?',
      `This adds only what the server is missing: ${describePlan(result.plan)}. Nothing is edited or deleted.\n\nExamples:\n${planSamples(result.plan).join('\n')}${conflictNote(result.conflicts)}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Restore', onPress: () => startRestore(false) },
        ...(result.conflicts > 0
          ? [{ text: 'Restore incl. look-alikes', onPress: () => startRestore(true) }]
          : []),
      ]
    );
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Please try again.';
    ctx.showAlert('Could not complete', msg);
  } finally {
    ctx.setBusy(null);
  }
}
