/**
 * @file emailAlerts.ts
 * @description API client and IMAP provider presets for Universal IMAP Email Transaction Alerts.
 */

import { apiRequest } from './api';

export interface ImapProviderPreset {
  id: 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'zoho' | 'custom';
  label: string;
  host: string;
  port: number;
  hint: string;
}

export const IMAP_PROVIDER_PRESETS: ImapProviderPreset[] = [
  { id: 'gmail', label: 'Gmail', host: 'imap.gmail.com', port: 993, hint: 'Use a 16-character Google App Password' },
  { id: 'outlook', label: 'Outlook', host: 'outlook.office365.com', port: 993, hint: 'Use an Outlook App Password' },
  { id: 'yahoo', label: 'Yahoo', host: 'imap.mail.yahoo.com', port: 993, hint: 'Generate an App Password in Yahoo Security' },
  { id: 'icloud', label: 'iCloud', host: 'imap.mail.me.com', port: 993, hint: 'Use an Apple app-specific password' },
  { id: 'zoho', label: 'Zoho', host: 'imap.zoho.in', port: 993, hint: 'Enable IMAP access in Zoho Mail settings' },
  { id: 'custom', label: 'Custom', host: '', port: 993, hint: 'Any public TLS IMAP server (port 993)' },
];

export interface ConnectImapPayload {
  emailAddress: string;
  imapHost: string;
  imapPort: number;
  appPassword: string;
  enabled?: boolean;
}

export interface EmailAlertStatus {
  connected: boolean;
  enabled: boolean;
  emailAddress: string | null;
  imapHost: string | null;
  imapPort: number | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  alertsCapturedTotal: number;
}

export interface EmailSyncResult {
  messagesScanned: number;
  transactionsRecorded: number;
  duplicatesSkipped: number;
  syncedAt: string;
  error: string | null;
}

/** Fetches the current Universal IMAP connection status for a user. */
export async function getEmailAlertStatus(userId: number | string): Promise<EmailAlertStatus> {
  return apiRequest<EmailAlertStatus>(`/email-alerts/user/${userId}/status`, {
    method: 'GET',
    skipCache: true,
  });
}

/** Saves or updates encrypted IMAP credentials for read-only bank alert sync. */
export async function connectEmailAlerts(
  userId: number | string,
  payload: ConnectImapPayload
): Promise<EmailAlertStatus> {
  return apiRequest<EmailAlertStatus>(`/email-alerts/user/${userId}/connect`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/** Removes stored IMAP credentials for a user. */
export async function disconnectEmailAlerts(userId: number | string): Promise<void> {
  await apiRequest<void>(`/email-alerts/user/${userId}/disconnect`, {
    method: 'DELETE',
  });
}

/** Triggers an immediate read-only IMAP scan for new bank transaction alerts. */
export async function syncEmailAlertsNow(userId: number | string): Promise<EmailSyncResult> {
  return apiRequest<EmailSyncResult>(`/email-alerts/user/${userId}/sync`, {
    method: 'POST',
  });
}
