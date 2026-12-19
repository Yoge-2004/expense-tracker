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

  test('syncs browser tab theme-color dynamically and serves valid SEO, manifest, and sitemap metadata across all pages', async ({ page }) => {
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f1619');
    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f3efe6');
    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f1619');

    const pages = ['/index.html', '/register.html', '/forgot-password.html', '/admin.html', '/400.html', '/403.html', '/404.html', '/500.html', '/502.html', '/503.html'];
    for (const p of pages) {
      await page.goto(p);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{20,}/);
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f1619');
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /manifest\.json$/);
      await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', /icon-192\.png$/);
    }

    const manRes = await page.request.get('/manifest.json');
    expect(manRes.status()).toBe(200);
    const man = await manRes.json();
    expect(man.theme_color).toBe('#0f1619');
    expect(man.background_color).toBe('#0f1619');
    expect(man.icons.every((i: { purpose: string }) => i.purpose === 'any' || i.purpose === 'maskable')).toBe(true);

    const mapRes = await page.request.get('/sitemap.xml');
    expect(mapRes.status()).toBe(200);
    expect(await mapRes.text()).toContain('<urlset');
  });

  test('updates browser tab theme-color from extracted wallpaper colors and restores preset color when cleared', async ({ page }) => {
    const bigDataUri = `data:image/jpeg;base64,${'B'.repeat(4000)}`;
    let cloudState: Record<string, unknown> = {
      fontChoice: 'fraunces',
      presetId: 'custom_dark',
      primaryColor: '#c83e4d',
      primaryGradientEnd: '#a82c3a',
      accentColor: '#f4a261',
      highlightColor: '#e9c46a',
      wallpaperType: 'custom',
      wallpaperUri: bigDataUri,
      overlayOpacity: 0.35,
      blurIntensity: 2,
    };

    await page.route('**/api/users/*/appearance', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cloudState) });
    });

    await page.reload();
    await expect(page.locator('body')).toHaveClass(/has-wallpaper/);
    const wallpaperDarkTab = await page.locator('meta[name="theme-color"]').getAttribute('content');
    expect(wallpaperDarkTab).not.toBe('#0f1619');
    expect(wallpaperDarkTab).toMatch(/^#[0-9a-f]{6}$/i);

    cloudState = { ...cloudState, presetId: 'custom_light' };
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    const wallpaperLightTab = await page.locator('meta[name="theme-color"]').getAttribute('content');
    expect(wallpaperLightTab).not.toBe('#f3efe6');
    expect(wallpaperLightTab).not.toBe(wallpaperDarkTab);

    cloudState = { presetId: 'siena_dark', wallpaperType: 'none', wallpaperUri: '' };
    await page.reload();
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f1619');
  });

  test('preserves desktop UI polish: sidebar button height, dashed gap, quick-add input, mosaic stats, and income/expense distinction', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    await expect(page.locator('#railCustomizeBtn')).toBeVisible();

    const custBtnBox = await page.locator('#railCustomizeBtn').boundingBox();
    expect(custBtnBox?.height ?? 0).toBeGreaterThanOrEqual(34);

    // Quick-Add single focus ring & matching typography
    const quickInput = page.locator('#spNlInput');
    await quickInput.focus();
    const inputStyle = await quickInput.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { outlineStyle: cs.outlineStyle, fontSize: parseFloat(cs.fontSize), height: el.getBoundingClientRect().height };
    });
    expect(inputStyle.outlineStyle).toBe('none');
    expect(inputStyle.fontSize).toBeLessThanOrEqual(15);
    expect(inputStyle.height).toBeGreaterThanOrEqual(38);

    // Mosaic uses 12 columns on desktop & footer stat cells do not overlap horizontally
    const hmCols = await page.locator('#spendHeatmapGrid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(hmCols).toBe(12);

    const overlap = await page.locator('#heatmapFootStats > div').evaluateAll((els) => {
      const rects = els.map((e) => e.getBoundingClientRect());
      for (let i = 0; i < rects.length - 1; i++) {
        if (Math.abs(rects[i].top - rects[i + 1].top) < 8 && rects[i].right > rects[i + 1].left - 6) return true;
      }
      return false;
    });
    expect(overlap).toBe(false);

    // Customize Layout keeps visible gap between dashed sections
    await page.locator('#railCustomizeBtn').click();
    await expect(page.locator('body')).toHaveClass(/ws-customizing/);
    const gapOk = await page.locator('main.shell').evaluate((el) => parseFloat(getComputedStyle(el).rowGap || '0') >= 20);
    expect(gapOk).toBe(true);
    await page.locator('#wsDoneBtn').click();

    // Distinct Expense vs Income row classes exist in ledger
    await expect(page.locator('#expenseList .tx-row-exp').first()).toBeVisible();
    await expect(page.locator('#incomeList .tx-row-inc').first()).toBeVisible();
  });
});
