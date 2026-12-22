import { expect, type Page } from '@playwright/test';

/**
 * A structurally valid, unexpired JWT for mocked logins. The web app decodes the token and discards the session
 * when it cannot (SessionStore.isTokenExpired), so an arbitrary string such as 'mock-token' would sign the user out.
 */
export function fakeJwt(uid = 1, ttlSeconds = 24 * 60 * 60): string {
  const base64Url = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  return [
    base64Url({ alg: 'none', typ: 'JWT' }),
    base64Url({ sub: 'test@example.com', uid, exp: Math.floor(Date.now() / 1000) + ttlSeconds }),
    'e2e-signature',
  ].join('.');
}

export async function seedSession(page: Page, opts: { role?: string; name?: string; currency?: string } = {}): Promise<void> {
  await page.evaluate(({ role, name, currency }) => {
    // The web app rejects tokens it cannot decode (SessionStore.isTokenExpired), so the seeded token must be a
    // structurally valid, unexpired JWT: base64url(header).base64url(payload).signature. The signature is never
    // verified client-side, and every API call in these tests is mocked.
    const base64Url = (value: unknown): string =>
      btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const token = [
      base64Url({ alg: 'none', typ: 'JWT' }),
      base64Url({ sub: 'test@example.com', uid: 1, exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60 }),
      'e2e-signature',
    ].join('.');
    localStorage.setItem('userId', '1');
    localStorage.setItem('userName', name);
    localStorage.setItem('userEmail', 'test@example.com');
    localStorage.setItem('userRole', role);
    localStorage.setItem('userCurrency', currency);
    localStorage.setItem('authToken', token);
  }, {
    role: opts.role || 'USER',
    name: opts.name || 'Test User',
    currency: opts.currency || 'INR',
  });
}

export async function mockDashboardApi(page: Page): Promise<void> {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const json = (body: unknown, status = 200) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

    if (path.endsWith('/auth/config')) {
      return json({ emailVerificationRequired: false, emailConfigured: false, googleOAuthEnabled: false });
    }
    if (path.includes('/categories/user/')) {
      return json([
        { id: 1, name: 'FOOD' },
        { id: 2, name: 'TRANSPORT' },
        { id: 3, name: 'UTILITIES' },
      ]);
    }
    if (path.includes('/expenses/user/')) {
      return json([
        { id: 11, description: 'Filter Coffee', amount: 180, expenseDate: '2026-12-08', category: 'FOOD', categoryName: 'FOOD', paymentMethod: 'UPI', recurring: false },
        { id: 12, description: 'Metro Pass', amount: 650, expenseDate: '2026-12-07', category: 'TRANSPORT', categoryName: 'TRANSPORT', paymentMethod: 'CARD', recurring: true, frequency: 'MONTHLY' },
      ]);
    }
    if (path.includes('/incomes/user/')) {
      return json([
        { id: 21, source: 'Salary', description: 'Monthly Payroll', amount: 60000, incomeDate: '2026-12-01', kind: 'SALARY', recurring: true },
      ]);
    }
    if (path.includes('/budgets/')) {
      return json([{ id: 31, category: 'FOOD', monthlyLimit: 5000, spentAmount: 180, period: 'MONTHLY' }]);
    }
    if (path.includes('/goals/')) {
      return json([{ id: 41, name: 'Emergency Reserve', targetAmount: 100000, currentAmount: 35000 }]);
    }
    if (path.includes('/loans/')) return json([]);
    if (path.includes('/notifications/')) return json([]);
    if (path.includes('/users/') || path.includes('/profile')) {
      return json({ id: 1, name: 'Test User', email: 'test@example.com', username: 'test_user', currency: 'INR', role: 'USER' });
    }
    if (path.includes('/ml/health') || path.includes('/health')) return json({ status: 'UP' });
    if (path.includes('/ml/')) return json({ predictedCategory: 'FOOD', confidence: 0.92, predictions: [{ category: 'FOOD', confidence: 0.92 }] });
    if (path.includes('/summary')) return json({ totalBalance: 59170, totalIncome: 60000, totalExpense: 830, netSavings: 59170 });
    return json({});
  });
}

export type WorkspaceGroup = 'overview' | 'analytics' | 'planning' | 'all';

/**
 * Switches the dashboard workspace group through whichever navigation is visible: the left rail on desktop
 * (>= 1024px), where the workspace tabs are intentionally hidden, and the workspace tabs on narrow screens.
 */
export async function openWorkspaceGroup(page: Page, group: WorkspaceGroup): Promise<void> {
  await page
    .locator(`#railNav [data-nav-group="${group}"], #workspaceTabs [data-nav-group="${group}"]`)
    .filter({ visible: true })
    .click();
}

export async function openProfileModal(page: Page): Promise<void> {
  await page.locator('.user-chip').click();
  await expect(page.locator('#profileModal')).toHaveClass(/open/);
}

export async function openExpenseModal(page: Page): Promise<void> {
  await page.locator('.topbar [data-new-expense]').click();
  await expect(page.locator('#expenseModal')).toHaveClass(/open/);
}

export async function openIncomeModal(page: Page): Promise<void> {
  await page.locator('.mobile-income-btn').click();
  await expect(page.locator('#incomeModal')).toHaveClass(/open/);
}
