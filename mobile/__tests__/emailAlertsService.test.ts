/**
 * Unit tests for the Universal IMAP Email Alerts mobile API client (`services/emailAlerts.ts`).
 */

const mockApiRequest = jest.fn();

jest.mock('../services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

import {
  connectEmailAlerts,
  disconnectEmailAlerts,
  getEmailAlertStatus,
  IMAP_PROVIDER_PRESETS,
  syncEmailAlertsNow,
} from '../services/emailAlerts';

describe('emailAlerts mobile service', () => {
  beforeEach(() => mockApiRequest.mockReset());

  it('exposes standard TLS port 993 presets for major providers', () => {
    const gmail = IMAP_PROVIDER_PRESETS.find((p) => p.id === 'gmail');
    expect(gmail?.host).toBe('imap.gmail.com');
    expect(gmail?.port).toBe(993);
    expect(IMAP_PROVIDER_PRESETS.length).toBeGreaterThanOrEqual(5);
  });

  it('dispatches status, connect, sync, and disconnect endpoints properly', async () => {
    mockApiRequest.mockResolvedValue({ connected: true });
    await getEmailAlertStatus(42);
    expect(mockApiRequest).toHaveBeenLastCalledWith('/email-alerts/user/42/status', {
      method: 'GET',
      skipCache: true,
    });

    await connectEmailAlerts(42, {
      emailAddress: 'me@gmail.com',
      imapHost: 'imap.gmail.com',
      imapPort: 993,
      appPassword: 'abcd efgh ijkl mnop',
      enabled: true,
    });
    expect(mockApiRequest).toHaveBeenLastCalledWith(
      '/email-alerts/user/42/connect',
      expect.objectContaining({ method: 'PUT' })
    );

    await syncEmailAlertsNow(42);
    expect(mockApiRequest).toHaveBeenLastCalledWith('/email-alerts/user/42/sync', {
      method: 'POST',
    });

    await disconnectEmailAlerts(42);
    expect(mockApiRequest).toHaveBeenLastCalledWith('/email-alerts/user/42/disconnect', {
      method: 'DELETE',
    });
  });
});
