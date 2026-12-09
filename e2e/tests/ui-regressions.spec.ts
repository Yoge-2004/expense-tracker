import { test, expect } from '@playwright/test';
import { mockDashboardApi, openProfileModal, seedSession } from './support/dashboard';

test.describe('Targeted UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
  });

  test('workspace focus switcher isolates overview, analytics, planning, and all views', async ({ page }) => {
    await expect(page.locator('#workspaceTabs [data-nav-group="overview"]')).toHaveClass(/active/);
    await expect(page.locator('.hero-bento')).toBeVisible();
    await expect(page.locator('#trendChart')).toBeHidden();

    await page.locator('#workspaceTabs [data-nav-group="analytics"]').click();
    await expect(page.locator('#trendChart')).toBeVisible();
    await expect(page.locator('.hero-bento')).toBeHidden();

    await page.locator('#workspaceTabs [data-nav-group="planning"]').click();
    await expect(page.locator('#budgetsGrid')).toBeVisible();
    await expect(page.locator('#trendChart')).toBeHidden();

    await page.locator('#workspaceTabs [data-nav-group="all"]').click();
    await expect(page.locator('.hero-bento')).toBeVisible();
    await expect(page.locator('#trendChart')).toBeVisible();
    await expect(page.locator('#budgetsGrid')).toBeVisible();
  });

  test('switches light and dark themes cleanly on dashboard', async ({ page }) => {
    const html = page.locator('html');
    const start = await html.getAttribute('data-theme');
    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(html).toHaveAttribute('data-theme', start === 'dark' ? 'light' : 'dark');
    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(html).toHaveAttribute('data-theme', start || 'dark');
  });

  test('switches profile modal tabs cleanly without overlapping panels', async ({ page }) => {
    await openProfileModal(page);
    await expect(page.locator('[data-prof-panel="account"]')).toBeVisible();
    await expect(page.locator('[data-prof-panel="security"]')).toBeHidden();

    await page.locator('#profileTabs [data-prof-tab="security"]').click();
    await expect(page.locator('[data-prof-panel="security"]')).toBeVisible();
    await expect(page.locator('[data-prof-panel="account"]')).toBeHidden();

    await page.locator('#profileTabs [data-prof-tab="session"]').click();
    await expect(page.locator('[data-prof-panel="session"]')).toBeVisible();
    await expect(page.locator('[data-prof-panel="security"]')).toBeHidden();
  });

  test('toggles quick calculator popover cleanly', async ({ page }) => {
    await page.locator('#calcFab').click();
    await expect(page.locator('#calcPopover')).toHaveClass(/open/);
    await page.locator('#calcClose').click();
    await expect(page.locator('#calcPopover')).not.toHaveClass(/open/);
  });

  test('hydrates mobile >350KB wallpaper + light theme without re-saving and clears when cloud removes wallpaper', async ({ page }) => {
    const bigDataUri = `data:image/jpeg;base64,${'A'.repeat(420_000)}`;
    let cloudState: Record<string, unknown> = {
      fontChoice: 'fraunces',
      presetId: 'emerald-aurora_light',
      primaryColor: '#059669',
      primaryGradientEnd: '#047857',
      accentColor: '#10B981',
      highlightColor: '#0D9488',
      wallpaperType: 'custom',
      wallpaperUri: bigDataUri,
      overlayOpacity: 0.35,
      blurIntensity: 2,
    };
    let saveCalls = 0;

    await page.route('**/api/users/*/appearance', async (route) => {
      if (route.request().method() === 'PUT') {
        saveCalls++;
        cloudState = route.request().postDataJSON() as Record<string, unknown>;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cloudState) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cloudState) });
    });

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('body')).toHaveClass(/has-wallpaper/);
    await page.waitForTimeout(600);
    expect(saveCalls).toBe(0);

    // Toggling theme pushes the >350KB custom wallpaper back instead of dropping it
    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => saveCalls).toBe(1);
    expect(cloudState.wallpaperType).toBe('custom');
    expect(String(cloudState.wallpaperUri || '')).toBe(bigDataUri);

    // Removing wallpaper in cloud clears has-wallpaper on website reload
    cloudState = { ...cloudState, presetId: 'default_dark', wallpaperType: 'none', wallpaperUri: '' };
    await page.reload();
    await expect(page.locator('body')).not.toHaveClass(/has-wallpaper/);
  });
});
