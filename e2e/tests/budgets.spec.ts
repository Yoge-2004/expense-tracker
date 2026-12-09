import { test, expect } from '@playwright/test';
import { mockDashboardApi, seedSession } from './support/dashboard';

test.describe('Budget governance and modal interactions', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await page.locator('#workspaceTabs [data-nav-group="planning"]').click();
  });

  test('renders budgets grid and opens monthly budget modal', async ({ page }) => {
    await expect(page.locator('#budgetsGrid')).toBeVisible();
    await page.locator('#addBudgetBtn').click();
    await expect(page.locator('#budgetModal')).toHaveClass(/open/);
    await expect(page.locator('#budCategory')).toBeAttached();
    await expect(page.locator('#budLimit')).toBeVisible();
    await expect(page.locator('#budPeriod')).toBeAttached();
  });

  test('fills budget form fields and closes modal', async ({ page }) => {
    await page.locator('#addBudgetBtn').click();
    await expect(page.locator('#budgetModal')).toHaveClass(/open/);

    await page.locator('#budLimit').fill('2500.50');
    await expect(page.locator('#budLimit')).toHaveValue('2500.50');

    await page.locator('#budPeriod').selectOption('CUSTOM');
    await expect(page.locator('#budInterval')).toBeVisible();
    await expect(page.locator('.date-seg-group', { has: page.locator('#budStart') })).toBeVisible();
    await expect(page.locator('.date-seg-group', { has: page.locator('#budEnd') })).toBeVisible();

    await page.locator('#budgetModal [data-close-modal="budgetModal"]').first().click();
    await expect(page.locator('#budgetModal')).not.toHaveClass(/open/);
  });
});
