import { test, expect } from '@playwright/test';
import { mockDashboardApi, openProfileModal, seedSession } from './support/dashboard';

test.describe('Dashboard structure and navigation', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page, { name: 'Yogeshwaran' });
    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
  });

  test('renders top bar, left rail profile, and unified architectural KPI plinth', async ({ page }) => {
    await expect(page.locator('#welcomeLine')).toContainText('Yogeshwaran');
    await expect(page.locator('.kpi-4')).toBeVisible();
    await expect(page.locator('.kpi-4 > .kpi-tile')).toHaveCount(4);
    await expect(page.locator('#netLiquidityVal')).toBeVisible();
    await expect(page.locator('#totalInflowVal')).toBeVisible();
    await expect(page.locator('#totalOutflowVal')).toBeVisible();
    await expect(page.locator('#savingsRateVal')).toBeVisible();
    await expect(page.locator('#mfQuickNet')).toBeVisible();
  });

  test('opens profile modal and currency selector', async ({ page }) => {
    await openProfileModal(page);
    await expect(page.locator('#profName')).toBeVisible();
    await expect(page.locator('#profCurrency')).toBeVisible();
  });

  test('switches workspace groups and exposes all 5 analytics charts', async ({ page }) => {
    await expect(page.locator('#ringCanvas')).toBeVisible();

    await page.locator('#workspaceTabs [data-nav-group="analytics"]').click();
    await expect(page.locator('#categoryChart')).toBeVisible();
    await expect(page.locator('#trendChart')).toBeVisible();
    await expect(page.locator('#recurringChart')).toBeVisible();
    await expect(page.locator('#dayOfWeekChart')).toBeVisible();
    await expect(page.locator('#budgetVsActualChart')).toBeVisible();
    expect(await page.locator('canvas').count()).toBeGreaterThanOrEqual(6);
  });

  test('renders insights strip, activity mosaic, money flow, and ledger rows', async ({ page }) => {
    await expect(page.locator('#spendHeatmapGrid')).toBeVisible();
    await expect(page.locator('#insightsStrip .insight-card')).toHaveCount(3);
    await expect(page.locator('#mfBody')).toBeVisible();
    await page.locator('#mfPrev').click();
    await page.locator('#mfNext').click();
    await expect(page.locator('#expenseList .tx-row')).toHaveCount(2);
    await expect(page.locator('#incomeList .tx-row')).toHaveCount(1);
  });
});
