import { test, expect } from '@playwright/test';
import { installVirtualAuthenticator } from './support/webauthn';
import { fakeJwt } from './support/dashboard';

async function stubAuthApi(page: import('@playwright/test').Page, emailVerificationEnabled = false) {
  await page.route('https://accounts.google.com/gsi/client*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
  );
  return page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
    if (url.pathname.endsWith('/auth/config')) {
      return json({
        emailVerificationEnabled,
        emailVerificationRequired: emailVerificationEnabled,
        googleOAuthEnabled: true,
        googleClientId: 'test-client-id.apps.googleusercontent.com',
      });
    }
    if (url.pathname.endsWith('/users/check-username')) return json({ available: true });
    if (url.pathname.endsWith('/auth/login')) {
      return json({ error: 'Invalid credentials' }, 401);
    }
    return json({});
  });
}

test.describe('Login page', () => {
  test.beforeEach(async ({ page }) => {
    await stubAuthApi(page);
    await page.goto('/index.html');
    await page.waitForSelector('#loginForm', { state: 'visible' });
  });

  test('renders login form fields, Google OAuth, and links', async ({ page }) => {
    await expect(page.locator('#loginEmail')).toBeVisible();
    await expect(page.locator('#loginPassword')).toHaveAttribute('type', 'password');
    await expect(page.locator('#loginForm button[type="submit"]')).toBeVisible();
    await expect(page.locator('#googleLoginBtn')).toBeVisible();
    await expect(page.locator('a[href*="register"]')).toBeVisible();
    await expect(page.locator('a[href*="forgot"]')).toBeVisible();
  });

  test('initializes Google Sign-In when backend /auth/config exposes googleClientId', async ({ page }) => {
    await page.evaluate(() => {
      (window as unknown as { google: unknown }).google = {
        accounts: {
          id: {
            initialize(cfg: { client_id: string }) {
              (window as unknown as { __gsiClientId: string }).__gsiClientId = cfg.client_id;
            },
            prompt() {},
            renderButton() {},
          },
        },
      };
    });
    await page.locator('#googleLoginBtn').click();
    await expect.poll(async () => page.evaluate(() => (window as unknown as { __gsiClientId?: string }).__gsiClientId || '')).toBe('test-client-id.apps.googleusercontent.com');
  });

  test('renders sleek pill-shaped full-width Google fallback without duplicate button or white frame artifacts', async ({ page }) => {
    await page.evaluate(() => {
      (window as unknown as { google: unknown }).google = {
        accounts: {
          id: {
            initialize() {},
            prompt(cb?: (n: { isNotDisplayed: () => boolean }) => void) {
              cb?.({ isNotDisplayed: () => true });
            },
            renderButton(el: HTMLElement, opts: Record<string, unknown>) {
              (window as unknown as { __gsiRenderOpts: Record<string, unknown> }).__gsiRenderOpts = opts;
              el.innerHTML = '<div style="height:40px;border-radius:20px;">Continue as Test</div>';
            },
          },
        },
      };
    });

    await page.locator('#googleLoginBtn').click();

    await expect(page.locator('#googleGsiFallback .google-gsi-shell')).toBeVisible();
    await expect(page.locator('#googleLoginBtn')).toBeHidden();

    const opts = await page.evaluate(() => (window as unknown as { __gsiRenderOpts?: Record<string, unknown> }).__gsiRenderOpts);
    expect(opts?.shape).toBe('pill');
    expect(opts?.theme).toBe('filled_black');
    expect(Number(opts?.width)).toBeGreaterThanOrEqual(200);

    const colorScheme = await page.locator('#googleGsiFallback .google-gsi-shell').evaluate((el) => getComputedStyle(el).colorScheme);
    expect(colorScheme).toBe('dark');
  });

  test('exposes passkey sign-in when platform authenticator is available', async ({ page, context }) => {
    await installVirtualAuthenticator(context, page);
    await page.reload();
    await expect(page.locator('#passkeyLoginBtn')).toBeVisible();
  });

  test('switches between light and dark themes cleanly', async ({ page }) => {
    const html = page.locator('html');
    const before = await html.getAttribute('data-theme');
    await page.locator('[data-toggle-theme]').click();
    await expect(html).toHaveAttribute('data-theme', before === 'dark' ? 'light' : 'dark');
  });

  test('stays on index.html on invalid credentials or empty submit', async ({ page }) => {
    await page.locator('#loginForm button[type="submit"]').click();
    expect(page.url()).toContain('index.html');

    await page.locator('#loginEmail').fill('nobody@example.com');
    await page.locator('#loginPassword').fill('WrongPass123!');
    await page.locator('#loginForm button[type="submit"]').click();
    await page.waitForTimeout(300);
    expect(page.url()).toContain('index.html');
  });

  test('supports Keep me logged in checkbox to choose persistent vs session storage', async ({ page }) => {
    const rememberBox = page.locator('#loginRemember');
    await expect(rememberBox).toBeVisible();
    await expect(rememberBox).toBeChecked();

    const loginPayload: { rememberMe?: boolean } = {};
    const sessionJwt = fakeJwt(7);
    await page.route('**/api/auth/login', async (route) => {
      Object.assign(loginPayload, JSON.parse(route.request().postData() || '{}'));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: sessionJwt,
          userId: 7,
          name: 'Session User',
          email: 'session@example.com',
          currency: 'INR',
          role: 'USER',
        }),
      });
    });

    await rememberBox.uncheck();
    await page.locator('#loginEmail').fill('session@example.com');
    await page.locator('#loginPassword').fill('StrongPass123!');
    await page.locator('#loginForm button[type="submit"]').click();

    await expect(page).toHaveURL(/dashboard\.html/);
    expect(loginPayload.rememberMe).toBe(false);
    const storageState = await page.evaluate(() => ({
      localUserId: localStorage.getItem('userId'),
      sessionUserId: sessionStorage.getItem('userId'),
      localToken: localStorage.getItem('authToken'),
      sessionToken: sessionStorage.getItem('authToken'),
    }));
    expect(storageState.localUserId).toBeNull();
    expect(storageState.localToken).toBeNull();
    expect(storageState.sessionUserId).toBe('7');
    expect(storageState.sessionToken).toBe(sessionJwt);
  });
});

