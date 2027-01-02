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
    await expect(page.locator('#incDate')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await dateSeg.locator('.is-yyyy').fill('2026');
    await dateSeg.locator('.is-mm').fill('12');
    await dateSeg.locator('.is-dd').fill('10');
    await dateSeg.locator('.is-dd').blur();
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

  test('editing recurring income preserves recurring fields and refreshes KPI + monthly cashflow', async ({ page }) => {
    const today = new Date().toISOString().slice(0, 10);
    let incomesState: Array<Record<string, unknown>> = [
      {
        id: 21,
        source: 'Salary',
        description: 'Monthly Payroll',
        amount: 60000,
        incomeDate: today,
        kind: 'SALARY',
        isRecurring: true,
        recurring: true,
        frequency: 'WEEKLY',
      },
    ];
    let expensesState: Array<Record<string, unknown>> = [
      {
        id: 12,
        description: 'Metro Pass',
        amount: 650,
        expenseDate: today,
        category: 'TRANSPORT',
        categoryName: 'TRANSPORT',
        recurring: true,
        isRecurring: true,
        frequency: 'MONTHLY',
      },
    ];
    let recurringState: Array<Record<string, unknown>> = [
      { id: 101, description: 'Metro Pass', amount: 650, frequency: 'MONTHLY', categoryName: 'TRANSPORT' },
    ];
    let lastUpdatedIncomePayload: Record<string, unknown> | undefined;
    let recurringCreateCalled = false;

    await page.unroute('**/api/**');
    await page.route('**/api/**', async (route) => {
      const req = route.request();
      const method = req.method();
      const path = new URL(req.url()).pathname;
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

      if (path.endsWith('/auth/config')) return json({ emailVerificationRequired: false });
      if (path.includes('/categories/')) return json([{ id: 1, name: 'FOOD' }, { id: 2, name: 'TRANSPORT' }]);
      if (path.includes('/expenses/recurring/') && method === 'POST') {
        recurringCreateCalled = true;
        const body = req.postDataJSON() as Record<string, unknown>;
        const newSub = { id: 102, description: body.description, amount: body.amount, frequency: body.frequency || 'MONTHLY', categoryName: 'TRANSPORT' };
        recurringState = [...recurringState, newSub];
        expensesState = [...expensesState, { id: 13, ...body, categoryName: 'TRANSPORT', recurring: true, isRecurring: true }];
        return json({ message: 'Recurring Expense Setup Successfully' });
      }
      if (path.includes('/expenses/recurring/user/')) return json(recurringState);
      if (path.includes('/expenses/user/')) return json(expensesState);
      if (path.includes('/incomes/') && method === 'PUT') {
        lastUpdatedIncomePayload = req.postDataJSON() as Record<string, unknown>;
        incomesState = [{ ...incomesState[0], ...lastUpdatedIncomePayload }];
        return json(incomesState[0]);
      }
      if (path.includes('/incomes/user/')) return json(incomesState);
      if (path.includes('/budgets/')) return json([]);
      if (path.includes('/goals/')) return json([]);
      if (path.includes('/loans/')) return json([]);
      if (path.includes('/notifications/')) return json([]);
      if (path.includes('/users/') || path.includes('/profile')) {
        return json({ id: 1, name: 'Test User', currency: 'INR', role: 'USER' });
      }
      if (path.includes('/ml/health') || path.includes('/health')) return json({ status: 'UP' });
      return json({});
    });

    await page.goto('/dashboard.html');
    await expect(page.locator('#totalInflowVal')).toContainText('60,000');

    await page.locator('[data-edit-inc="21"]').click();
    await expect(page.locator('#incomeModal')).toHaveClass(/open/);
    await expect(page.locator('#incRecurring')).toHaveValue('true');
    await expect(page.locator('#incFrequency')).toHaveValue('WEEKLY');

    await page.locator('#incAmount').fill('75000');
    await page.locator('#incomeForm button[type="submit"]').click();

    await expect.poll(() => lastUpdatedIncomePayload).toBeDefined();
    expect(lastUpdatedIncomePayload?.isRecurring).toBe(true);
    expect(lastUpdatedIncomePayload?.frequency).toBe('WEEKLY');
    await expect(page.locator('#totalInflowVal')).toContainText('75,000');
    await expect(page.locator('#mfBody')).toContainText('75,000');

    // Creating a new recurring expense from Expense modal syncs to /expenses/recurring and updates totals + subs KPI
    await page.locator('.topbar [data-new-expense]').click();
    await page.locator('#expDesc').fill('Cloud Storage');
    await page.locator('#expAmount').fill('1000');
    await page.locator('#expenseForm .seg-btn[data-val="true"]').first().click();
    await page.locator('#expenseForm button[type="submit"]').click();

    await expect.poll(() => recurringCreateCalled).toBe(true);
    await expect(page.locator('#totalOutflowVal')).toContainText('1,650');
    await expect(page.locator('#subsTotalVal')).toContainText('1,650');
    await expect(page.locator('#subsCountBadge')).toContainText('2 active');
  });

  test('logs CUSTODY safekeeping deposits badged in ledger while excluding from inflows and outflows', async ({ page }) => {
    const today = new Date().toISOString().slice(0, 10);
    const custodyItem = {
      id: 99,
      source: 'Friend Safekeeping',
      amount: 25000,
      incomeDate: today,
      description: 'Holding safely for sister',
      kind: 'CUSTODY',
      isRecurring: false,
    };

    let createdPayload: Record<string, unknown> | undefined;
    const baseIncomes = [
      { id: 21, source: 'Primary Salary', amount: 50000, incomeDate: today, description: 'Monthly salary', kind: 'SALARY', isRecurring: false },
    ];
    let incomes = [...baseIncomes];

    await page.route('**/api/incomes/user/**', async (route) => {
      const req = route.request();
      if (req.method() === 'POST') {
        createdPayload = req.postDataJSON() as Record<string, unknown>;
        incomes = [...baseIncomes, custodyItem];
        await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(custodyItem) });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(incomes) });
    });

    await page.reload();
    await expect(page.locator('#totalInflowVal')).toContainText('50,000');

    await openIncomeModal(page);
    await page.locator('#incomeForm .seg-btn[data-val="CUSTODY"]').click();
    await expect(page.locator('#incomeForm .field', { has: page.locator('#incRecurring') })).toBeHidden();
    await expect(page.locator('#incomeForm .field', { has: page.locator('#incCountsMonth') })).toBeHidden();

    await page.locator('#incSource').fill('Friend Safekeeping');
    await page.locator('#incAmount').fill('25000');
    await page.locator('#incomeForm button[type="submit"]').click();

    await expect.poll(() => createdPayload).toBeDefined();
    expect(createdPayload?.kind).toBe('CUSTODY');
    expect(createdPayload?.isRecurring).toBe(false);

    await expect(page.locator('#incomeList')).toContainText('Friend Safekeeping');
    await expect(page.locator('#incomeList')).toContainText('SAFEKEEPING · EXCLUDED');
    await expect(page.locator('#totalInflowVal')).toContainText('50,000');
    await expect(page.locator('#mfBody')).toContainText('50,000');
    await expect(page.locator('#totalOutflowVal')).toContainText('830');
  });
});
