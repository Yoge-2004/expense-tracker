"""
Strict-contract Playwright E2E suite for:
  1. Modern Web App (frontend/index.html + frontend/dashboard.html)
  2. Background Transfer Jobs Resume-After-Reopen UI (GET /api/transfers/user/1/jobs)
  3. Admin Console (frontend/admin.html) + Stored XSS immunity check
  4. Legacy Web App (frontend-legacy/index.html + frontend-legacy/admin.html)
  5. Mobile (390x844) & Desktop (1440x900) responsive zero-overflow checks
"""
import functools
import http.server
import json
import os
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[2]


def start_static_server(directory: Path):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

    handler = functools.partial(QuietHandler, directory=str(directory))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{port}"


def mock_api_routes(page):
    def handle_route(route):
        url = route.request.url
        method = route.request.method

        if "/api/transfers/user/" in url and url.endswith("/jobs"):
            return route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([
                    {
                        "jobId": "bg-exp-99",
                        "userId": 1,
                        "type": "EXPORT",
                        "scope": "range",
                        "format": "excel",
                        "status": "COMPLETED",
                        "progress": 100,
                        "stage": "Ready to download",
                        "filename": "ExpenseTracker_2026.xlsx",
                        "contentType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        "sizeBytes": 4096,
                        "downloadReady": True,
                        "summary": {},
                        "error": None,
                    }
                ]),
            )
        if "/api/transfers/user/" in url and "/download" in url:
            return route.fulfill(
                status=200,
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                body=b"PK\x03\x04mock-xlsx",
            )
        if "/api/transfers/user/" in url and method == "DELETE":
            return route.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "CANCELLED"}))
        if "/api/expenses/user/" in url:
            return route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([
                    {
                        "id": 101,
                        "description": '<img src=x onerror="window.__xss=1">Coffee',
                        "amount": 250,
                        "expenseDate": "2026-12-20",
                        "categoryId": 1,
                        "categoryName": "Food",
                    }
                ]),
            )
        if "/api/incomes/user/" in url:
            return route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([
                    {
                        "id": 201,
                        "source": "Salary",
                        "amount": 75000,
                        "incomeDate": "2026-12-01",
                        "kind": "SALARY",
                    }
                ]),
            )
        if "/api/categories/" in url:
            return route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([{"id": 1, "name": "Food"}, {"id": 2, "name": "Other"}]),
            )
        if "/api/admin/" in url:
            return route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "totalUsers": 12,
                    "activeUsers": 10,
                    "totalExpenses": 420,
                    "users": [
                        {
                            "id": 2,
                            "name": '<img src=x onerror="window.__adminXss=1">EvilUser',
                            "email": "evil@example.com",
                            "role": "USER",
                            "enabled": True,
                        }
                    ],
                    "content": [
                        {
                            "id": 2,
                            "name": '<img src=x onerror="window.__adminXss=1">EvilUser',
                            "email": "evil@example.com",
                            "role": "USER",
                            "enabled": True,
                        }
                    ],
                }),
            )
        if "/api/" in url:
            return route.fulfill(status=200, content_type="application/json", body="[]")
        return route.continue_()

    page.route("**/api/**", handle_route)


def run_all():
    fe_server, fe_url = start_static_server(REPO_ROOT / "frontend")
    leg_server, leg_url = start_static_server(REPO_ROOT / "frontend-legacy")
    passed = 0

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            # 1. Modern Login Page (desktop + mobile zero horizontal overflow)
            for label, vp in [("desktop", {"width": 1440, "height": 900}), ("mobile", {"width": 390, "height": 844})]:
                ctx = browser.new_context(viewport=vp)
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(f"{fe_url}/index.html", wait_until="domcontentloaded")
                page.wait_for_timeout(400)
                assert not errors, f"frontend/index.html ({label}) pageerror: {errors}"
                overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                assert overflow <= 4, f"frontend/index.html ({label}) horizontal overflow={overflow}px"
                ctx.close()
                passed += 1
                print(f"  PASS: frontend/index.html ({label}) clean render & zero overflow")

            # 2. Modern Dashboard + Resumable Background Transfer Panel + XSS immunity
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            mock_api_routes(page)
            page.add_init_script("""
                const tok = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0QGV4YW1wbGUuY29tIiwiZXhwIjo0MTAyNDQ0ODAwfQ.sig';
                localStorage.setItem('authToken', tok);
                localStorage.setItem('userId', '1');
                localStorage.setItem('userName', 'Test User');
                localStorage.setItem('userEmail', 'test@example.com');
                localStorage.setItem('userRole', 'USER');
                localStorage.setItem('userCurrency', 'INR');
            """)
            page.goto(f"{fe_url}/dashboard.html", wait_until="domcontentloaded")
            page.wait_for_timeout(1200)
            assert not errors, f"frontend/dashboard.html pageerror: {errors}"
            xss_fired = page.evaluate("Boolean(window.__xss)")
            assert not xss_fired, "Stored XSS executed on dashboard!"
            bg_panel_text = page.evaluate("document.getElementById('bgTransferJobsPanel')?.textContent || ''")
            assert "ExpenseTracker_2026.xlsx" in bg_panel_text, f"Background transfer panel missing completed job: {bg_panel_text!r}"
            assert "Download" in bg_panel_text, "Background transfer panel missing 1-click Download button"
            ctx.close()
            passed += 1
            print("  PASS: frontend/dashboard.html clean boot, XSS-safe, & resumable background transfer panel verified")

            # 3. Modern Admin Console + Stored XSS immunity
            ctx = browser.new_context(viewport={"width": 1440, "height": 900})
            page = ctx.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            mock_api_routes(page)
            page.add_init_script("""
                const tok = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZG1pbkBleGFtcGxlLmNvbSIsInJvbGUiOiJTVVBFUl9BRE1JTiIsImV4cCI6NDEwMjQ0NDgwMH0.sig';
                localStorage.setItem('authToken', tok);
                localStorage.setItem('userId', '1');
                localStorage.setItem('userRole', 'SUPER_ADMIN');
            """)
            page.goto(f"{fe_url}/admin.html", wait_until="domcontentloaded")
            page.wait_for_timeout(900)
            assert not errors, f"frontend/admin.html pageerror: {errors}"
            admin_xss = page.evaluate("Boolean(window.__adminXss)")
            assert not admin_xss, "Stored XSS executed on admin console!"
            ctx.close()
            passed += 1
            print("  PASS: frontend/admin.html clean boot & XSS-safe")

            # 4. Legacy Web App (index.html + admin.html)
            for page_name in ["index.html", "admin.html"]:
                ctx = browser.new_context(viewport={"width": 1280, "height": 800})
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                mock_api_routes(page)
                page.goto(f"{leg_url}/{page_name}", wait_until="domcontentloaded")
                page.wait_for_timeout(600)
                assert not errors, f"frontend-legacy/{page_name} pageerror: {errors}"
                ctx.close()
                passed += 1
                print(f"  PASS: frontend-legacy/{page_name} clean boot & zero uncaught errors")

            browser.close()
    finally:
        fe_server.shutdown()
        leg_server.shutdown()

    print(f"\nALL {passed} STRICT-CONTRACT PLAYWRIGHT E2E CHECKS PASSED!")


if __name__ == "__main__":
    run_all()
