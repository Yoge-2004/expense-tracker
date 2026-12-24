import { test, expect } from '@playwright/test';
import { mockDashboardApi, openExpenseModal, openIncomeModal, seedSession } from './support/dashboard';

test.describe('Critical UI regressions', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApi(page);
    await page.goto('/index.html');
    await seedSession(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('.topbar')).toBeVisible();
  });

  test('applies computed typography and design tokens cleanly in dark and light themes', async ({ page }) => {
    const snap = await page.evaluate(() => {
      const root = document.documentElement;
      const read = () => {
        const s = getComputedStyle(root);
        return { bg: s.getPropertyValue('--bg').trim(), ink: s.getPropertyValue('--ink').trim(), c1: s.getPropertyValue('--c1').trim() };
      };
      const dark = read();
      root.setAttribute('data-theme', 'light');
      const light = read();
      root.setAttribute('data-theme', 'dark');
      return { dark, light, bodyFont: getComputedStyle(document.body).fontFamily };
    });

    expect(snap.bodyFont).toBeTruthy();
    expect(snap.dark.bg).not.toBe(snap.light.bg);
    expect(snap.dark.ink).not.toBe(snap.light.ink);
    expect(snap.dark.c1).not.toBe('');
  });

  test('opens and closes expense and income modals via Escape key without inline handlers', async ({ page }) => {
    const expBtn = page.locator('.topbar [data-new-expense]');
    const incBtn = page.locator('.mobile-income-btn');
    await expect(expBtn).not.toHaveAttribute('onclick');
    await expect(incBtn).not.toHaveAttribute('onclick');

    await openExpenseModal(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#expenseModal')).not.toHaveClass(/open/);

    await openIncomeModal(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#incomeModal')).not.toHaveClass(/open/);
  });

  test('switches palette dynamically and keeps custom theme persisted across reload', async ({ page }) => {
    await page.locator('#quickPaletteSelect').selectOption('nordic');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'nordic');

    await page.locator('.topbar [data-toggle-theme]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'nordic');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('aligns password eye toggle cleanly inside auth password input fields', async ({ page }) => {
    await page.route('**/api/**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ emailVerificationEnabled: false, emailVerificationRequired: false }),
    }));

    for (const authPage of ['/index.html', '/register.html', '/forgot-password.html']) {
      await page.goto(authPage);
      const pw = page.locator('input[type="password"]').first();
      const eye = page.locator('.pw-eye-btn').first();
      await expect(pw).toBeVisible();
      await expect(eye).toBeVisible();

      const [pwBox, eyeBox] = await Promise.all([pw.boundingBox(), eye.boundingBox()]);
      expect(pwBox).not.toBeNull();
      expect(eyeBox).not.toBeNull();
      expect(eyeBox!.x + eyeBox!.width).toBeLessThanOrEqual(pwBox!.x + pwBox!.width + 4);
      expect(eyeBox!.y).toBeGreaterThanOrEqual(pwBox!.y - 2);
    }
  });

  test('preserves unified KPI plinth visibility and clean surface tokens across theme switches', async ({ page }) => {
    await expect(page.locator('.kpi-4')).toHaveClass(/card/);
    await expect(page.locator('.kpi-4 > .kpi-tile')).toHaveCount(4);

    for (const id of ['#totalInflowVal', '#totalOutflowVal', '#savingsRateVal', '#mfQuickNet']) {
      await expect(page.locator(id)).toBeVisible();
      const op = await page.locator(id).evaluate(el => Number.parseFloat(getComputedStyle(el).opacity));
      expect(op).toBeGreaterThan(0.95);
    }

    await page.locator('.topbar [data-toggle-theme]').click();
    for (const id of ['#totalInflowVal', '#totalOutflowVal', '#savingsRateVal', '#mfQuickNet']) {
      const op = await page.locator(id).evaluate(el => Number.parseFloat(getComputedStyle(el).opacity));
      expect(op).toBeGreaterThan(0.95);
    }
  });

  test('redirects to index.html on 401 session expiration and preserves form inputs on 400 validation failure', async ({ page }) => {
    await page.route('**/api/expenses/user/*', async route => {
      if (route.request().method() === 'GET') {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Token expired' }) });
      }
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Invalid amount' }) });
    });

    await page.reload();
    await expect(page).toHaveURL(/index\.html/);

    await page.unrouteAll();
    await seedSession(page);
    await mockDashboardApi(page);
    await page.route('**/api/expenses**', async route => {
      if (route.request().method() === 'POST') {
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'Amount must be positive' }) });
      }
      return route.fallback();
    });

    await page.goto('/dashboard.html');
    await openExpenseModal(page);
    await page.locator('#expDesc').fill('Draft Espresso');
    await page.locator('#expAmount').fill('250');
    await page.locator('#expenseForm button[type="submit"]').click();
    await page.waitForTimeout(250);

    await expect(page.locator('#expenseModal')).toHaveClass(/open/);
    await expect(page.locator('#expDesc')).toHaveValue('Draft Espresso');
    await expect(page.locator('#expAmount')).toHaveValue('250');
  });

  test('styles Smart Pulse quick-add textbox with standard .input token styling', async ({ page }) => {
    await seedSession(page);
    await mockDashboardApi(page);
    await page.goto('/dashboard.html');
    const quickInput = page.locator('#spNlInput');
    await expect(quickInput).toBeVisible();
    await expect(quickInput).toHaveClass(/\binput\b/);
    const borderRadius = await quickInput.evaluate(el => parseFloat(getComputedStyle(el).borderRadius));
    expect(borderRadius).toBeGreaterThanOrEqual(8);
  });

  test('renders 12-Week Activity Mosaic with square cells and footer inside its split-pane on large displays', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSession(page);
    await mockDashboardApi(page);
    await page.goto('/dashboard.html');

    const bento = page.locator('.mosaic-insights-bento');
    await expect(bento).toBeVisible();
    await expect(bento.locator(':scope > .split-pane')).toHaveCount(2);
    await expect(bento.locator(':scope > #heatmapFootStats')).toHaveCount(0);
    await expect(bento.locator(':scope > .split-pane').first().locator('#heatmapFootStats')).toBeVisible();
    await expect(bento.locator(':scope > .split-pane').first().locator('#heatmapLegend')).toBeVisible();

    const firstCellRect = await page.locator('#spendHeatmapGrid .hm-cell').first().boundingBox();
    expect(firstCellRect).not.toBeNull();
    expect(Math.abs((firstCellRect?.width || 0) - (firstCellRect?.height || 0))).toBeLessThanOrEqual(1.5);
    expect(firstCellRect?.width || 0).toBeGreaterThanOrEqual(16);

    const cardBox = await bento.boundingBox();
    const footBox = await page.locator('#heatmapFootStats').boundingBox();
    expect(cardBox).not.toBeNull();
    expect(footBox).not.toBeNull();
    if (cardBox && footBox) {
      expect(footBox.x - cardBox.x).toBeGreaterThanOrEqual(18);
      expect((cardBox.y + cardBox.height) - (footBox.y + footBox.height)).toBeGreaterThanOrEqual(16);
    }
  });

  test('renders Cash Runway buffer/burn details and accurate Weekend Spend Rhythm copy', async ({ page }) => {
    await seedSession(page);
    await mockDashboardApi(page);
    await page.goto('/dashboard.html');

    const strip = page.locator('#insightsStrip');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('Cash Runway ·');
    await expect(strip).toContainText('Buffer of');
    await expect(strip).toContainText('/day burn');
    await expect(strip).toContainText('Weekend Spend Rhythm');
    await expect(strip).toContainText('Mon–Fri');
    await expect(strip).not.toContainText('Exceeded cap by ₹0.00');
  });

  test('renders multi-sheet .xlsx workbooks via workbook.xml.rels without mixing Expenses into Income Ledger', async ({ page }) => {
    const zlib = await import('node:zlib');
    const makeZip = (entries: Array<{ name: string; data: string }>) => {
      const localParts: Buffer[] = [];
      const cdParts: Buffer[] = [];
      let offset = 0;
      const crcTable = new Uint32Array(256).map((_, n) => {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        return c >>> 0;
      });
      const crc32 = (buf: Buffer) => {
        let c = 0xffffffff;
        for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
      };
      for (const e of entries) {
        const nameBuf = Buffer.from(e.name, 'utf8');
        const raw = Buffer.from(e.data, 'utf8');
        const comp = zlib.deflateRawSync(raw);
        const crc = crc32(raw);

        const lh = Buffer.alloc(30 + nameBuf.length);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(8, 8);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(comp.length, 18);
        lh.writeUInt32LE(raw.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        nameBuf.copy(lh, 30);

        const cd = Buffer.alloc(46 + nameBuf.length);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(8, 10);
        cd.writeUInt32LE(crc, 16);
        cd.writeUInt32LE(comp.length, 20);
        cd.writeUInt32LE(raw.length, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt32LE(offset, 42);
        nameBuf.copy(cd, 46);

        localParts.push(lh, comp);
        cdParts.push(cd);
        offset += lh.length + comp.length;
      }
      const cdBuf = Buffer.concat(cdParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(entries.length, 8);
      eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...localParts, cdBuf, eocd]);
    };

    const xlsxBytes = makeZip([
      {
        name: 'xl/workbook.xml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
            <sheets>
              <sheet name="Executive Dashboard" sheetId="1" r:id="rId1"/>
              <sheet name="Advanced Analysis" sheetId="11" r:id="rId11"/>
              <sheet name="Income Ledger" sheetId="2" r:id="rId2"/>
              <sheet name="Expense Ledger" sheetId="3" r:id="rId3"/>
            </sheets>
          </workbook>`,
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet1.xml"/>
            <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/>
            <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet3.xml"/>
            <Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet11.xml"/>
          </Relationships>`,
      },
      {
        name: 'xl/styles.xml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <numFmts count="2">
              <numFmt numFmtId="164" formatCode="&quot;Rs. &quot;#,##0.00"/>
              <numFmt numFmtId="10" formatCode="0.0%"/>
            </numFmts>
            <fonts count="2">
              <font><sz val="10"/><color rgb="FF0F172A"/></font>
              <font><b/><sz val="12"/><color rgb="FFFFFFFF"/></font>
            </fonts>
            <fills count="2">
              <fill><patternFill patternType="none"/></fill>
              <fill><patternFill patternType="solid"><fgColor rgb="FF0F1E36"/></patternFill></fill>
            </fills>
            <borders count="1"><border/></borders>
            <cellXfs count="3">
              <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
              <xf numFmtId="0" fontId="1" fillId="1" borderId="0"/>
              <xf numFmtId="164" fontId="0" fillId="0" borderId="0"/>
            </cellXfs>
          </styleSheet>`,
      },
      {
        name: 'xl/worksheets/sheet1.xml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <sheetData>
              <row r="1"><c r="A1" t="inlineStr" s="1"><is><t>EXECUTIVE DASHBOARD</t></is></c></row>
            </sheetData>
            <mergeCells count="1"><mergeCell ref="A1:D1"/></mergeCells>
          </worksheet>`,
      },
      {
        name: 'xl/worksheets/sheet11.xml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>DIAGNOSTIC RATIO</t></is></c></row></sheetData>
          </worksheet>`,
      },
      {
        name: 'xl/worksheets/sheet2.xml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <sheetData>
              <row r="1"><c r="A1" t="inlineStr"><is><t>Source</t></is></c><c r="B1" t="inlineStr"><is><t>Amount</t></is></c></row>
              <row r="2"><c r="A2" t="inlineStr"><is><t>Salary Payroll</t></is></c><c r="B2" s="2"><v>60000</v></c></row>
            </sheetData>
          </worksheet>`,
      },
      {
        name: 'xl/worksheets/sheet3.xml',
        data: `<?xml version="1.0" encoding="UTF-8"?>
          <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
            <sheetData>
              <row r="1"><c r="A1" t="inlineStr"><is><t>Category</t></is></c><c r="B1" t="inlineStr"><is><t>Description</t></is></c></row>
              <row r="2"><c r="A2" t="inlineStr"><is><t>Food</t></is></c><c r="B2" t="inlineStr"><is><t>Filter Coffee Expense</t></is></c></row>
            </sheetData>
          </worksheet>`,
      },
    ]);

    await seedSession(page);
    await mockDashboardApi(page);
    await page.route('**/api/reports/user/*/export/range/excel*', route => route.fulfill({
      status: 200,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: xlsxBytes,
    }));

    await page.goto('/dashboard.html');
    await page.locator('[data-toggle-menu="exportMenu"]').click();
    await page.locator('#exportMenu [data-export="report:excel"]').click();

    await expect(page.locator('#reportPreviewOverlay')).toHaveClass(/open/);
    await expect(page.locator('#rpvXlsxScroll td[colspan="4"]')).toContainText('EXECUTIVE DASHBOARD');

    await page.locator('#rpvXlsxTabs button', { hasText: 'Income Ledger' }).click();
    await expect(page.locator('#rpvXlsxScroll')).toContainText('Salary Payroll');
    await expect(page.locator('#rpvXlsxScroll')).toContainText('Rs. 60,000.00');
    await expect(page.locator('#rpvXlsxScroll')).not.toContainText('Filter Coffee Expense');

    await page.locator('#rpvXlsxTabs button', { hasText: 'Expense Ledger' }).click();
    await expect(page.locator('#rpvXlsxScroll')).toContainText('Filter Coffee Expense');
  });
});
