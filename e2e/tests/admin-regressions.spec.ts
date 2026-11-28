import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * The admin console: every tab must actually show, and the calls it makes must match the backend.
 *
 * Two regressions this guards:
 *  - the HTML moved to `.d-none` (display: none !important) while the tab switcher kept setting an inline
 *    `style.display = "block"`, so every tab except Mission Control stayed hidden and looked empty;
 *  - three admin calls used the wrong HTTP method / path (status PUT instead of PATCH, role PUT instead of
 *    POST, ML sandbox under /sandbox/predict) and sent or read the wrong field names.
 */

const users = Array.from({ length: 12 }, (_, index) => ({
  id: index + 1,
  name: `User ${index + 1}`,
  username: `user${index + 1}`,
  email: `u${index + 1}@example.com`,
  role: 'ROLE_USER',
  accountLocked: false,
  expenseCount: (index + 1) * 3,
  createdAt: '2026-10-01T10:00:00',
}));

type Written = { method: string; path: string; body: string | null };

/** Answers every admin endpoint with the shape the backend's DTOs actually have. */
const mockAdminApi = async (page: Page): Promise<Written[]> => {
  const written: Written[] = [];
  await page.route('**/api/**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^.*\/api/, '');
    const method = request.method();
    const origin = request.headers()['origin'] || 'http://localhost:5500';
    const corsHeaders = {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'access-control-allow-headers': 'Content-Type, Authorization, X-Browser-Session, X-XSRF-TOKEN, X-Step-Up-Pin',
      'vary': 'Origin',
    };
    const reply = (body: unknown) =>
      route.fulfill({
        status: 200,
        headers: corsHeaders,
        body: JSON.stringify(body),
      });

    if (path.startsWith('/webauthn/')) return route.continue();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders });
    if (method !== 'GET') written.push({ method, path, body: request.postData() });

    if (path === '/health') return reply({ status: 'UP' });
    if (path === '/admin/me/permissions') {
      return reply({ role: 'ROLE_SUPER_ADMIN', username: 'admin', canModifyRoles: true, canTriggerFailover: true, canBroadcastNotifications: true });
    }
    if (path === '/admin/metrics/summary') return reply({ totalUsers: users.length });
    if (path === '/admin/users') return reply({ content: users, totalPages: 1, totalElements: users.length });
    if (path === '/admin/ml/stats') {
      return reply({ totalFeedbackCount: 1234, pendingFeedbackCount: 7, reviewedFeedbackCount: 1227, activeModelVersion: 'tfidf-v9', averageConfidence: 0.8, status: 'OK' });
    }
    if (path === '/admin/ml/test-prediction') {
      return reply({ category: 'Food', confidence: 0.91, topK: [{ category: 'Food', confidence: 0.91 }, { category: 'Shopping', confidence: 0.05 }], modelRevision: 'r1', modelType: 'tfidf' });
    }
    if (path === '/admin/ml/feedback/pending') return reply({ content: [], totalPages: 0 });
    if (path === '/admin/ml/retrain/logs') return reply({ runs: [], terminalLogs: [] });
    if (path === '/admin/resilience/status') return reply({ space: 'owner/space', isConfigured: true, statusMessage: 'ok' });
    if (path === '/admin/resilience/database-state') {
      return reply({
        server: { status: 'ONLINE', latencyMs: 2, activeConnections: 1, maxConnections: 10 },
        neon: { status: 'STANDBY', latencyMs: 24, activeConnections: 0, maxPoolSize: 10 },
        huggingFace: { status: 'STANDBY', latencyMs: 42, isConfigured: true }
      });
    }
    if (path === '/admin/system/telemetry') {
      return reply({
        processCpuPercent: 12,
        systemCpuPercent: 25,
        physicalRamUsedMb: 1024,
        physicalRamTotalMb: 4096,
        heapUsedMb: 256,
        heapMaxMb: 1024,
        diskUsedGb: 10,
        diskTotalGb: 50,
        diskFreeGb: 40,
        hikariActiveConnections: 1,
        hikariTotalConnections: 5,
        hikariMaxPoolSize: 10
      });
    }
    if (path === '/admin/metrics/trends') return reply([{ date: '2026-11-20', expenseAmount: 1200, incomeAmount: 3000 }]);
    if (path === '/admin/system/logs') return reply([{ timestamp: '2026-11-20T10:00:00Z', level: 'INFO', logger: 'System', message: 'Healthy' }]);
    if (path === '/admin/audit-logs') return reply({ content: [], totalPages: 1, totalElements: 0 });
    if (path.startsWith('/admin/data/')) return reply({ content: [], totalPages: 1, totalElements: 0 });
    return reply({});
  });
  return written;
};

const openAdmin = async (page: Page, viewport = { width: 375, height: 812 }) => {
  await page.setViewportSize(viewport);
  await page.goto('/index.html');
  await page.evaluate(() => {
    localStorage.setItem('token', 'admin-regression-token');
    localStorage.setItem('userId', '1');
    localStorage.setItem('userRole', 'ROLE_SUPER_ADMIN');
  });
  const written = await mockAdminApi(page);
  await page.goto('/admin.html');
  await expect(page.locator('#overviewTab')).toBeVisible();
  return written;
};

const openTab = (page: Page, tab: string) =>
  page.evaluate((id) => {
    document.querySelector<HTMLElement>(`.admin-nav-item[data-tab="${id}"]`)!.click();
  }, tab);

