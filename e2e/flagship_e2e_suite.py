#!/usr/bin/env python3
"""
ExpenseTracker PRO — Automated Playwright E2E Test Suite (v103)
Actually clicks, fills, submits, and asserts every major user flow, modal,
button, filter, export preview, admin control, auth flow, and viewport.
Run: python3 e2e/flagship_e2e_suite.py
"""
import io
import json
import socketserver
import http.server
import sys
import threading
import time
from pathlib import Path
import zipfile
from playwright.sync_api import sync_playwright

FRONTEND_DIR = str(Path(__file__).resolve().parent.parent / "frontend")

# Pure Python stdlib (zero external deps) valid 2-sheet .xlsx builder for Excel Preview tests
def make_sample_xlsx() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", '''<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>''')
        zf.writestr("_rels/.rels", '''<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>''')
        zf.writestr("xl/workbook.xml", '''<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Executive Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Expenses" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>''')
        zf.writestr("xl/_rels/workbook.xml.rels", '''<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>''')
        zf.writestr("xl/worksheets/sheet1.xml", '''<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
  <row r="1"><c r="A1" t="inlineStr"><is><t>Metric</t></is></c><c r="B1" t="inlineStr"><is><t>Value</t></is></c></row>
  <row r="2"><c r="A2" t="inlineStr"><is><t>Total Outflow</t></is></c><c r="B2"><v>26140</v></c></row>
</sheetData></worksheet>''')
        zf.writestr("xl/worksheets/sheet2.xml", '''<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
  <row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="inlineStr"><is><t>Category</t></is></c><c r="C1" t="inlineStr"><is><t>Amount</t></is></c><c r="D1" t="inlineStr"><is><t>Description</t></is></c></row>
  <row r="2"><c r="A2" t="inlineStr"><is><t>2026-12-06</t></is></c><c r="B2" t="inlineStr"><is><t>FOOD</t></is></c><c r="C2"><v>640</v></c><c r="D2" t="inlineStr"><is><t>Swiggy Dinner</t></is></c></row>
</sheetData></worksheet>''')
    return buf.getvalue()

SAMPLE_XLSX = make_sample_xlsx()

SAMPLE_EXPS = [
    {"id": 1, "description": "Swiggy Dinner", "amount": 640, "category": "FOOD", "date": "2026-12-06", "paymentMethod": "UPI", "recurring": False},
    {"id": 2, "description": "House Rent", "amount": 18000, "category": "HOUSING", "date": "2026-12-01", "paymentMethod": "BANK_TRANSFER", "recurring": True},
    {"id": 3, "description": "IndiGo Flight", "amount": 7500, "category": "TRAVEL", "date": "2026-12-05", "paymentMethod": "CARD", "recurring": False},
]
SAMPLE_INCS = [
    {"id": 1, "source": "Salary", "amount": 95000, "category": "SALARY", "date": "2026-12-01", "recurring": True}
]
SAMPLE_CATS = [
    {"id": 1, "name": "FOOD"}, {"id": 2, "name": "TRANSPORT"}, {"id": 3, "name": "HOUSING"}, {"id": 4, "name": "TRAVEL"}
]
SAMPLE_NOTIFS = [
    {"id": 101, "title": "Budget Watch", "message": "Food at 80%", "read": False},
    {"id": 102, "title": "System Alert", "message": "Backup complete", "read": False},
]
SAMPLE_USERS = [
    {"id": 1, "name": "Yogeshwaran M", "email": "yogesh@example.com", "role": "SUPER_ADMIN", "enabled": True},
    {"id": 2, "name": "Priya Nair", "email": "priya@example.com", "role": "USER", "enabled": True},
]

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=FRONTEND_DIR, **kwargs)
    def log_message(self, fmt, *args):
        pass

