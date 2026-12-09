import { test, expect, type Page } from '@playwright/test';
import { mockDashboardApi, seedSession } from './support/dashboard';

function separated(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }, gap = 4): boolean {
  const horiz = a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x;
  const vert = a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y;
  return horiz || vert;
}

async function labelsNotClipped(page: Page) {
  return await page.evaluate(() => ['.topbar [data-new-expense]', '.mobile-income-btn'].map((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return false;
    return el.scrollWidth <= el.clientWidth + 1;
  }));
}

test.describe('Mobile dashboard & auth regressions', () => {
  test('keeps Record Expense and Record Income controls separated and visible on 360px phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');

    await expect(page.locator('.topbar')).toBeVisible();
    const expBtn = page.locator('.topbar [data-new-expense]');
    const incBtn = page.locator('.mobile-income-btn');
    await expect(expBtn).toBeVisible();
    await expect(incBtn).toBeVisible();

    const [b1, b2] = await Promise.all([expBtn.boundingBox(), incBtn.boundingBox()]);
    expect(b1).not.toBeNull();
    expect(b2).not.toBeNull();
    expect(b1!.x + b1!.width).toBeLessThanOrEqual(360);
    expect(b2!.x + b2!.width).toBeLessThanOrEqual(360);
    expect(separated(b1!, b2!)).toBe(true);
    expect(await labelsNotClipped(page)).toEqual([true, true]);
  });

  test('maintains zero horizontal overflow at 320px narrow mobile width', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');

    await expect(page.locator('.topbar')).toBeVisible();
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflowX).toBeLessThanOrEqual(0);
  });

  test('does not reload spontaneously after initial navigation', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);

    let navCount = 0;
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navCount += 1;
    });

    await page.goto('/dashboard.html');
    navCount = 0;
    await page.waitForTimeout(2500);
    expect(navCount).toBe(0);
    expect(page.url()).toContain('dashboard.html');
  });

  test('keeps workspace focus tabs and ledger tabs usable on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');

    const tabs = page.locator('#workspaceTabs');
    await expect(tabs).toBeVisible();
    await tabs.locator('[data-nav-group="analytics"]').click();
    await expect(page.locator('#trendChart')).toBeVisible();
    await tabs.locator('[data-nav-group="overview"]').click();

    await expect(page.locator('#expenseList .tx-row')).toHaveCount(2);
    const expTab = page.locator('#ledgerTabs [data-ltab="expenses"]');
    await expTab.scrollIntoViewIfNeeded();
    await expTab.click();
    await expect(expTab).toHaveClass(/active/);
    await expect(page.locator('#colIncomes')).toBeHidden();
    await page.locator('#ledgerTabs [data-ltab="all"]').click();
  });

  test('opens and closes expense and income modals cleanly on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');

    await page.locator('.topbar [data-new-expense]').click();
    await expect(page.locator('#expenseModal')).toHaveClass(/open/);
    await page.locator('#expenseModal [data-close-modal="expenseModal"]').first().click();
    await expect(page.locator('#expenseModal')).not.toHaveClass(/open/);

    await page.locator('.mobile-income-btn').click();
    await expect(page.locator('#incomeModal')).toHaveClass(/open/);
  });

  test('keeps signup currency portal dropdown open during mobile keyboard viewport shrink', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockDashboardApi(page);
    await page.goto('/register.html');

    const btn = page.locator('.cselect-btn').first();
    await btn.click();
    await expect(page.locator('#cselectPortalMenu')).toHaveClass(/open/);

    await page.setViewportSize({ width: 390, height: 500 });
    await page.waitForTimeout(100);
    await expect(page.locator('#cselectPortalMenu')).toHaveClass(/open/);

    await page.locator('#cselectPortalMenu .cselect-search').fill('USD');
    await page.locator('#cselectPortalMenu .cselect-opt', { hasText: 'USD' }).first().click();
    await expect(page.locator('#regCurrency')).toHaveValue('USD');
    await expect(page.locator('#cselectPortalMenu')).not.toHaveClass(/open/);
  });

  test('segregated date inputs type DD/MM/YYYY cleanly and calendar trigger opens picker without focusing text inputs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');

    await page.locator('.topbar [data-new-expense]').click();
    const dateSeg = page.locator('#expenseForm .date-seg-group', { has: page.locator('#expDate') });
    await dateSeg.locator('.is-dd').fill('14');
    await dateSeg.locator('.is-mm').fill('02');
    await dateSeg.locator('.is-yyyy').fill('2026');
    await expect(page.locator('#expDate')).toHaveValue('2026-02-14');

    await dateSeg.locator('.cal-open-btn').click();
    await expect(page.locator('#customCalendarModal')).toHaveClass(/open/);
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
    expect(focusedTag).not.toBe('INPUT');
  });

  test('keeps mobile dropdown menus inside viewport bounds and locks transitions during theme switch', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');

    await page.locator('[data-toggle-menu="importMenu"]').click();
    const box = await page.locator('#importMenu').boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(8);
    expect(box!.x + box!.width).toBeLessThanOrEqual(352);

    const hasLock = await page.evaluate(() => {
      document.querySelector<HTMLElement>('[data-toggle-theme]')?.click();
      return document.documentElement.classList.contains('theme-switching');
    });
    expect(hasLock).toBe(true);
  });
});