test.describe('Admin console', () => {
  test('every tab becomes visible when selected and the others hide', async ({ page }) => {
    await openAdmin(page);
    const tabs = await page.$$eval('.admin-nav-item[data-tab]', (items) => items.map((item) => item.getAttribute('data-tab') as string));
    expect(tabs.length).toBeGreaterThanOrEqual(7);

    for (const tab of tabs) {
      await openTab(page, tab);
      await expect(page.locator(`#${tab}`)).toBeVisible();
      const visibleViews = await page.$$eval('.admin-content-view', (views) =>
        views.filter((view) => getComputedStyle(view).display !== 'none').map((view) => view.id));
      expect(visibleViews).toEqual([tab]);
    }
  });

  test('User Intelligence lists the users instead of an empty pane', async ({ page }) => {
    await openAdmin(page);
    await openTab(page, 'usersTab');
    await expect(page.locator('#userTableBody tr')).toHaveCount(users.length);
    await expect(page.locator('#userTableBody')).toBeVisible();
  });

  test('ML tab shows the real stats and the sandbox uses the backend contract', async ({ page }) => {
    const written = await openAdmin(page);
    await openTab(page, 'mlTab');
    await expect(page.locator('#mlActiveModel')).toHaveText('tfidf-v9');
    await expect(page.locator('#mlPendingFeedback')).toContainText('7');
    await expect(page.locator('#mlTotalFeedback')).toHaveText('1,234');

    await page.fill('#sandboxTextInput', 'swiggy dinner');
    await page.click('#runSandboxInferenceBtn');
    await expect(page.locator('#sandboxTopCategory')).toHaveText('Food');
    await expect(page.locator('#sandboxCandidateBars .sandbox-cand-row')).toHaveCount(2);

    const call = written.find((entry) => entry.path === '/admin/ml/test-prediction');
    expect(call?.method).toBe('POST');
    expect(JSON.parse(call?.body ?? '{}')).toEqual({ description: 'swiggy dinner' });
  });

  test('account lock uses PATCH and role change uses POST', async ({ page }) => {
    const written = await openAdmin(page);
    await openTab(page, 'usersTab');
    await expect(page.locator('#userTableBody tr')).toHaveCount(users.length);

    await page.evaluate(() => document.querySelector<HTMLElement>('#userTableBody [data-action="inspect"][data-id="3"]')!.click());
    await page.evaluate(() => document.getElementById('drawerToggleLockBtn')!.click());
    await page.fill('#stepUpModalPinInput', '123456');
    await page.evaluate(() => document.getElementById('stepUpConfirmBtn')!.click());
    await expect.poll(() => written.some((entry) => entry.path === '/admin/users/3/status')).toBe(true);

    await page.evaluate(() => document.getElementById('drawerApplyRoleBtn')!.click());
    await page.fill('#stepUpModalPinInput', '123456');
    await page.evaluate(() => document.getElementById('stepUpConfirmBtn')!.click());
    await expect.poll(() => written.some((entry) => entry.path === '/admin/users/3/role')).toBe(true);

    expect(written.find((entry) => entry.path === '/admin/users/3/status')?.method).toBe('PATCH');
    expect(written.find((entry) => entry.path === '/admin/users/3/role')?.method).toBe('POST');
  });

  test('stays responsive without horizontal overflow or clipped controls across all tabs on 390px mobile', async ({ page }) => {
    await openAdmin(page, { width: 390, height: 844 });
    const tabs = await page.$$eval('.admin-nav-item[data-tab]', (items) =>
      items.map((item) => item.getAttribute('data-tab') as string)
    );

    for (const tab of tabs) {
      await openTab(page, tab);
      await expect(page.locator(`#${tab}`)).toBeVisible();

      const layout = await page.evaluate((tabId) => {
        const doc = document.documentElement;
        const pane = document.getElementById(tabId)!;
        const overflowButtons = Array.from(pane.querySelectorAll<HTMLElement>('button, .btn-primary, .btn-secondary'))
          .filter((btn) => {
            const style = getComputedStyle(btn);
            if (style.display === 'none' || btn.offsetParent === null) return false;
            const rect = btn.getBoundingClientRect();
            return rect.right > doc.clientWidth + 1 || rect.left < -1;
          })
          .map((btn) => btn.id || btn.textContent?.trim() || 'btn');

        return {
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          overflowButtons,
        };
      }, tab);

      expect(layout.scrollWidth, `Horizontal overflow on tab ${tab}`).toBeLessThanOrEqual(layout.clientWidth);
      expect(layout.overflowButtons, `Clipped buttons on tab ${tab}`).toEqual([]);
    }

    // Verify ML tab grid houses both evaluation sandbox and feedback queue, and modal renders without inline styles
    await openTab(page, 'mlTab');
    const mlGrid = await page.evaluate(() => {
      const grid = document.querySelector('#mlTab .admin-ml-grid');
      return {
        hasEval: Boolean(grid?.querySelector('#mlEvaluationSection')),
        hasQueue: Boolean(grid?.querySelector('#feedbackQueueList')),
      };
    });
    expect(mlGrid).toEqual({ hasEval: true, hasQueue: true });

    await page.locator('.ml-model-fleet-card').first().click();
    await expect(page.locator('#modelSpecsModal')).toHaveClass(/active/);
    const specInlineStyles = await page.locator('#modelSpecBody [style]').count();
    expect(specInlineStyles).toBe(0);
    await page.click('#closeModelSpecsBtn');
  });
});
