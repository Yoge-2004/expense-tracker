import { test, expect } from '@playwright/test';
import { installVirtualAuthenticator } from './support/webauthn';
import { mockDashboardApi, openProfileModal, seedSession } from './support/dashboard';

function base64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

test.describe('WebAuthn passkeys & biometrics', () => {
  test('supports PublicKeyCredential and platform authenticator checks in browser context', async ({ page, context }) => {
    await installVirtualAuthenticator(context, page);
    await page.route('**/api/**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ emailVerificationRequired: false, emailConfigured: false, googleOAuthEnabled: false }),
    }));

    await page.goto('/index.html');
    const support = await page.evaluate(async () => ({
      hasPublicKeyCredential: typeof window.PublicKeyCredential === 'function',
      platformAvailable: await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(),
      hasPasskeyBtn: !!document.getElementById('passkeyLoginBtn'),
    }));

    expect(support.hasPublicKeyCredential).toBe(true);
    expect(support.platformAvailable).toBe(true);
    expect(support.hasPasskeyBtn).toBe(true);
  });

  test('completes passkey registration and login ceremonies with virtual authenticator', async ({ page, context }) => {
    await installVirtualAuthenticator(context, page);
    await mockDashboardApi(page);

    await page.goto('/index.html');
    await seedSession(page);

    let registrationBody: { transactionId?: string; credential?: string } | null = null;
    await page.route('**/api/webauthn/register/options', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          transactionId: 'reg-tx-1',
          publicKey: JSON.stringify({
            publicKey: {
              rp: { name: 'ExpenseTracker', id: 'localhost' },
              user: { id: base64Url('user-1'), name: 'test@example.com', displayName: 'Test User' },
              challenge: base64Url('register-challenge-1'),
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
              timeout: 60000,
              authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
            },
          }),
        }),
      });
    });

    await page.route('**/api/webauthn/register/finish', async route => {
      registrationBody = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ verified: true }),
      });
    });

    await page.goto('/dashboard.html');
    await openProfileModal(page);
    await page.locator('#profileTabs [data-prof-tab="security"]').click();
    await page.locator('#regPasskeyBtn').click();

    await expect.poll(() => registrationBody).not.toBeNull();
    expect(registrationBody!.transactionId).toBe('reg-tx-1');
    const regCred = JSON.parse(registrationBody!.credential || '{}');
    expect(regCred.id).toBeTruthy();
    expect(regCred.response?.clientDataJSON).toBeTruthy();
    expect(regCred.response?.attestationObject).toBeTruthy();

    let authFinishBody: { transactionId?: string; credential?: string } | null = null;
    await page.route('**/api/webauthn/login/options', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          transactionId: 'login-tx-1',
          publicKey: JSON.stringify({
            publicKey: {
              rpId: 'localhost',
              challenge: base64Url('login-challenge-1'),
              timeout: 60000,
              userVerification: 'required',
            },
          }),
        }),
      });
    });

    await page.route('**/api/webauthn/login/finish', async route => {
      authFinishBody = JSON.parse(route.request().postData() || '{}');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ token: 'verified-jwt', userId: 7, name: 'WebAuthn User', email: 'test@example.com' }),
      });
    });

    await page.goto('/index.html');
    // Verify passkey login works directly without requiring an email/username
    await page.locator('#passkeyLoginBtn').click();

    await expect(page).toHaveURL(/dashboard\.html/);
    expect(authFinishBody).not.toBeNull();
    expect(authFinishBody!.transactionId).toBe('login-tx-1');
    const authCred = JSON.parse(authFinishBody!.credential || '{}');
    expect(authCred.response?.clientDataJSON).toBeTruthy();
    expect(authCred.response?.authenticatorData).toBeTruthy();
    expect(authCred.response?.signature).toBeTruthy();
  });

  test('lists multiple passkeys with labels and supports individual deletion in Security tab', async ({ page }) => {
    await mockDashboardApi(page);
    let credentials = [
      { id: 101, label: 'Pixel 9 Pro', createdAt: '2026-10-01T10:00:00', lastUsedAt: '2026-10-02T12:00:00' },
      { id: 102, label: 'Work MacBook', createdAt: '2026-10-03T09:00:00', lastUsedAt: null },
    ];
    let deletedId: string | null = null;

    await page.route('**/api/webauthn/status', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          enabled: credentials.length > 0,
          userId: 7,
          count: credentials.length,
          credentials,
        }),
      });
    });

    await page.route('**/api/webauthn/credentials/*', async route => {
      if (route.request().method() === 'DELETE') {
        deletedId = route.request().url().split('/').pop() || null;
        credentials = credentials.filter(c => String(c.id) !== deletedId);
        return route.fulfill({ status: 204, body: '' });
      }
      return route.continue();
    });

    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await openProfileModal(page);
    await page.locator('#profileTabs [data-prof-tab="security"]').click();

    await expect(page.locator('#passkeySummaryText')).toContainText('2 passkeys active');
    await expect(page.locator('#passkeyList .passkey-item')).toHaveCount(2);
    await expect(page.locator('#passkeyList')).toContainText('Pixel 9 Pro');
    await expect(page.locator('#passkeyList')).toContainText('Work MacBook');

    await page.locator('#passkeyList [data-del-passkey="101"]').click();
    await expect.poll(() => deletedId).toBe('101');
    await expect(page.locator('#passkeySummaryText')).toContainText('1 passkey active');
    await expect(page.locator('#passkeyList .passkey-item')).toHaveCount(1);
    await expect(page.locator('#passkeyList')).toContainText('Work MacBook');
  });
});
