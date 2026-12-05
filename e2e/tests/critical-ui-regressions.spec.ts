import { test, expect } from '@playwright/test';

/**
 * High-value regressions that must exercise the actual dashboard DOM state,
 * not only CSS geometry.
 */
test.describe('Critical UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const origin = request.headers()['origin'] || 'http://localhost:5500';
      const corsHeaders = {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization, X-Browser-Session, X-XSRF-TOKEN',
        'vary': 'Origin',
      };
      if (request.method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      const url = request.url();
      if (url.includes('/api/webauthn/')) {
        await route.continue();
        return;
      }
      if (url.includes('/api/health')) {
        await route.fulfill({ status: 200, headers: corsHeaders, body: '{"status":"UP"}' });
        return;
      }
      if (url.includes('/appearance')) {
        await route.fulfill({ status: 404, headers: corsHeaders, body: '{}' });
        return;
      }
      if (url.includes('/categories')) {
        await route.fulfill({ status: 200, headers: corsHeaders, body: '[{"id":1,"name":"Food"}]' });
        return;
      }
      if (url.includes('/metrics') || url.includes('/summary') || url.includes('/auth/session')) {
        await route.fulfill({ status: 200, headers: corsHeaders, body: '{}' });
        return;
      }
      await route.fulfill({ status: 200, headers: corsHeaders, body: '[]' });
    });

    await page.goto('/index.html');
    await page.evaluate(() => {
      localStorage.setItem('token', 'fake-critical-ui-token');
      localStorage.setItem('userId', '1');
      localStorage.setItem('userName', 'Test User');
      localStorage.setItem('userEmail', 'test@test.com');
      localStorage.setItem('theme', 'dark');
    });
    await page.goto('/dashboard.html');
    await page.waitForSelector('.top-bar', { state: 'visible', timeout: 5000 });
  });

  test('loads and applies the web fonts', async ({ page }) => {
    const fontState = await page.evaluate(async () => {
      await document.fonts.ready;
      const body = getComputedStyle(document.body).fontFamily;
      const metricStyle = getComputedStyle(document.querySelector('.metric-value')!);
      const numeric = metricStyle.fontFamily;
      const bodyFontLoaded = document.fonts.check('16px "Hanken Grotesk"');
      // Browsers only fetch the faces text actually uses, so check the weight the numbers render in.
      const monoFontLoaded = document.fonts.check(`${metricStyle.fontWeight} 16px "IBM Plex Mono"`);
      const fontLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[href*="fonts.googleapis.com/css2"]'))
        .map(link => link.href);
      return { body, numeric, bodyFontLoaded, monoFontLoaded, fontLinks };
    });

    expect(fontState.body).toContain('Hanken Grotesk');
    expect(fontState.numeric).toContain('IBM Plex Mono');
    expect(fontState.bodyFontLoaded).toBe(true);
    expect(fontState.monoFontLoaded).toBe(true);
    expect(fontState.fontLinks.length).toBeGreaterThan(0);
    expect(fontState.fontLinks.every(href => href.includes('fonts.googleapis.com'))).toBe(true);
  });

  test('opens and visibly renders the expense modal', async ({ page }) => {
    const modal = page.locator('#expenseModal');
    const dialog = modal.locator(':scope > .modal');

    await expect(modal).not.toHaveClass(/active/);
    await page.locator('#openModalBtn').click();
    await expect(modal).toHaveClass(/active/);
    await expect.poll(async () => dialog.evaluate(element => Number.parseFloat(getComputedStyle(element).opacity))).toBeGreaterThan(0.9);
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('modal-open'))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/active/);
    await expect.poll(async () => page.evaluate(() => document.body.classList.contains('modal-open'))).toBe(false);
  });

  test('opens and visibly renders the income modal without inline handlers', async ({ page }) => {
    const trigger = page.locator('#openIncomeModalBtn');
    const modal = page.locator('#incomeModal');
    const dialog = modal.locator(':scope > .modal');

    await expect(trigger).not.toHaveAttribute('onclick');
    await page.locator('#openIncomeModalBtn').click();
    await expect(modal).toHaveClass(/active/);
    await expect.poll(async () => dialog.evaluate(element => Number.parseFloat(getComputedStyle(element).opacity))).toBeGreaterThan(0.9);

    await page.keyboard.press('Escape');
    await expect(modal).not.toHaveClass(/active/);
  });

  test('keeps subscription tabs the same size while switching state', async ({ page }) => {
    const expenses = page.locator('#subsTabExpensesBtn');
    const incomes = page.locator('#subsTabIncomesBtn');
    // Layout size rather than getBoundingClientRect: the modal is still scaling in when it first appears.
    const layoutSize = (element: Element) => ({
      width: (element as HTMLElement).offsetWidth,
      height: (element as HTMLElement).offsetHeight,
    });

    await page.locator('#profileTrigger').click();
    await expect(page.locator('#profileMenu')).toBeVisible();
    await page.locator('#manageSubsBtn').click();
    await expect(expenses).toBeVisible();
    await expect(incomes).toBeVisible();

    const before = await Promise.all([
      expenses.evaluate(layoutSize),
      incomes.evaluate(layoutSize),
    ]);

    await incomes.click();
    await expect(incomes).toHaveClass(/active/);
    const afterIncome = await Promise.all([
      expenses.evaluate(layoutSize),
      incomes.evaluate(layoutSize),
    ]);

    await expenses.click();
    await expect(expenses).toHaveClass(/active/);
    const afterExpense = await expenses.evaluate(layoutSize);

    expect(afterIncome[0]).toEqual(before[0]);
    expect(afterIncome[1]).toEqual(before[1]);
    expect(afterExpense).toEqual(before[0]);
  });

  test('switches theme atomically without animating the populated dashboard', async ({ page }) => {
    await page.locator('#themeToggle').click();

    const duringSwitch = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      const sample = document.querySelector<HTMLElement>('.expense-item, .metric-card, .card');
      return {
        theme: document.documentElement.getAttribute('data-theme'),
        switching: document.documentElement.classList.contains('theme-switching'),
        sampleTransitionDuration: sample ? getComputedStyle(sample).transitionDuration : null,
        rootTransitionDuration: rootStyle.transitionDuration,
      };
    });

    expect(duringSwitch.theme).toBe('light');
    expect(duringSwitch.switching).toBe(true);
    expect(duringSwitch.sampleTransitionDuration).toBe('0s');
    expect(duringSwitch.rootTransitionDuration).toBe('0s');

    await page.waitForTimeout(50);
    await expect.poll(async () => page.evaluate(() => document.documentElement.classList.contains('theme-switching'))).toBe(false);
  });

  test('uses a non-purple subscription metric token in both themes', async ({ page }) => {
    const colors = await page.evaluate(() => {
      const root = document.documentElement;
      const read = () => getComputedStyle(root).getPropertyValue('--metric-subs').trim();
      const dark = read();
      root.setAttribute('data-theme', 'light');
      const light = read();
      root.setAttribute('data-theme', 'dark');
      return { dark, light };
    });

    expect(colors.dark.toUpperCase()).toBe('#C0565E');
    expect(colors.light.toUpperCase()).toBe('#B54858');
    expect(colors.dark).not.toBe('#8B5CF6');
    expect(colors.light).not.toBe('#7C3AED');
  });

  test('default look leaves every colour to the stylesheet, so each theme uses its own tokens', async ({ page }) => {
    const result = await page.evaluate(() => {
      const root = document.documentElement;
      const vars = ['--card-bg', '--bg-dark', '--text-main', '--text-muted', '--primary', '--metric-subs', '--metric-outflow', '--danger', '--success'];
      const snap = () => ({
        inline: vars.filter((v) => root.style.getPropertyValue(v) !== ''),
        card: getComputedStyle(root).getPropertyValue('--card-bg').trim(),
        text: getComputedStyle(root).getPropertyValue('--text-main').trim(),
      });
      const dark = snap();
      root.setAttribute('data-theme', 'light');
      const light = snap();
      root.setAttribute('data-theme', 'dark');
      return { dark, light };
    });

    // Nothing is written inline, so the stylesheet's [data-theme] blocks decide, instantly, in both directions.
    expect(result.dark.inline).toEqual([]);
    expect(result.light.inline).toEqual([]);
    expect(result.light.card).not.toBe(result.dark.card);
    expect(result.light.text).not.toBe(result.dark.text);
  });

  test('a customised palette is recomputed for the active theme and never drifts', async ({ page }) => {
    await page.evaluate(() => {
      localStorage.setItem('app_custom_palette', JSON.stringify({
        primary: '#8B5CF6', primaryGradientEnd: '#7C3AED', accent: '#EC4899', highlight: '#A855F7',
      }));
    });
    await page.reload();
    await page.waitForSelector('.top-bar', { state: 'visible', timeout: 5000 });

    const run = await page.evaluate(async () => {
      const root = document.documentElement;
      const read = () => ({
        card: root.style.getPropertyValue('--card-bg').toLowerCase(),
        text: root.style.getPropertyValue('--text-main').toLowerCase(),
        primary: root.style.getPropertyValue('--primary').toLowerCase(),
      });
      const settle = () => new Promise((resolve) => setTimeout(resolve, 80));
      const dark = read();
      root.setAttribute('data-theme', 'light');
      await settle();
      const light = read();
      root.setAttribute('data-theme', 'dark');
      await settle();
      const darkAgain = read();
      return { dark, light, darkAgain, stored: localStorage.getItem('app_custom_palette') };
    });

    expect(run.dark.card).not.toBe('');
    // The light theme gets a light surface with dark text, not the dark palette left behind by the toggle.
    expect(run.light.card).toBe('#ffffff');
    expect(run.light.text).toBe('#0f172a');
    // Going back restores exactly what the dark theme had: the chosen colours are not rewritten by the toggle.
    expect(run.darkAgain).toEqual(run.dark);
    expect(JSON.parse(run.stored as string).primary).toBe('#8B5CF6');
  });

  test('calculator, charts and category colours follow a customised palette', async ({ page }) => {
    // On the light theme a very dark primary stays dark, so its readable label is white and a hard-coded dark
    // label would fail. (On the dark theme the studio lightens such a primary, so the label correctly stays dark.)
    await page.evaluate(() => {
      localStorage.setItem('app_custom_palette', JSON.stringify({
        primary: '#1E1B4B', primaryGradientEnd: '#312E81', accent: '#BE185D', highlight: '#0F766E',
      }));
    });
    await page.reload();
    await page.waitForSelector('.top-bar', { state: 'visible', timeout: 5000 });

    const result = await page.evaluate(async () => {
      const root = document.documentElement;
      root.setAttribute('data-theme', 'light');
      await new Promise((done) => setTimeout(done, 120));
      const resolve = (property: string, value: string) => {
        const el = document.createElement('i');
        document.body.appendChild(el);
        (el.style as any)[property] = value;
        const out = getComputedStyle(el)[property as any];
        el.remove();
        return out;
      };
      const probe = (cls: string) => {
        const el = document.createElement('button');
        el.className = cls;
        document.body.appendChild(el);
        const cs = getComputedStyle(el);
        const out = { color: cs.color, background: cs.backgroundColor };
        el.remove();
        return out;
      };
      const w = window as any;
      return {
        inlinePrimary: root.style.getPropertyValue('--primary').toLowerCase(),
        eqKey: probe('floating-calc-key is-eq'),
        useBtn: probe('floating-calc-use-btn'),
        plainKey: probe('floating-calc-key'),
        onPrimary: resolve('color', 'var(--on-primary)'),
        fillSubtle: resolve('backgroundColor', 'var(--fill-subtle)'),
        categoryFirst: w.DashboardUtils.getCategoryColor('anything', 0).color.toLowerCase(),
        chartPrimary: w.DashboardCharts.chartColors().primary.toLowerCase(),
        chartAccent: w.DashboardCharts.chartColors().accent.toLowerCase(),
        accentVar: root.style.getPropertyValue('--accent').toLowerCase(),
      };
    });

    expect(result.inlinePrimary).not.toBe('');
    // The calculator labels use the readable on-primary colour, not a fixed dark one.
    expect(result.eqKey.color).toBe(result.onPrimary);
    expect(result.useBtn.color).toBe(result.onPrimary);
    expect(result.onPrimary).not.toBe('rgb(16, 18, 14)');
    expect(result.eqKey.color).not.toBe('rgb(16, 18, 14)');
    // Neutral keys use the palette-derived fill instead of a fixed white overlay.
    expect(result.plainKey.background).toBe(result.fillSubtle);
    // Category and chart colours come from the live theme, never from the wallpaper.
    expect(result.categoryFirst).toBe(result.inlinePrimary);
    expect(result.chartPrimary).toBe(result.inlinePrimary);
    expect(result.chartAccent).toBe(result.accentVar);
  });

  test('syncs custom wallpaper and palette bidirectionally with the appearance API', async ({ page }) => {
    const samplePngDataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    let savedPayload: Record<string, unknown> | null = null;

    await page.route('**/api/users/1/appearance', async (route) => {
      const request = route.request();
      const method = request.method();
      const origin = request.headers()['origin'] || 'http://localhost:5500';
      const corsHeaders = {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': origin,
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization, X-Browser-Session, X-XSRF-TOKEN',
        'vary': 'Origin',
      };

      if (method === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }

      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          headers: corsHeaders,
          body: JSON.stringify({
            fontChoice: 'fraunces',
            presetId: 'custom',
            primaryColor: '#2563EB',
            primaryGradientEnd: '#1D4ED8',
            accentColor: '#DB2777',
            highlightColor: '#0D9488',
            cardSurface: '#171A14',
            surface: '#10120E',
            borderAccent: 'rgba(37, 99, 235, 0.35)',
            wallpaperType: 'custom',
            wallpaperUri: samplePngDataUri,
            overlayOpacity: 0.4,
            blurIntensity: 6,
          }),
        });
        return;
      }

      if (method === 'PUT') {
        savedPayload = request.postDataJSON();
        await route.fulfill({
          status: 200,
          headers: corsHeaders,
          body: JSON.stringify(savedPayload),
        });
        return;
      }

      await route.continue();
    });

    await page.reload();
    await page.waitForSelector('.top-bar', { state: 'visible', timeout: 5000 });

    await expect.poll(async () => page.evaluate(() => ({
      hasWallpaperClass: document.body.classList.contains('has-custom-wallpaper'),
      wallpaperBgVar: document.documentElement.style.getPropertyValue('--custom-wallpaper-bg'),
      primary: document.documentElement.style.getPropertyValue('--primary').toLowerCase(),
      bgAssetRaw: localStorage.getItem('app_bg_asset') || '',
    }))).toMatchObject({
      hasWallpaperClass: true,
    });

    const syncedState = await page.evaluate(() => ({
      wallpaperBgVar: document.documentElement.style.getPropertyValue('--custom-wallpaper-bg'),
      primary: document.documentElement.style.getPropertyValue('--primary').toLowerCase(),
      bgAsset: JSON.parse(localStorage.getItem('app_bg_asset') || '{}'),
    }));

    expect(syncedState.wallpaperBgVar).toContain(samplePngDataUri);
    expect(syncedState.primary).not.toBe('');
    expect(syncedState.bgAsset.type).toBe('custom');
    expect(syncedState.bgAsset.uri).toBe(samplePngDataUri);

    // Push a studio change back to cloud via Apply & Sync
    await page.evaluate(() => {
      (window as any).WebStudio.applyCustomTheme();
    });

    await expect.poll(() => savedPayload).not.toBeNull();
    expect(savedPayload).toMatchObject({
      fontChoice: 'fraunces',
      wallpaperType: 'custom',
      wallpaperUri: samplePngDataUri,
    });
  });

  test('aligns password visibility eye icon cleanly inside the password input across auth pages', async ({ page }) => {
    const pagesToCheck = [
      { path: '/index.html', fields: ['#password'], revealSelector: null },
      { path: '/register.html', fields: ['#reg-password', '#reg-security-pin'], revealSelector: null },
      { path: '/forgot-password.html', fields: ['#passkeyNewPassword', '#newPassword'], revealSelector: '#passkeyResetForm, #resetForm' },
    ];

    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const spec of pagesToCheck) {
        await page.goto(spec.path);
        if (spec.revealSelector) {
          await page.evaluate((sel) => {
            document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
              el.hidden = false;
              el.classList.remove('auth-form-hidden');
            });
          }, spec.revealSelector);
        }
        for (const selector of spec.fields) {
          const metrics = await page.evaluate((sel) => {
            const input = document.querySelector<HTMLElement>(sel)!;
            const group = input.closest('.input-wrapper')!;
            const eye = group.querySelector<HTMLElement>('.input-eye')!;
            const ir = input.getBoundingClientRect();
            const er = eye.getBoundingClientRect();
            const inputCenterY = ir.top + ir.height / 2;
            const eyeCenterY = er.top + er.height / 2;
            return {
              verticalOffset: Math.abs(inputCenterY - eyeCenterY),
              rightGap: ir.right - er.right,
              insideLeft: er.left > ir.left,
              eyeHeight: er.height,
            };
          }, selector);

          expect(metrics.eyeHeight).toBeGreaterThan(20);
          expect(metrics.insideLeft).toBe(true);
          expect(metrics.rightGap).toBeGreaterThanOrEqual(4);
          expect(metrics.rightGap).toBeLessThanOrEqual(24);
          expect(metrics.verticalOffset).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  test('does not float or bounce the Add Adjustment plus icon at rest or on hover', async ({ page }) => {
    const btn = page.locator('#addLoanBtn');
    await btn.scrollIntoViewIfNeeded();
    await expect(btn).toBeVisible();

    const idleAnim = await btn.evaluate((el) => {
      const svg = el.querySelector('svg');
      return {
        btnAnim: getComputedStyle(el).animationName,
        svgAnim: svg ? getComputedStyle(svg).animationName : null,
      };
    });
    expect(idleAnim.btnAnim).toBe('none');
    expect(idleAnim.svgAnim).toBe('none');

    await btn.hover();
    const hoverAnim = await btn.evaluate((el) => {
      const svg = el.querySelector('svg');
      return {
        svgAnim: svg ? getComputedStyle(svg).animationName : null,
        svgTransform: svg ? getComputedStyle(svg).transform : null,
      };
    });
    expect(hoverAnim.svgAnim).toBe('none');
  });

  test('preserves custom theme and wallpaper across light/dark toggles and reloads', async ({ page }) => {
    const samplePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    await page.evaluate((img) => {
      localStorage.setItem('app_custom_applied', 'true');
      localStorage.setItem('app_custom_palette', JSON.stringify({
        primary: '#2563EB', primaryGradientEnd: '#1D4ED8', accent: '#DB2777', highlight: '#0D9488',
      }));
      localStorage.setItem('app_bg_asset', JSON.stringify({
        type: 'custom', presetId: 'custom', uri: img, overlayOpacity: 0.4, blurIntensity: 0,
      }));
    }, samplePng);

    await page.reload();
    await page.waitForSelector('.top-bar', { state: 'visible', timeout: 5000 });

    await page.locator('#themeToggle').click();
    await expect.poll(async () => page.evaluate(() => document.documentElement.getAttribute('data-theme'))).toBe('light');

    const afterToggle = await page.evaluate(() => ({
      customApplied: localStorage.getItem('app_custom_applied'),
      hasClass: document.documentElement.classList.contains('has-custom-wallpaper') && document.body.classList.contains('has-custom-wallpaper'),
      wallpaperBg: document.documentElement.style.getPropertyValue('--custom-wallpaper-bg'),
      card: document.documentElement.style.getPropertyValue('--card-bg'),
    }));
    expect(afterToggle.customApplied).toBe('true');
    expect(afterToggle.hasClass).toBe(true);
    expect(afterToggle.wallpaperBg).toContain(samplePng);
    expect(afterToggle.card).not.toBe('');

    await page.reload();
    await page.waitForSelector('.top-bar', { state: 'visible', timeout: 5000 });

    const afterReload = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      customApplied: localStorage.getItem('app_custom_applied'),
      hasClass: document.documentElement.classList.contains('has-custom-wallpaper') && document.body.classList.contains('has-custom-wallpaper'),
      wallpaperBg: document.documentElement.style.getPropertyValue('--custom-wallpaper-bg'),
    }));
    expect(afterReload.theme).toBe('light');
    expect(afterReload.customApplied).toBe('true');
    expect(afterReload.hasClass).toBe(true);
    expect(afterReload.wallpaperBg).toContain(samplePng);
  });

  test('logs out and redirects to index.html when backend returns 401 for an expired JWT', async ({ page }) => {
    await page.route('**/api/auth/session', async (route) => {
      const origin = route.request().headers()['origin'] || 'http://localhost:5500';
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': origin,
          'access-control-allow-credentials': 'true',
          'vary': 'Origin',
        },
        body: JSON.stringify({ message: 'JWT expired' }),
      });
    });

    await page.evaluate(async () => {
      await (window as any).apiRequest('/auth/session', { method: 'GET', skipCache: true }).catch(() => {});
    });

    await page.waitForURL('**/index.html', { timeout: 5000 });
    const clearedToken = await page.evaluate(() => localStorage.getItem('token'));
    expect(clearedToken).toBeNull();
  });

  test('displays backend exception errors above an open modal without clearing form inputs', async ({ page }) => {
    await page.route('**/api/expenses/user/1', async (route) => {
      const origin = route.request().headers()['origin'] || 'http://localhost:5500';
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-credentials': 'true',
            'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
            'access-control-allow-headers': 'Content-Type, Authorization, X-Browser-Session, X-XSRF-TOKEN',
            'vary': 'Origin',
          },
        });
        return;
      }
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 400,
          contentType: 'application/problem+json',
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-credentials': 'true',
            'vary': 'Origin',
          },
          body: JSON.stringify({
            title: 'Bad Request',
            detail: 'Category does not belong to user',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.locator('#openModalBtn').click();
    await expect(page.locator('#expenseModal')).toHaveClass(/active/);

    await page.fill('#desc', 'Test Lunch');
    await page.fill('#amount', '450');
    await page.evaluate(() => {
      const select = document.querySelector<HTMLSelectElement>('#categorySelect')!;
      let opt = Array.from(select.options).find((o) => o.value === '1');
      if (!opt) {
        opt = document.createElement('option');
        opt.value = '1';
        opt.textContent = 'Food';
        select.appendChild(opt);
      }
      opt.disabled = false;
      select.value = '1';
      (window as any).syncCustomSelect?.(select);
      const dateInput = document.querySelector<HTMLInputElement>('#date');
      if (dateInput && !dateInput.value) dateInput.value = '2026-12-03';
    });

    await page.locator('#addExpenseForm button[type="submit"]').click();

    const toast = page.locator('.toast.toast-error').last();
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('Category does not belong to user');
    await expect(page.locator('#expenseModal')).toHaveClass(/active/);
    await expect(page.locator('#desc')).toHaveValue('Test Lunch');
    await expect(page.locator('#amount')).toHaveValue('450');

    const zIndices = await page.evaluate(() => ({
      toastRegion: Number(getComputedStyle(document.querySelector('.toast-region')!).zIndex),
      modalOverlay: Number(getComputedStyle(document.querySelector('#expenseModal')!).zIndex),
    }));
    expect(zIndices.toastRegion).toBeGreaterThan(zIndices.modalOverlay);
  });

  test('keeps KPI metric values visible (opacity 1) across theme switches even after scrolling offscreen', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(400);

    // Scroll down so KPI cards enter .perf-offscreen, switch to light theme, wait past 250ms switch window, scroll back up
    await page.evaluate(() => window.scrollTo(0, Math.round(document.body.scrollHeight * 0.8)));
    await page.waitForTimeout(200);
    await page.locator('#themeToggle').click();
    await page.waitForTimeout(450);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);

    const metrics = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('.metric-value')).map((el) => {
        const cs = getComputedStyle(el);
        return {
          id: el.id,
          opacity: Number(cs.opacity),
          color: cs.color,
          fill: cs.webkitTextFillColor,
          anim: cs.animationName,
        };
      }),
    );

    expect(metrics.length).toBe(5);
    for (const m of metrics) {
      expect(m.opacity).toBeGreaterThanOrEqual(0.99);
      expect(m.anim).toBe('none');
      expect(m.fill).not.toBe('rgba(0, 0, 0, 0)');
    }
  });
});

