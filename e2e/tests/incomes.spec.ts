import { test, expect } from '@playwright/test';
import { mockDashboardApi, openIncomeModal, seedSession } from './support/dashboard';

test.describe('Income management interactions', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
  });

  test('opens income modal, fills details, and toggles custom recurring interval', async ({ page }) => {
    await openIncomeModal(page);
    await page.locator('#incSource').fill('Consulting Retainer');
    await page.locator('#incAmount').fill('4500.00');
    const dateSeg = page.locator('#incomeForm .date-seg-group', { has: page.locator('#incDate') });
    await dateSeg.locator('.is-dd').fill('10');
    await dateSeg.locator('.is-mm').fill('12');
    await dateSeg.locator('.is-yyyy').fill('2026');
    await page.locator('#incDesc').fill('Q4 Advisory');

    await expect(page.locator('#incSource')).toHaveValue('Consulting Retainer');
    await expect(page.locator('#incAmount')).toHaveValue('4500.00');
    await expect(page.locator('#incDate')).toHaveValue('2026-12-10');
    await expect(page.locator('#incDesc')).toHaveValue('Q4 Advisory');

    await expect(page.locator('#incIntervalField')).toBeHidden();
    await page.locator('#incomeForm .field', { has: page.locator('#incRecurring') }).locator('.seg-btn[data-val="true"]').click();
    await page.locator('#incomeForm .field', { has: page.locator('#incFrequency') }).locator('.cselect-btn').click();
    await page.locator('#cselectPortalMenu .cselect-opt', { hasText: 'Custom Days' }).first().click();
    await expect(page.locator('#incIntervalField')).toBeVisible();

    await page.locator('#incomeForm .field', { has: page.locator('#incFrequency') }).locator('.cselect-btn').click();
    await page.locator('#cselectPortalMenu .cselect-opt', { hasText: 'Monthly' }).first().click();
    await expect(page.locator('#incIntervalField')).toBeHidden();

    await page.locator('#incomeModal [data-close-modal="incomeModal"]').first().click();
    await expect(page.locator('#incomeModal')).not.toHaveClass(/open/);
  });
});
