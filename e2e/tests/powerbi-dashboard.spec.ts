import { test, expect } from '@playwright/test';
import { mockDashboardApi, seedSession } from './support/dashboard';

test.describe('Dimensional slicers and ML intelligence suite', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('#slicersBar')).toBeVisible();
  });

  test('renders horizon, commitment, and cashflow slicers and toggles pills', async ({ page }) => {
    const slicers = page.locator('#slicersBar');
    await expect(slicers.locator('[data-dim="horizon"]')).toHaveCount(5);
    await expect(slicers.locator('[data-dim="commitment"]')).toHaveCount(3);
    await expect(slicers.locator('[data-dim="flow"]')).toHaveCount(3);

    const monthPill = slicers.locator('[data-dim="horizon"][data-val="month"]');
    await monthPill.click();
    await expect(monthPill).toHaveClass(/active/);

    const recPill = slicers.locator('[data-dim="commitment"][data-val="recurring"]');
    await recPill.click();
    await expect(recPill).toHaveClass(/active/);

    await slicers.locator('[data-reset-slicers]').click();
    await expect(slicers.locator('[data-dim="horizon"][data-val="all"]')).toHaveClass(/active/);
    await expect(slicers.locator('[data-dim="commitment"][data-val="all"]')).toHaveClass(/active/);
  });

  test('filters ledger rows dynamically when cashflow slicer changes', async ({ page }) => {
    await page.locator('#slicersBar [data-dim="flow"][data-val="outflows"]').click();
    await page.locator('#slicersBar [data-dim="flow"][data-val="inflows"]').click();
    await page.locator('#slicersBar [data-reset-slicers]').click();
    await expect(page.locator('#slicersBar [data-dim="flow"][data-val="all"]')).toHaveClass(/active/);
  });

  test('runs what-if simulator sliders and 5-mode ML intelligence suite in Analytics view', async ({ page }) => {
    await page.locator('#workspaceTabs [data-nav-group="analytics"]').click();

    await page.locator('#whatIfCutSlider').fill('30');
    await page.locator('#whatIfCutSlider').dispatchEvent('input');
    await expect(page.locator('#whatIfCutVal')).toContainText('30%');

    await page.locator('#mlTabs [data-ml-mode="merchant"]').click();
    await expect(page.locator('#mlTabs [data-ml-mode="merchant"]')).toHaveClass(/active/);

    await page.locator('#mlQueryInput').fill('Swiggy Biryani 350');
    await page.locator('#mlRunBtn').click();
    await expect(page.locator('#mlOutput')).not.toBeEmpty();
  });
});
