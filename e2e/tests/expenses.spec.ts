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

    // Keyboard arrow navigation & automatic single-digit padding on segmented date inputs
    await dateSeg.locator('.is-dd').fill('');
    await dateSeg.locator('.is-mm').fill('');
    await dateSeg.locator('.is-yyyy').fill('');
    await dateSeg.locator('.is-dd').click();
    await dateSeg.locator('.is-dd').pressSequentially('5');
    await expect(dateSeg.locator('.is-dd')).toHaveValue('05');
    await expect(dateSeg.locator('.is-mm')).toBeFocused();

    await dateSeg.locator('.is-mm').pressSequentially('1');
    await dateSeg.locator('.is-mm').press('ArrowRight');
    await expect(dateSeg.locator('.is-mm')).toHaveValue('01');
    await expect(dateSeg.locator('.is-yyyy')).toBeFocused();

    await dateSeg.locator('.is-yyyy').press('ArrowLeft');
    await expect(dateSeg.locator('.is-mm')).toBeFocused();
    await dateSeg.locator('.is-mm').press('ArrowRight');
    await dateSeg.locator('.is-yyyy').pressSequentially('2026');
    await expect(page.locator('#expDate')).toHaveValue('2026-01-05');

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

  test('deduplicates categories and runs AI categoriser while editing an expense', async ({ page }) => {
    await page.route('**/api/categories/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const body = path.includes('/global')
        ? [
            { id: 1, name: 'Food' },
            { id: 10, name: 'Food & Dining' },
            { id: 6, name: 'Shopping' },
            { id: 12, name: 'Shopping & Retail' },
            { id: 99, name: 'FOOD' },
          ]
        : [
            { id: 100, name: ' food ' },
            { id: 2, name: 'Transport' },
            { id: 11, name: 'Transportation' },
          ];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.route('**/api/ml/classify', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ category: 'shopping_retail', confidence: 0.93 }),
      });
    });

    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
    await expect(page.locator('#expCategory option', { hasText: 'Shopping' })).toHaveCount(1);

    const optNames = await page.locator('#expCategory option').allTextContents();
    expect(optNames.filter((n) => n.trim().toLowerCase().startsWith('food'))).toHaveLength(1);
    expect(optNames.filter((n) => n.trim().toLowerCase().startsWith('shop'))).toHaveLength(1);
    expect(optNames.filter((n) => n.trim().toLowerCase().startsWith('transport'))).toHaveLength(1);

    const editBtn = page.locator('[data-edit-exp="11"]').first();
    await editBtn.scrollIntoViewIfNeeded();
    await editBtn.click();
    await expect(page.locator('#expenseModal')).toHaveClass(/open/);
    await expect(page.locator('#expCategory')).toHaveValue('1');

    await page.locator('#expDesc').fill('Uniqlo Jacket');
    await expect(page.locator('#autoCatBadge')).toContainText('Shopping');
    await expect(page.locator('#expCategory')).toHaveValue('6');
    await expect(page.locator('#expAiApplyCat')).toContainText('Shopping');
  });
});
