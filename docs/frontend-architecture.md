# Web Frontend Architecture Guide

The web studio (`frontend/`) is a **zero-build ES6+ Progressive Web App** engineered with strict SOLID layering, tokenized glassmorphic styling, Three.js WebGL spatial canvases, and Chart.js financial visualizations. No bundler is required in development or production.

## 1. Module Layering

Dependencies strictly flow downward so core utilities remain unit-testable in Node.js without a DOM bundler:

```text
frontend/
├── index.html / register.html / forgot-password.html / dashboard.html / admin.html
├── css/
│   ├── 00-tokens.css             # Design tokens (palette, typography, radii, elevation)
│   ├── 01-base-spatial.css       # Reset, grid, responsive breakpoints
│   ├── 02-glass-primitives.css   # Glassmorphic cards, pills, inputs, buttons
│   ├── 03-dashboard-layout.css   # Bento dashboard, ledger, dock, adaptive layouts
│   └── 04-auth-errors.css        # Auth studio & 400/403/404/500/502/503 pages
└── js/
    ├── core/        # Zero-DOM primitives: api-config, http-client, event-bus, session-store, finance-math, formatters
    ├── services/    # Typed API facades: auth-service, finance-service, admin-service, theme-engine
    ├── ui/          # Reusable widgets: modal, dialog, toast, tooltip, floating-dock, custom-select, transfer-progress
    ├── components/  # Domain views: kpi-bento, ledger-view, charts-view, planning-view, ml-suite, what-if-simulator
    ├── features/    # Self-contained plugins wired via EventBus (ai-insights, reports, notifications, profile-security)
    ├── pages/       # Top-level page orchestrators (auth-page, dashboard-page, admin-page)
    └── spatial/     # Three.js WebGL scenes (ring-3d, cashflow-bars-3d, liquid-vault, ambient-backdrop)
```

## 2. Core Runtime Primitives & Examples

### Backend Auto-Discovery (`js/core/api-config.js`)

`resolveApiBase()` eliminates CORS and 404 mismatches across Spring Boot (`:8080`), Live Server (`:5500`), Netlify same-origin proxies (`*.netlify.app`), Hugging Face Spaces (`*.hf.space`), and static hosts:

```js
import { resolveApiBase, buildApiUrl, setApiBase } from "./core/api-config.js";

// Build an endpoint URL automatically for the current host
const url = buildApiUrl("/api/expenses/user/42");

// Override backend target during local debugging (persisted in localStorage)
setApiBase("http://localhost:8080");
```

### Hardened HTTP Transport (`js/core/http-client.js`)

Authenticated API calls are restricted to same-origin requests, the deployed backend, or localhost. Custom API-base overrides accept only the deployed backend or local development origins. On compatible same-origin deployments, login opts into the backend's `ET_SESSION` HttpOnly cookie and `ET_CSRF` double-submit token; dashboard/admin startup exchanges legacy stored tokens through `POST /api/auth/session` and removes them only after a successful exchange. Cross-site frontend/backend deployments keep the existing token flow because the backend cookie uses `SameSite=Lax`.

`HttpClient` attaches `Authorization: Bearer <token>` (when present), forwards the `ET_CSRF` cookie as `X-XSRF-TOKEN` on mutating requests, enforces request timeouts, and handles `401 Unauthorized` session expiry without redirect loops:

```js
import { SessionStore } from "./core/session-store.js";
import { HttpClient } from "./core/http-client.js";

const session = new SessionStore();
const http = new HttpClient(session);

const expenses = await http.get(`/api/expenses/user/${session.userId}`);
await http.post(`/api/expenses/user/${session.userId}`, {
  description: "ACT Fibernet Gigabit",
  amount: 1299,
  date: "2026-12-12",
  categoryName: "Utilities & Bills",
});
```

### Decoupled Pub/Sub Communication (`js/core/event-bus.js`)

Components and feature plugins never import each other directly; they communicate through `EventBus` so features can be added or removed cleanly:

```js
import { EventBus } from "./core/event-bus.js";

const bus = new EventBus();

// Subscribe and capture the cleanup callback
const unsubscribe = bus.on("ledger:updated", ({ totalOutflow }) => {
  console.info("Updated outflow:", totalOutflow);
});

// Emit from a service or feature plugin
bus.emit("ledger:updated", { totalOutflow: 62180 });
unsubscribe();
```

### Session Lifecycle (`js/core/session-store.js`)

`SessionStore` reads from `sessionStorage` first and falls back to `localStorage`, decoding JWT `exp` claims with a 15-second safety skew to proactively detect expired tokens while still supporting HttpOnly cookie sessions:

```js
import { SessionStore } from "./core/session-store.js";

const session = new SessionStore();
if (!session.isAuthed) {
  window.location.replace("/index.html");
}
```

## 3. Responsive Breakpoints

The web studio adapts across three viewport tiers without duplicating markup:

| Tier | Viewport Width | Layout Behavior |
| --- | --- | --- |
| Desktop | `>= 1024px` | Full multi-column KPI Bento, 3D Outflow Ring beside ledger controls, persistent top navigation pills, keyboard command palette (`Ctrl+K` / `Cmd+K`). |
| Tablet | `640px – 1023px` | Two-column KPI grid, full-width 3D allocation ring, collapsible drawer navigation, touch-sized filter controls. |
| Mobile | `< 640px` | Single-column liquidity hero card, horizontally scrollable section tabs, compact action bar, floating quick-calculator button. |

## 4. Testing & Style Verification

```bash
# Run zero-dependency Node unit tests for core math, formatters, and state
node --test frontend/tests/frontend.unit.test.mjs

# Validate CSS custom properties and cascade rules
npx stylelint "frontend/css/**/*.css"
```