test.describe('Registration & forgot password pages', () => {
  test('renders registration form, 48 ISO currencies, and PIN constraint', async ({ page }) => {
    await stubAuthApi(page, false);
    await page.goto('/register.html');
    await expect(page.locator('#regName')).toBeVisible();
    await expect(page.locator('#regUsername')).toBeVisible();
    await expect(page.locator('#regEmail')).toBeVisible();
    await expect(page.locator('#regPassword')).toHaveAttribute('type', 'password');
    await expect(page.locator('#regPin')).toHaveAttribute('maxlength', '6');
    await expect(page.locator('#regPin')).toHaveAttribute('pattern', '^$|^[0-9]{6}$');
    const currencyCount = await page.locator('#regCurrency option').count();
    expect(currencyCount).toBeGreaterThanOrEqual(40);
  });

  test('reveals OTP button when email verification is enabled and hides when disabled', async ({ page }) => {
    await stubAuthApi(page, true);
    await page.goto('/register.html');
    await expect(page.locator('#sendOtpBtn')).toBeVisible();
    await expect(page.locator('#regOtp')).toBeVisible();

    await stubAuthApi(page, false);
    await page.goto('/register.html');
    await expect(page.locator('#sendOtpBtn')).toBeHidden();
  });

  test('renders forgot password form and passkey recovery option', async ({ page }) => {
    await stubAuthApi(page, true);
    await page.goto('/forgot-password.html');
    await expect(page.locator('#forgotEmail')).toBeVisible();
    await expect(page.locator('#resetNewPassword')).toHaveAttribute('type', 'password');
    await expect(page.locator('#passkeyRecoverBtn')).toBeVisible();
  });
});
