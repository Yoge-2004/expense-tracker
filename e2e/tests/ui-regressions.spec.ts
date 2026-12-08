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
});