def run_suite():
    httpd = socketserver.TCPServer(("127.0.0.1", 0), QuietHandler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"

    passed, failed = [], []
    def test(name, fn):
        t0 = time.perf_counter()
        try:
            fn()
            ms = (time.perf_counter() - t0) * 1000
            passed.append((name, ms))
            print(f"  PASS  {name} ({ms:.0f}ms)")
        except Exception as exc:
            failed.append((name, str(exc)))
            print(f"  FAIL  {name}: {exc}")

    calls = []
    def mock_api(route):
        req = route.request
        u = req.url
        m = req.method
        calls.append((m, u, req.post_data))

        if "/api/auth/config" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"emailVerificationEnabled": False, "googleClientId": "test-client.apps.googleusercontent.com"}))
        if "/api/auth/login" in u or "/api/auth/oauth/google" in u or "/api/webauthn/login/finish" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"token": "eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjQ5OTk5OTk5OTl9.sig", "userId": 1, "name": "Yogesh", "email": "yogesh@example.com", "role": "SUPER_ADMIN", "currency": "INR"}))
        if "/api/webauthn/login/options" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"transactionId": "tx_99", "optionsJson": json.dumps({"challenge": "dGVzdC1jaGFsbGVuZ2U", "allowCredentials": [{"id": "Y3JlZC0x", "type": "public-key"}]})}))
        if "/export/excel" in u or "/range/excel" in u:
            return route.fulfill(status=200, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", body=SAMPLE_XLSX)
        if "/export/pdf" in u or "/range/pdf" in u:
            return route.fulfill(status=200, content_type="application/pdf", body=b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")
        if "/export/csv" in u:
            return route.fulfill(status=200, content_type="text/csv", body="Date,Category,Amount,Description\n2026-12-06,FOOD,640,Swiggy Dinner\n")
        if "/export/json" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(SAMPLE_EXPS))
        if "/html" in u:
            return route.fulfill(status=200, content_type="text/html", body="<html><body><h1>Monthly Statement</h1><table><tr><th>Item</th><th>Amt</th></tr><tr><td>Swiggy</td><td>640</td></tr></table></body></html>")
        if m == "DELETE" and "/notifications/" in u:
            return route.fulfill(status=204, body="")
        if m == "POST" and "/api/expenses/user/" in u:
            return route.fulfill(status=201, content_type="application/json", body=json.dumps({"id": 99}))
        if m == "POST" and "/api/incomes/user/" in u:
            return route.fulfill(status=201, content_type="application/json", body=json.dumps({"id": 88}))
        if m == "POST" and "/api/admin/users" in u and "/role" not in u:
            return route.fulfill(status=201, content_type="application/json", body=json.dumps({"id": 9, "name": "Jane Doe"}))
        if "/api/admin/users/" in u and "/details" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"id": 2, "name": "Priya Nair", "email": "priya@example.com", "role": "USER"}))
        if "/api/admin/users" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(SAMPLE_USERS))
        if "/api/admin/metrics/summary" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"totalUsers": 2, "activeUsers": 2, "totalExpenses": 3}))
        if "/api/expenses/user/" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(SAMPLE_EXPS))
        if "/api/incomes/user/" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(SAMPLE_INCS))
        if "/api/categories" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(SAMPLE_CATS))
        if "/api/notifications/user/" in u:
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(SAMPLE_NOTIFS))
        return route.fulfill(status=200, content_type="application/json", body="[]")

    with sync_playwright() as p:
        browser = p.chromium.launch()

        # --- GROUP 1: AUTH, PASSKEY, GOOGLE OAUTH, REGISTER, RESET ---
        def test_auth_login_and_validation():
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.route("**/api/**", mock_api)
            page.goto(f"{base}/index.html", wait_until="networkidle")
            assert not page.locator('#loginForm button[type="submit"]').is_disabled()
            page.fill("#loginEmail", "yogesh@example.com")
            page.fill("#loginPassword", "1234567")
            page.click('#loginForm button[type="submit"]')
            page.wait_for_timeout(120)
            hints = page.evaluate('() => Array.from(document.querySelectorAll(".auth-hint")).map(x => x.textContent).filter(Boolean)')
            assert any("8 characters" in h for h in hints), f"Expected 8-char hint, got {hints}"
            # Theme toggle Sun -> Moon
            assert page.evaluate('() => !!document.querySelector("[data-toggle-theme].btn-icon circle")')
            page.click("[data-toggle-theme].btn-icon")
            page.wait_for_timeout(100)
            assert page.evaluate('() => document.querySelector("[data-toggle-theme].btn-icon").innerHTML.includes("12.79")')
            page.close()

        def test_passkey_login_webauthn():
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.add_init_script("""(() => {
                window.PublicKeyCredential = function(){};
                Object.defineProperty(navigator, 'credentials', {
                    value: {
                        get: async ({ publicKey }) => {
                            if (!(publicKey.challenge instanceof Uint8Array)) throw new Error('challenge not Uint8Array');
                            if (!(publicKey.allowCredentials[0].id instanceof Uint8Array)) throw new Error('cred id not Uint8Array');
                            return {
                                id: 'cred-1', rawId: new Uint8Array([1,2,3]).buffer, type: 'public-key',
                                response: {
                                    clientDataJSON: new Uint8Array([4,5]).buffer,
                                    authenticatorData: new Uint8Array([6,7]).buffer,
                                    signature: new Uint8Array([8,9]).buffer,
                                    userHandle: null
                                }
                            };
                        }
                    }
                });
            })();""")
            page.route("**/api/**", mock_api)
            page.goto(f"{base}/index.html", wait_until="networkidle")
            calls.clear()
            page.fill("#loginEmail", "yogesh@example.com")
            page.click("#passkeyLoginBtn")
            page.wait_for_timeout(350)
            fin = [c for c in calls if "/api/webauthn/login/finish" in c[1]]
            assert len(fin) == 1, f"Passkey finish not called: {calls}"
            body = json.loads(fin[0][2])
            assert body["transactionId"] == "tx_99" and "clientDataJSON" in body["credential"]
            page.close()

        def test_google_oauth_gsi():
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.add_init_script("""(() => {
                window.google = { accounts: { id: {
                    initialize: (cfg) => { window.__gsiCb = cfg.callback; },
                    prompt: () => { setTimeout(() => window.__gsiCb({ credential: 'fake-google-id-token' }), 30); }
                } } };
            })();""")
            page.route("**/api/**", mock_api)
            page.goto(f"{base}/index.html", wait_until="networkidle")
            calls.clear()
            page.click("#googleLoginBtn")
            page.wait_for_timeout(350)
            oauth = [c for c in calls if "/api/auth/oauth/google" in c[1]]
            assert len(oauth) == 1 and "fake-google-id-token" in (oauth[0][2] or "")
            page.close()

        def test_register_and_forgot_password():
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.route("**/api/**", mock_api)
            page.goto(f"{base}/register.html", wait_until="networkidle")
            page.fill("#regName", "Yogesh"); page.fill("#regUsername", "yogesh_26"); page.fill("#regEmail", "y@example.com"); page.fill("#regPassword", "123456")
            page.click('#registerForm button[type="submit"]')
            page.wait_for_timeout(120)
            assert any("8 characters" in h for h in page.evaluate('() => Array.from(document.querySelectorAll(".auth-hint")).map(x => x.textContent)'))

            page.goto(f"{base}/forgot-password.html", wait_until="networkidle")
            assert page.locator("[data-toggle-theme].btn-icon").count() == 1
            assert page.locator("#passkeyRecoverBtn").count() == 1
            page.fill("#forgotEmail", "y@example.com"); page.fill("#resetPin", "123456"); page.fill("#resetNewPassword", "123456")
            page.click('#resetForm button[type="submit"]')
            page.wait_for_timeout(120)
            assert any("8 characters" in h for h in page.evaluate('() => Array.from(document.querySelectorAll(".auth-hint")).map(x => x.textContent)'))
            page.close()

        # --- GROUP 2: DASHBOARD MODALS, AUTO-CAT, FILTERS, 3D, CUSTOMIZER, ALL 5 EXPORT PREVIEWS ---
        def setup_authed_page(vw=1440, vh=900):
            page = browser.new_page(viewport={"width": vw, "height": vh})
            page.add_init_script('Object.defineProperty(Notification, "permission", { get: () => "default" });')
            page.route("**/api/**", mock_api)
            page.goto(f"{base}/index.html", wait_until="domcontentloaded")
            page.evaluate('() => { localStorage.setItem("userId","1"); localStorage.setItem("userName","Yogesh"); localStorage.setItem("userEmail","yogesh@example.com"); localStorage.setItem("userRole","SUPER_ADMIN"); localStorage.setItem("authToken","eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjQ5OTk5OTk5OTl9.sig"); }')
            return page

        def test_dashboard_expense_autocat_and_modals():
            page = setup_authed_page()
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            page.goto(f"{base}/dashboard.html", wait_until="networkidle")
            page.wait_for_timeout(450)

            # Expense modal + instant auto-category + OCR bar + submit
            page.locator('header [data-new-expense]').click()
            page.wait_for_timeout(250)
            assert page.locator("#expOcrBar").count() == 1
            page.fill("#expDesc", "Swiggy lunch")
            page.wait_for_timeout(100)
            assert page.evaluate('() => document.getElementById("expCategory").value') == "1"
            page.fill("#expDesc", "Uber airport")
            page.wait_for_timeout(100)
            assert page.evaluate('() => document.getElementById("expCategory").value') == "2"
            page.fill("#expAmount", "550")
            calls.clear()
            page.click('#expenseForm button[type="submit"]')
            page.wait_for_timeout(250)
            assert any(c[0] == "POST" and "/api/expenses/user/1" in c[1] for c in calls)

            # 3-Tab Profile modal
            page.click('[data-open-modal="profileModal"]')
            page.wait_for_timeout(250)
            page.click('[data-prof-tab="security"]')
            assert page.evaluate('() => !document.querySelector(\'[data-prof-panel="security"]\').hidden')
            page.click('[data-prof-tab="session"]')
            assert page.evaluate('() => !document.querySelector(\'[data-prof-panel="session"]\').hidden')
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)

            # Notifications bell badge + single delete
            assert page.locator("#notifBellBadge").text_content() == "2"
            assert page.locator("#notifPermBar").count() == 1
            page.click("#notifBellBtn")
            page.wait_for_timeout(200)
            calls.clear()
            page.click('[data-del-notif="101"]')
            page.wait_for_timeout(200)
            assert any(c[0] == "DELETE" and c[1].endswith("/api/notifications/user/1/101") for c in calls)
            page.keyboard.press("Escape")

            # Theme Studio Save Custom Theme
            page.locator('header [data-open-modal="studioModal"]').click()
            page.wait_for_timeout(250)
            page.fill("#saveThemeNameInput", "E2E Gold")
            page.click("#saveCurrentThemeBtn")
            page.wait_for_timeout(150)
            assert "E2E Gold" in page.locator("#savedThemesGrid").text_content()
            page.keyboard.press("Escape")

                        # Smart Pulse Natural-Language Quick-Add
            page.fill("#spNlInput", "Zomato 480 yesterday via UPI")
            page.wait_for_timeout(120)
            prev_txt = page.locator("#spNlPreview").text_content()
            assert "FOOD" in prev_txt and "UPI" in prev_txt, f"NL preview mismatch: {prev_txt}"
            calls.clear()
            page.click("#spNlSubmit")
            page.wait_for_timeout(250)
            assert any(c[0] == "POST" and "/api/expenses/user/1" in c[1] and "480" in (c[2] or "") for c in calls)

            assert len(errs) == 0, f"Dashboard runtime errors: {errs}"
            page.close()

        def test_dashboard_filters_3d_and_customizer():
            page = setup_authed_page()
            page.goto(f"{base}/dashboard.html", wait_until="networkidle")
            page.wait_for_timeout(450)
            assert "3 exp" in page.locator("#slicerMatchSummary").text_content()
            page.click('[data-flag="largeOnly"]')
            assert "2 exp" in page.locator("#slicerMatchSummary").text_content()
            page.click('[data-flag="weekendOnly"]')
            assert "1 exp" in page.locator("#slicerMatchSummary").text_content()
            page.click('[data-reset-slicers]')
            assert "3 exp" in page.locator("#slicerMatchSummary").text_content()

            assert page.locator("#ringCanvas").count() == 1 and page.locator("#cashflow3dCanvas").count() == 1
            page.click("#railCustomizeBtn")
            assert page.evaluate('() => document.body.classList.contains("ws-customizing")')
            page.click('[data-ws-dens="compact"]')
            assert page.evaluate('() => document.documentElement.getAttribute("data-density") === "compact"')
            page.click("#wsDoneBtn")
            assert not page.evaluate('() => document.body.classList.contains("ws-customizing")')
            page.close()

        def test_all_5_export_previews_and_progress_bar():
            page = setup_authed_page()
            page.goto(f"{base}/dashboard.html", wait_until="networkidle")
            page.wait_for_timeout(400)
            for sel, expected_badge, expected_txt in [
                ('[data-export="expenses:csv"]', "CSV", "Swiggy Dinner"),
                ('[data-export="expenses:json"]', "JSON", "IndiGo Flight"),
                ('#previewMonthlyHtmlBtn', "HTML", None),
                ('#previewFullPdfBtn', "PDF", None),
                ('#previewFullExcelBtn', "XLSX", "26,140"),
            ]:
                page.evaluate(f'() => document.querySelector({sel!r}).click()')
                page.wait_for_timeout(320)
                st = page.evaluate("""() => ({
                    open: document.getElementById("reportPreviewOverlay")?.classList.contains("open"),
                    badge: document.getElementById("rpvBadge")?.textContent,
                    dl: !!document.getElementById("rpvDownloadBtn"),
                    tp: !!document.getElementById("etTransferProgress"),
                    body: (document.getElementById("rpvXlsxScroll")?.textContent || "") + (document.getElementById("rpvFrame")?.srcdoc || "")
                })""")
                assert st["open"] and st["badge"] == expected_badge and st["dl"], f"Preview failed for {sel}: {st}"
                if expected_txt:
                    assert expected_txt in st["body"], f"Expected {expected_txt} in {sel}"
                page.click("#rpvCloseBtn")
                page.wait_for_timeout(100)
            page.close()

        # --- GROUP 3: ADMIN COMMAND CENTER ---
        def test_admin_console_full_controls():
            page = setup_authed_page()
            errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            page.goto(f"{base}/admin.html", wait_until="networkidle")
            page.wait_for_timeout(400)

            # Empty Create User triggers custom glass required bubble
            page.click("#openCreateUserBtn")
            page.wait_for_timeout(320)
            page.click('#createUserForm button[type="submit"]')
            page.wait_for_timeout(120)
            assert page.evaluate('() => document.getElementById("etGlassTooltip")?.classList.contains("is-error")')

            # Fill valid Create User & submit
            page.fill("#cuName", "Jane Doe"); page.fill("#cuUsername", "janedoe"); page.fill("#cuEmail", "jane@co.com")
            page.fill("#cuPassword", "SecurePass123!"); page.fill("#cuInitialPin", "654321"); page.fill("#cuStepUpPin", "123456")
            calls.clear()
            page.click('#createUserForm button[type="submit"]')
            page.wait_for_timeout(250)
            assert any(c[0] == "POST" and "/api/admin/users" in c[1] for c in calls)

            # Inspect modal
            page.locator("[data-inspect-uid]").first.click()
            page.wait_for_timeout(300)
            assert page.evaluate('() => document.getElementById("inspectUserModal").classList.contains("open")')
            page.keyboard.press("Escape")

            # Actions dropdown: initially 0 open, click opens 1, Delete opens custom glass PIN modal
            assert page.evaluate('() => Array.from(document.querySelectorAll(".adm-act-menu")).filter(m => getComputedStyle(m).display !== "none").length') == 0
            page.locator("[data-adm-menu-btn]").first.click()
            page.wait_for_timeout(120)
            assert page.evaluate('() => Array.from(document.querySelectorAll(".adm-act-menu")).filter(m => getComputedStyle(m).display !== "none").length') == 1
            page.locator('[data-del-user]:visible').first.click()
            page.wait_for_timeout(150)
            assert page.locator("#etDlgForm").count() == 1
            page.keyboard.press("Escape")

            # All 7 tabs
            for tab in ["ledger", "audit", "ml", "telemetry", "broadcast", "resilience", "users"]:
                page.click(f'[data-adm-tab="{tab}"]')
                assert page.evaluate(f'() => !document.querySelector(\'[data-adm-panel="{tab}"]\').hidden')

            assert len(errs) == 0, f"Admin runtime errors: {errs}"
            page.close()

        # --- GROUP 4: 401 RECOVERY, ERROR PAGES & MULTI-VIEWPORT RESPONSIVENESS ---
        def test_401_recovery_and_error_pages():
            page = browser.new_page()
            page.route("**/api/**", lambda r: r.fulfill(status=401, content_type="application/json", body='{"message":"Full authentication is required"}'))
            page.goto(f"{base}/index.html", wait_until="domcontentloaded")
            page.evaluate('() => localStorage.setItem("userId", "2")')
            page.goto(f"{base}/dashboard.html", wait_until="networkidle")
            page.wait_for_timeout(450)
            assert "index.html?expired=1" in page.url and page.locator("#sessionExpiredBanner").count() == 1

            for ep in ["400.html", "403.html", "404.html", "500.html", "502.html", "503.html"]:
                errs = []
                page.on("pageerror", lambda e: errs.append(str(e)))
                page.goto(f"{base}/{ep}", wait_until="networkidle")
                assert len(errs) == 0, f"{ep} errors: {errs}"
            page.close()

        def test_responsiveness_320_to_4k():
            for vw, vh in [(320, 568), (390, 844), (1440, 900), (3840, 2160)]:
                page = setup_authed_page(vw, vh)
                for pg in ["index.html", "register.html", "forgot-password.html", "dashboard.html", "admin.html"]:
                    page.goto(f"{base}/{pg}", wait_until="networkidle")
                    page.wait_for_timeout(180)
                    ov = page.evaluate('() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)')
                    assert ov == 0, f"{pg} overflowed by {ov}px at {vw}x{vh}"
                page.close()

        print("\n=== ExpenseTracker PRO Automated Playwright E2E Suite ===")
        test("01. Auth Login 8-char validation & Sun/Moon toggle", test_auth_login_and_validation)
        test("02. Passkey WebAuthn Login (base64url->Uint8Array + Finish DTO)", test_passkey_login_webauthn)
        test("03. Google OAuth GSI SDK credential exchange", test_google_oauth_gsi)
        test("04. Register & Forgot Password 8-char + toggles", test_register_and_forgot_password)
        test("05. Dashboard Expense auto-cat, OCR, Profile 3-tab, Notif delete, Saved Themes", test_dashboard_expense_autocat_and_modals)
        test("06. Multi-Condition Filters, 3D Ring/Pillars & Workspace Customizer", test_dashboard_filters_3d_and_customizer)
        test("07. Preview-First Exports & Progress Bar (CSV, JSON, HTML, PDF, XLSX)", test_all_5_export_previews_and_progress_bar)
        test("08. Admin Create User, Validation Bubble, Inspect, Actions Menu, 7 Tabs", test_admin_console_full_controls)
        test("09. 401 Stale Session Recovery & All 6 Error Pages", test_401_recovery_and_error_pages)
        test("10. Multi-Viewport Responsiveness (320px, 390px, 1440px, 3840px 4K)", test_responsiveness_320_to_4k)
        browser.close()

    httpd.shutdown()
    print(f"\nSUMMARY: {len(passed)} passed, {len(failed)} failed")
    if failed:
        sys.exit(1)

if __name__ == "__main__":
    run_suite()
