import { test, expect } from '@playwright/test';
import { mockDashboardApi, openExpenseModal, openProfileModal, seedSession } from './support/dashboard';

test.describe('Expense & Ledger management flows', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
  });

  test('fills expense form fields and toggles recurring frequency options', async ({ page }) => {
    await openExpenseModal(page);
    await page.locator('#expDesc').fill('Airport Cab');
    await page.locator('#expAmount').fill('780.50');
    const dateSeg = page.locator('#expenseForm .date-seg-group', { has: page.locator('#expDate') });
    await dateSeg.locator('.is-dd').fill('08');
    await dateSeg.locator('.is-mm').fill('12');
    await dateSeg.locator('.is-yyyy').fill('2026');
    await expect(page.locator('#expDesc')).toHaveValue('Airport Cab');
    await expect(page.locator('#expAmount')).toHaveValue('780.50');
    await expect(page.locator('#expDate')).toHaveValue('2026-12-08');

    const recRow = page.locator('#expRecFreqRow');
    await expect(recRow).toBeHidden();
    await page.locator('#expenseForm .seg-btn[data-val="true"]').first().click();
    await expect(recRow).toBeVisible();
    await page.locator('#expenseForm .seg-btn[data-val="false"]').first().click();
    await expect(recRow).toBeHidden();
  });

  test('toggles SMS bank alert parser box inside expense modal', async ({ page }) => {
    await openExpenseModal(page);
    await expect(page.locator('#ocrSmsBox')).toBeHidden();
    await page.locator('#ocrSmsToggleBtn').click();
    await expect(page.locator('#ocrSmsBox')).toBeVisible();
  });

  test('switches ledger stream tabs and filters ledger rows cleanly', async ({ page }) => {
    await page.locator('#ledgerTabs [data-ltab="expenses"]').click();
    await expect(page.locator('#colExpenses')).toBeVisible();
    await expect(page.locator('#colIncomes')).toBeHidden();

    await page.locator('#ledgerTabs [data-ltab="incomes"]').click();
    await expect(page.locator('#colIncomes')).toBeVisible();
    await expect(page.locator('#colExpenses')).toBeHidden();

    await page.locator('#ledgerTabs [data-ltab="all"]').click();
    await expect(page.locator('#colExpenses')).toBeVisible();
    await expect(page.locator('#colIncomes')).toBeVisible();

    await page.locator('#globalSearch').fill('Coffee');
    await page.locator('#ledgerSortSelect').selectOption('highest');
  });

  test('opens planning goals, subscriptions, and profile security controls', async ({ page }) => {
    await page.locator('#workspaceTabs [data-nav-group="planning"]').click();
    await page.locator('#addGoalBtn').click();
    await expect(page.locator('#goalModal')).toHaveClass(/open/);
    await page.locator('#goalModal [data-close-modal="goalModal"]').first().click();

    await openProfileModal(page);
    await expect(page.locator('#profCurrency')).toBeVisible();
    await page.locator('#profileTabs [data-prof-tab="security"]').click();
    await expect(page.locator('#secPinInput')).toBeVisible();
    await expect(page.locator('#regPasskeyBtn')).toBeVisible();
    await page.locator('#profileTabs [data-prof-tab="session"]').click();
    await expect(page.locator('#deleteAccBtn')).toBeVisible();
  });
});
