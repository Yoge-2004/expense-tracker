import { test, expect } from '@playwright/test';
import { mockDashboardApi, openExpenseModal, openIncomeModal, seedSession } from './support/dashboard';

test.describe('Critical UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
  });

  test('applies computed typography and design tokens cleanly in dark and light themes', async ({ page }) => {
    const snap = await page.evaluate(() => {
      const root = document.documentElement;
      const read = () => {
        const s = getComputedStyle(root);
        return { bg: s.getPropertyValue('--bg').trim(), ink: s.getPropertyValue('--ink').trim(), c1: s.getPropertyValue('--c1').trim() };
      };
      const dark = read();
      root.setAttribute('data-theme', 'light');
      const light = read();
      root.setAttribute('data-theme', 'dark');
      return { dark, light, bodyFont: getComputedStyle(document.body).fontFamily };
    });

    expect(snap.bodyFont).toBeTruthy();
    expect(snap.dark.bg).not.toBe(snap.light.bg);
    expect(snap.dark.ink).not.toBe(snap.light.ink);
    expect(snap.dark.c1).not.toBe('');
  });

  test('opens and closes expense and income modals via Escape key without inline handlers', async ({ page }) => {
    const expBtn = page.locator('.topbar [data-new-expense]');
    const incBtn = page.locator('.mobile-income-btn');
    await expect(expBtn).not.toHaveAttribute('onclick');
    await expect(incBtn).not.toHaveAttribute('onclick');

    await openExpenseModal(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#expenseModal')).not.toHaveClass(/open/);

    await openIncomeModal(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#incomeModal')).not.toHaveClass(/open/);
  });

  test('switches palette dynamically and keeps custom theme persisted across reload', async ({ page }) => {
    await page.locator('#quickPaletteSelect').selectOption('nordic');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'nordic');

    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'nordic');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('aligns password eye toggle cleanly inside auth password input fields', async ({ page }) => {
    await page.route('**/api/**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ emailVerificationEnabled: false, emailVerificationRequired: false }),
    }));

    for (const authPage of ['/index.html', '/register.html', '/forgot-password.html']) {
      await page.goto(authPage);
      const pw = page.locator('input[type="password"]').first();
      const eye = page.locator('.pw-eye-btn').first();
      await expect(pw).toBeVisible();
      await expect(eye).toBeVisible();

      const [pwBox, eyeBox] = await Promise.all([pw.boundingBox(), eye.boundingBox()]);
      expect(pwBox).not.toBeNull();
      expect(eyeBox).not.toBeNull();
      expect(eyeBox!.x + eyeBox!.width).toBeLessThanOrEqual(pwBox!.x + pwBox!.width + 4);
      expect(eyeBox!.y).toBeGreaterThanOrEqual(pwBox!.y - 2);
    }
  });

  test('preserves unified KPI plinth visibility and clean surface tokens across theme switches', async ({ page }) => {
    await expect(page.locator('.kpi-4')).toHaveClass(/card/);
    await expect(page.locator('.kpi-4 > .kpi-tile')).toHaveCount(4);

    for (const id of ['#totalInflowVal', '#totalOutflowVal', '#savingsRateVal', '#mfQuickNet']) {
      await expect(page.locator(id)).toBeVisible();
      const op = await page.locator(id).evaluate(el => Number.parseFloat(getComputedStyle(el).opacity));
      expect(op).toBeGreaterThan(0.95);
    }

    await page.locator('.topbar [data-toggle-theme]').click();
    for (const id of ['#totalInflowVal', '#totalOutflowVal', '#savingsRateVal', '#mfQuickNet']) {
      const op = await page.locator(id).evaluate(el => Number.parseFloat(getComputedStyle(el).opacity));
      expect(op).toBeGreaterThan(0.95);
    }
  });

  test('redirects to index.html on 401 session expiration and preserves form inputs on 400 validation failure', async ({ page }) => {
    await page.route('**/api/expenses/user/*', async route => {
      if (route.request().method() === 'GET') {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Token expired' }) });
      }
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Invalid amount' }) });
    });

    await page.reload();
    await expect(page).toHaveURL(/index\.html/);

    await page.unrouteAll();
    await seedSession(page);
    await mockDashboardApi(page);
    await page.route('**/api/expenses**', async route => {
      if (route.request().method() === 'POST') {
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Amount must be positive' }) });
      }
      return route.fallback();
    });

    await page.goto('/dashboard.html');
    await openExpenseModal(page);
    await page.locator('#expDesc').fill('Draft Espresso');
    await page.locator('#expAmount').fill('250');
    await page.locator('#expenseForm button[type="submit"]').click();
    await page.waitForTimeout(250);

    await expect(page.locator('#expenseModal')).toHaveClass(/open/);
    await expect(page.locator('#expDesc')).toHaveValue('Draft Espresso');
    await expect(page.locator('#expAmount')).toHaveValue('250');
  });

  test('styles Smart Pulse quick-add textbox with standard .input token styling', async ({ page }) => {
    await seedSession(page);
    await mockDashboardApi(page);
    await page.goto('/dashboard.html');
    const quickInput = page.locator('#spNlInput');
    await expect(quickInput).toBeVisible();
    await expect(quickInput).toHaveClass(/\binput\b/);
    const borderRadius = await quickInput.evaluate(el => parseFloat(getComputedStyle(el).borderRadius));
    expect(borderRadius).toBeGreaterThanOrEqual(8);
  });

  test('renders 12-Week Activity Mosaic with square cells and footer inside its split-pane on large displays', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSession(page);
    await mockDashboardApi(page);
    await page.goto('/dashboard.html');

    const bento = page.locator('.mosaic-insights-bento');
    await expect(bento).toBeVisible();
    await expect(bento.locator(':scope > .split-pane')).toHaveCount(2);
    await expect(bento.locator(':scope > #heatmapFootStats')).toHaveCount(0);
    await expect(bento.locator(':scope > .split-pane').first().locator('#heatmapFootStats')).toBeVisible();
    await expect(bento.locator(':scope > .split-pane').first().locator('#heatmapLegend')).toBeVisible();

    const firstCellRect = await page.locator('#spendHeatmapGrid .hm-cell').first().boundingBox();
    expect(firstCellRect).not.toBeNull();
    expect(Math.abs((firstCellRect?.width || 0) - (firstCellRect?.height || 0))).toBeLessThanOrEqual(1.5);
    expect(firstCellRect?.width || 0).toBeGreaterThanOrEqual(16);

    const cardBox = await bento.boundingBox();
    const footBox = await page.locator('#heatmapFootStats').boundingBox();
    expect(cardBox).not.toBeNull();
    expect(footBox).not.toBeNull();
    if (cardBox && footBox) {
      expect(footBox.x - cardBox.x).toBeGreaterThanOrEqual(18);
      expect((cardBox.y + cardBox.height) - (footBox.y + footBox.height)).toBeGreaterThanOrEqual(16);
    }
  });

  test('renders Cash Runway buffer/burn details and accurate Weekend Spend Rhythm copy', async ({ page }) => {
    await seedSession(page);
    await mockDashboardApi(page);
    await page.goto('/dashboard.html');

    const strip = page.locator('#insightsStrip');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('Cash Runway ·');
    await expect(strip).toContainText('Buffer of');
    await expect(strip).toContainText('/day burn');
    await expect(strip).toContainText('Weekend Spend Rhythm');
    await expect(strip).toContainText('Mon–Fri');
    await expect(strip).not.toContainText('Exceeded cap by ₹0.00');
  });
});
