<div align="center">

<img src="docs/images/animated-hero.svg" alt="ExpenseTracker PRO — Spatial 3D Wealth Cockpit, Dual-Engine ML, Native Background Capture & Zero-Trust Security" width="100%" />

<br/><br/>

<p align="center">
  <a href="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ci.yml"><img src="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI Status" /></a>
  <a href="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ml-validation.yml"><img src="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ml-validation.yml/badge.svg?branch=main" alt="ML Validation" /></a>
  <a href="https://github.com/Yoge-2004/expense-tracker/releases/latest"><img src="https://img.shields.io/badge/Release-v1.3.0_(Build_19)-D4AF37?style=flat-square&logo=github" alt="Latest Release v1.3.0" /></a>
  <a href="https://yoge-2004-expense-tracker-backend.hf.space/api/health"><img src="https://img.shields.io/badge/Space-Hugging_Face_Docker-FFD21E?style=flat-square&logo=huggingface&logoColor=111827" alt="Hugging Face Space" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-5C9EAD?style=flat-square" alt="Apache 2.0 License" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Java-27_(ZGC_%2B_Virtual_Threads)-ED8B00?style=flat-square&logo=openjdk&logoColor=white" alt="Java 27" />
  <img src="https://img.shields.io/badge/Spring_Boot-4.2.1-6DB33F?style=flat-square&logo=springboot&logoColor=white" alt="Spring Boot 4.2.1" />
  <img src="https://img.shields.io/badge/Python-3.14_(FastAPI)-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.14" />
  <img src="https://img.shields.io/badge/Expo_SDK-58_(RN_0.88)-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/Apache_POI-6.0.0-D22128?style=flat-square&logo=apache&logoColor=white" alt="Apache POI 6.0.0" />
  <img src="https://img.shields.io/badge/OpenPDF-4.0.0-E11D48?style=flat-square&logo=adobeacrobatreader&logoColor=white" alt="OpenPDF 4.0.0" />
  <img src="https://img.shields.io/badge/Automated_Tests-1%2C488%2B_Passing-10B981?style=flat-square" alt="1,488+ Automated Tests Passing" />
</p>

<h3>Full-Stack Personal Finance OS — Built for Speed, Clarity, and Resilience</h3>

<p>
  Spatial 3D Web Command Studio • Zero-JS <code>/lite</code> App • Adaptive Expo Mobile/Desktop App • Java 27 / Spring Boot 4.2.1 API • Python 3.14 FastAPI ML Fleet • Neon PostgreSQL with AES-256-GCM SQLite Failover
</p>

<p align="center">
  <a href="#whats-new-in-v130"><b>What's New</b></a> •
  <a href="#platform-surfaces"><b>Surfaces</b></a> •
  <a href="#system-architecture"><b>Architecture</b></a> •
  <a href="#core-capabilities"><b>Capabilities</b></a> •
  <a href="#mobile--adaptive-desktop-suite"><b>Mobile &amp; Desktop</b></a> •
  <a href="#keyboard-mouse--custom-cursor-ux"><b>Shortcuts &amp; Cursor</b></a> •
  <a href="#machine-learning-fleet"><b>ML Fleet</b></a> •
  <a href="#rest-api-surface"><b>API</b></a> •
  <a href="#quick-start"><b>Quick Start</b></a> •
  <a href="#testing--quality-gates"><b>Quality Gates</b></a> •
  <a href="#operations--runbook"><b>Runbook</b></a>
</p>

<img src="docs/images/animated-metrics.svg" alt="Verified Platform Metrics: 1,036 Backend + BDD tests, 371 Mobile Jest tests, 81 ML Pytest tests, 22 REST Controllers, Release v1.3.0" width="100%" />

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/hero-dashboard.png">
  <img src="docs/images/website/hero-dashboard.png" alt="ExpenseTracker PRO Spatial 3D Wealth Command Studio" width="100%" />
</picture>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## What's New in v1.3.0

ExpenseTracker PRO `v1.3.0` (`Android Build 19` / `iOS Build 15`) unifies every layer of the platform—backend, web, mobile, ML, and E2E—on a single synchronized release baseline while upgrading exports, desktop/mouse ergonomics, and accounting accuracy.

| Area | Surface | Highlights |
|---|---|---|
| **Executive Excel & PDF Exports** | Backend + Web | Upgraded **Apache POI 6.0.0** workbooks (`Executive Overview` + frozen AutoFiltered ledgers, live `SUMIF`/`SUMIFS`/`COUNTIFS` formulas, native XDDF column & doughnut charts, `CUSTODY` amber highlights) and **OpenPDF 4.0.0** private-banking editorial PDFs (Obsidian/Gold/Emerald hero banners, 4-card KPI strips, vector share & goal progress bars, running page footers). |
| **Responsive Desktop & Adaptive Rail** | Mobile / Web | Adaptive 2-column tablet/desktop layouts, collapsible side navigation rail, and viewport-safe responsive spacing across phone, tablet, and desktop breakpoints. |
| **Keyboard, Mouse & Custom Cursors** | Mobile / Web | Comprehensive keyboard and wired/wireless mouse keymappings (middle-click, right-click context actions, scroll-wheel zoom/navigation, hover tooltips), plus **built-in cursor themes and user-uploaded custom mouse cursors**. |
| **Spatial 3D WebGL Vault & 8 Plugins** | Web | Three.js Allocation Ring, 3D Cashflow Pillars, Liquid Vault, Spatial Inspect Mode (<kbd>Alt</kbd>+<kbd>V</kbd>), 6 interactive 3D error worlds, and a modular 8-plugin dashboard architecture (`frontend/js/features/`). |
| **Custody & Reimbursement Accounting** | All | First-class `CUSTODY` (Safekeeping / Non-Accountable) entries stay audited and badged while excluded from inflows/outflows; `REIMBURSEMENT` entries offset effective spend consistently across budgets, insights, `/lite`, and exports. |
| **Zero-JS `/lite` Server App** | Backend | `LiteWebController` serves feature phones and low-bandwidth browsers with pure server-rendered HTML, formula-safe CSV exports, brute-force lockouts, and full custody/reimbursement math. |
| **Closed-App SMS/UPI Capture** | Android | Native `TransactionListenerService` + `BackgroundTransactionSync` parses and records bank/UPI notifications **while the app is closed** (no SMS permission required), with flood guards, dedup windows, and an iPhone Shortcuts guide. |
| **Background Daemon APK Updater** | Android | Resumable background downloads with live speed & ETA, direct notification **Install** action, unknown-apps onboarding, `https`-only redirect checks, and release collision guards. |
| **Zero-Trust Auth & Security** | All | `HttpOnly` `ET_SESSION` + HMAC CSRF cookies, JJWT 0.13.0 mobile tokens, **Keep me logged in**, **multi-passkey WebAuthn FIDO2**, Google Sign-In, step-up 6-digit Admin PIN, and PII email masking. |
| **Automated ML & CI Fitness Gates** | ML + CI | Weekly retraining cron (`0 2 * * 0`) with promotion quality gates, `ArchitectureAndDocsTest` (0 module cycles, 100% OpenAPI coverage), JaCoCo `coverage-gate`, Qodana, Playwright E2E, and 11 Ruff rule groups. |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Platform Surfaces

One backend powers four purpose-built client surfaces, so the app works equally well on a 4K desktop monitor, a flagship phone, or a feature phone on 2G.

| Surface | Path | Runtime & Stack | Best For |
|---|---|---|---|
| **Web Command Studio** | `frontend/` | Zero-build HTML/CSS/JS, Three.js WebGL, Tesseract.js WASM, 8 feature plugins | Desktop & modern mobile browsers; 3D vault, OOXML workbook previews, private client-side OCR. |
| **Mobile & Adaptive Desktop** | `mobile/` | Expo SDK 58 • React Native 0.88 • React 19.3 • TypeScript 6 (strict) • Reanimated 4 | Android (closed-app capture & daemon updater), iOS (Face ID & Shortcuts), and responsive desktop/tablet web. |
| **Zero-JS `/lite` Web App** | `LiteWebController` (`/lite`) | Spring MVC server-rendered HTML | Feature phones, retro or JS-disabled browsers, ultra-low-bandwidth links. |
| **Legacy Web Archive** | `frontend-legacy/` | Preserved static HTML/JS | Historical reference (`legacy-mobile.html`); maintenance-only. |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/platform-overview.png">
  <img src="docs/images/website/platform-overview.png" alt="ExpenseTracker PRO Cross-Platform Overview" width="100%" />
</picture>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## System Architecture

<img src="docs/images/animated-architecture.svg" alt="Distributed Architecture: Web Command Studio, /lite, and Mobile Native App → Nginx :7860 → Spring Boot 4.2.1 + Java 27 (:8080) & Python 3.14 FastAPI (:8000) → Neon PostgreSQL, H2 + AES-256-GCM SQLite Backup, and Hugging Face Hub" width="100%" />

<br/>

```mermaid
flowchart TB
    subgraph Clients["Client Surfaces"]
        Web["Web Command Studio (frontend/)<br/>Three.js • 8 Plugins • Tesseract.js"]
        Lite["Zero-JS /lite (Spring MVC)<br/>Feature Phones • Safe CSV"]
        Mob["Mobile & Desktop (mobile/)<br/>Expo 58 • RN 0.88 • Android / iOS / Web"]
    end

    subgraph Space["Unified Docker Space (Gateway :7860)"]
        Nginx["Nginx Reverse Proxy (:7860)<br/>60 MB upload cap • gzip • loopback isolation"]
        API["Spring Boot 4.2.1 / Java 27 (:8080)<br/>Virtual Threads • ZGC • 22 Controllers • POI 6 / OpenPDF 4"]
        ML["FastAPI ML Fleet / Python 3.14 (:8000)<br/>TF-IDF • DistilBERT • Isolation Forest • Forecast"]
        Nginx --> API
        API <-->|"127.0.0.1 + internal token"| ML
    end

    subgraph Storage["Persistence & Model Registry"]
        Neon["Neon PostgreSQL<br/>Primary ACID Cluster"]
        Fallback["Emergency H2 + SQLite Backup<br/>AES-256-GCM encrypted snapshot"]
        HFHub["Hugging Face Hub<br/>Versioned ML Registry"]
    end

    Web & Lite & Mob --> Nginx
    API --> Neon
    API -.->|"Failover & merge-back"| Fallback
    ML <--> HFHub
    API -.->|"Encrypted snapshot sync"| HFHub
```

<details>
<summary><b>View Static Architecture &amp; Data-Sync Diagrams</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture/system-architecture.png">
  <img src="docs/images/architecture/system-architecture.png" alt="System Architecture Overview" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture/data-sync.png">
  <img src="docs/images/architecture/data-sync.png" alt="Data Sync & Failover Architecture" width="100%" />
</picture>
</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Core Capabilities

### 1. Executive Excel & PDF Reporting Engine
Built with **Apache POI 6.0.0** and **OpenPDF 4.0.0**, every export is structured like a private-banking statement rather than a raw data dump:
- **Multi-Sheet Smart Excel Workbooks (`.xlsx`)**:
  - **Expense & Executive Workbooks**: Obsidian-Gold `Executive Summary` with live `SUMIF`/`COUNTIF` KPI cards, Category Breakdown, native XDDF column and doughnut charts, AutoFiltered zebra ledger with pastel data bars, and an `Import Template` sheet.
  - **Income Workbooks**: 2-sheet `Executive Overview` + `Incomes` workbook featuring live `SUMIF`/`SUMIFS`/`COUNTIFS` KPIs (`Total Earned Inflow`, `Custody Excluded`, `Recurring Ratio`, `Earned Credits`), Source Breakdown table, native XDDF bar + doughnut charts, `EARNED` / `REIMBURSEMENT` / `CUSTODY` row classification with amber safekeeping highlights, formula-injection sanitization, and landscape print fit.
  - **Financial Statements**: Unified multi-sheet statement combining earnings, reimbursements, net spend, net cash flow, and savings goals.
  - **Preview-First OOXML Browser Renderer**: Renders real cell styles, merges, and sheet relationships via `workbook.xml.rels` right in the browser before download.
- **Editorial Vector PDFs (`.pdf`)**:
  - Consistent **Obsidian Navy (`#0F172A`) + Champagne Gold (`#C79A3E`) + Emerald (`#10B981`)** visual language across Expense, Income, Executive, and Financial Statement PDFs.
  - Floating 4-card KPI strips, custody/reimbursement accounting disclosure pills, proportional vector horizontal bars for top categories/sources and savings goal funding, borderless-vertical zebra ledgers with repeating headers, and `PdfPageEventHelper` running footers with page numbers.
- **Portable Data Formats**: Formula-neutralized CSV, structured HTML reports (XSS-sanitized), JSON exports, and AES-256-GCM encrypted SQLite snapshots.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/reports.png">
  <img src="docs/images/website/reports.png" alt="Executive Reporting and Analytics Engine" width="100%" />
</picture>

<details>
<summary><b>View Report Exports &amp; Data Hub</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/report-exports.png">
  <img src="docs/images/website/report-exports.png" alt="Report Exports & Data Hub" width="100%" />
</picture>
</details>

### 2. Spatial 3D WebGL Vault & Modular Command Studio
- **Interactive 3D Visualizations**: Three.js Allocation Ring, 3D Cashflow Pillars, and Liquid Vault with click-to-drill-down filtering, Spatial Inspect Mode (<kbd>Alt</kbd>+<kbd>V</kbd>), and 6 themed 3D error worlds (`400`, `403`, `404`, `500`, `502`, `503`).
- **Smart Pulse & 12-Week Activity Mosaic**: Natural-language quick-add, daily burn estimate, spike inspection, responsive activity mosaic, and a What-If spending simulator.
- **Workspace Customizer & Perf Guard**: Reorder and toggle dashboard panels; `perf-guard.js` automatically selects **full** or **lite** visual mode (respecting `prefers-reduced-motion` and keeping animations GPU-composited).
- **8 Plug-and-Play Feature Plugins**: Cleanly decoupled modules in `frontend/js/features/` (`ai-insights`, `expense-ai`, `import-template`, `notifications`, `planning-crud`, `profile-security`, `reports`, `subscriptions-categories`).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/dashboard.png">
  <img src="docs/images/website/dashboard.png" alt="Dashboard Command Studio" width="100%" />
</picture>

<details>
<summary><b>View Unified Ledger &amp; Responsive Layouts</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/expenses.png">
  <img src="docs/images/website/expenses.png" alt="Unified Expense & Income Cash Flow Ledger" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/responsive.png">
  <img src="docs/images/website/responsive.png" alt="Responsive Cross-Platform Layouts" width="100%" />
</picture>
</details>

### 3. Inflow Governance, `CUSTODY` Safekeeping & Reimbursements
- **Income Classification (`IncomeKind`)**: Every income entry is explicitly classified as `SALARY`, `OTHER`, `REIMBURSEMENT`, or `CUSTODY` (with optional `countsTowardMonth` shifting up to ±3 months for early salary credits).
- **Safekeeping Exclusion (`CUSTODY`)**: Money held on behalf of friends or family stays logged and badged for auditability while excluded from monthly/total inflows and outflows across web, `/lite`, mobile, and all exports.
- **Reimbursement Offsets**: Repayments and refunds reduce effective spend (optionally scoped to a specific expense category) instead of inflating income.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/income.png">
  <img src="docs/images/website/income.png" alt="Income Streams Dashboard" width="100%" />
</picture>

<details>
<summary><b>View Inflow Stream Breakdown</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/income-detail.png">
  <img src="docs/images/website/income-detail.png" alt="Income Stream Detail and Breakdown" width="100%" />
</picture>
</details>

### 4. Dual-Mode Receipt OCR & Multi-Tax Matrix
- **Web**: Tesseract.js executes locally in WebAssembly (private by default) with Canvas contrast/sharpening preprocessing and interactive tax pills (`Base`, `CGST`, `SGST`, `IGST`, `VAT`, `Tips`, `Discounts`), falling back to `POST /api/expenses/ocr`.
- **Mobile**: Resizes photos to ≤ 1600 px EXIF-corrected JPEG and uploads to `POST /api/expenses/ocr` (60 s timeout). Server Tesseract runs single-threaded (`OMP_THREAD_LIMIT=1`, up to 3 × 15 s attempts) and surfaces clear error messages—never fabricated receipts.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/add-expense.png">
  <img src="docs/images/website/add-expense.png" alt="Multi-Tax Receipt OCR Scanner Interface" width="100%" />
</picture>

### 5. Budgets, Recurring Commitments & Savings Vault
- **Budget Envelopes & Burn Velocity**: Category caps with 80% / 90% / 100% thresholds, Safe-to-Spend allowance, Cash Runway, and Weekend Spend Rhythm analytics.
- **Recurring Engine**: Daily midnight (`00:00`, `Asia/Kolkata`) scheduler for recurring expenses, incomes, and savings contributions, immediately synced into totals and charts.
- **Savings Goals Vault**: Milestone tracking, incremental contributions, and projected completion timelines backed strictly by persistent database records.

<details>
<summary><b>View Budgets, Recurring &amp; Savings Galleries</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/budgets.png">
  <img src="docs/images/website/budgets.png" alt="Budget Management" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/budget-progress.png">
  <img src="docs/images/website/budget-progress.png" alt="Budget Progress Tracking" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/recurring.png">
  <img src="docs/images/website/recurring.png" alt="Recurring Subscriptions and Commitments" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/savings-goals.png">
  <img src="docs/images/website/savings-goals.png" alt="Savings Goals Vault" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/savings-detail.png">
  <img src="docs/images/website/savings-detail.png" alt="Savings Goal Detail" width="100%" />
</picture>
</details>

### 6. Zero-Trust Security & Authentication
- **Session & Token Architecture**: `HttpOnly` `ET_SESSION` cookie + HMAC CSRF double-submit protection for browsers; **JJWT 0.13.0** Bearer tokens for native mobile; optional **Keep me logged in** on trusted devices.
- **Multi-Passkey WebAuthn / FIDO2**: Register and manage multiple biometric or hardware passkeys per account with replay-proof challenges.
- **Google Sign-In**: Server-supplied client config (`GET /api/auth/config`) with backend ID-token audience verification.
- **RBAC & Step-Up PIN**: `USER`, `ADMIN`, and `SUPER_ADMIN` roles; 6-digit step-up PIN required for destructive exports, role edits, and manual ML retraining triggers.
- **Defense in Depth**: Memory-bounded rate limiting, trusted-proxy `X-Forwarded-For` validation, PII email masking, `rw-------` temp SQLite snapshot permissions, HTML XSS sanitization, and `https`-only APK redirect validation.

<details>
<summary><b>View Sign-In &amp; Registration Surfaces</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/auth-login.png">
  <img src="docs/images/website/auth-login.png" alt="Zero-Trust Sign-In Surface" width="100%" />
</picture>
<br/><br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/auth-register.png">
  <img src="docs/images/website/auth-register.png" alt="Registration and Account Security Setup" width="100%" />
</picture>
</details>

### Web Studio — Tablet (`820px`) &amp; Mobile (`390px`) Previews

| Web Tablet — Dashboard (`820px`) | Web Tablet — Ledger (`820px`) | Web Tablet — Budgets (`820px`) |
| :---: | :---: | :---: |
| <img src="docs/images/website/tablet-dashboard.png" width="280" alt="Web Studio Tablet Dashboard (820px)" /> | <img src="docs/images/website/tablet-expenses.png" width="280" alt="Web Studio Tablet Ledger (820px)" /> | <img src="docs/images/website/tablet-budgets.png" width="280" alt="Web Studio Tablet Budgets (820px)" /> |

| Web Mobile — Dashboard (`390px`) | Web Mobile — Ledger (`390px`) | Web Mobile — Sign-In (`390px`) |
| :---: | :---: | :---: |
| <img src="docs/images/website/mobile-dashboard.png" width="220" alt="Web Studio Mobile Dashboard (390px)" /> | <img src="docs/images/website/mobile-expenses.png" width="220" alt="Web Studio Mobile Ledger (390px)" /> | <img src="docs/images/website/mobile-auth.png" width="220" alt="Web Studio Mobile Sign-In (390px)" /> |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Mobile & Adaptive Desktop Suite

Built on **Expo SDK 58**, **Expo Router ~58.0**, **React Native 0.88**, **React 19.3**, **Reanimated 4**, and **TypeScript 6 (strict)** with a Material 3 Expressive tonal design system (`MOBILE-DESIGN.md` — Velvet Plum & Pistachio / Organic Charcoal, `Fraunces` display numerals, `Hanken Grotesk` UI, and `IBM Plex Mono` financial figures).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/mobile/app-collage.png">
  <img src="docs/images/mobile/app-collage.png" alt="ExpenseTracker PRO Mobile App Collage — Auth, Executive Dashboard, Record Transaction, Subscriptions & Plans" width="100%" />
</picture>

### Mobile Screen Previews

| Sign-In &amp; Offline Vault | Executive Dashboard | Quick Capture &amp; OCR |
| :---: | :---: | :---: |
| <img src="docs/images/mobile/auth.png" width="240" alt="Mobile Auth — Biometrics, Google Sign-In, and Offline Device Vault" /> | <img src="docs/images/mobile/dashboard.png" width="240" alt="Mobile Dashboard — Executive Cash Flow, Daily Velocity, and Recent Ledger" /> | <img src="docs/images/mobile/add-expense.png" width="240" alt="Mobile Add Expense — Receipt OCR, Bank SMS Parser, and ML Category Tagging" /> |

| Subscriptions, Budgets &amp; Vaults | Profile, Auto-Capture &amp; Updater |
| :---: | :---: |
| <img src="docs/images/mobile/planning.png" width="240" alt="Mobile Planning — Recurring Commitments, Category Budgets, and Savings Vaults" /> | <img src="docs/images/mobile/navigation.png" width="240" alt="Mobile Profile — Closed-App Auto-Capture, Daemon APK Updater, Theme Studio, and Security" /> |

#### Adaptive Tablet (`820dp` Rail) &amp; Landscape Previews

| Tablet Dashboard (`820dp` Rail) | Tablet Planning &amp; Forecasts (`820dp`) |
| :---: | :---: |
| <img src="docs/images/mobile/tablet-dashboard.png" width="380" alt="Mobile App Tablet Dashboard — 84dp Navigation Rail" /> | <img src="docs/images/mobile/tablet-planning.png" width="380" alt="Mobile App Tablet Planning — Budgets, Goals & ML Forecast" /> |

<p align="center">
  <img src="docs/images/mobile/landscape.png" width="820" alt="Mobile Landscape &amp; Tablet View — 84dp Adaptive Navigation Rail and 2-Column Workspace" />
</p>

#### Adaptive Desktop (`1440px` Persistent Drawer) Previews

| Desktop Command Center (`1440px`) | Desktop Planning &amp; Recurring (`1440px`) |
| :---: | :---: |
| <img src="docs/images/mobile/desktop-dashboard.png" width="420" alt="Adaptive Desktop Dashboard — 228dp Persistent Sidebar and Multi-Column Layout" /> | <img src="docs/images/mobile/desktop-planning.png" width="420" alt="Adaptive Desktop Planning — Budgets, Goals & Recurring Rules" /> |

<details>
<summary><b>View Adaptive Desktop Sign-In (`1440px`)</b></summary>
<br/>
<img src="docs/images/mobile/desktop-auth.png" alt="Adaptive Desktop Sign-In — Password, Google OAuth, and Passkeys" width="100%" />
</details>

### Mobile Architecture &amp; Adaptive Navigation
- **Three-Tier Responsive Breakpoints (`useWindowSizeClass`)**:
  - **Compact (`< 600dp`)**: Docked 4-tab bottom bar (`Home`, `Add`, `Subscriptions`, `Profile`) with Material 3 spring pill and `>= 48dp` Android / `>= 44pt` iOS touch targets.
  - **Medium / Expanded (`600–1199dp`)**: Compact `84dp` left Navigation Rail with 2-column split dashboard and hover-aware `AppTooltip` hints.
  - **Large / Extra-Large (`>= 1200dp`)**: Persistent `228dp` left Navigation Drawer for tablets, ChromeOS, and desktop web with full keyboard shortcuts (`Alt+1`–`Alt+4`, `Ctrl+K`).
- **Route Map**: Auth flow (`/login`, `/register`, `/forgot-password`), primary tabs (`index`, `add-expense`, `subscriptions`, `profile`), and utility screens (`/notifications`, `/capture`).

### Key Mobile Features
- **Closed-App Automatic Transaction Capture (Android, opt-in)**: Local Expo module (`mobile/modules/notification-capture/`) uses `NotificationListenerService` (`TransactionListenerService`) — **zero SMS permissions** — plus `BackgroundTransactionSync` to parse, de-duplicate, and record bank/UPI notifications while the app is closed. Includes flood guards, OTP/chat filtering, a 10-minute cross-app dedup window, 24 h retry queue, Android 13+ *Allow restricted settings* walkthrough, and an **iPhone Shortcuts** setup guide.
- **Automatic Daemon APK Updater (Android)**: Resumable background downloads with live speed &amp; ETA, progress notification with direct **Install** action, unknown-apps onboarding, and App Store–compliant Safari/TestFlight routing on iOS.
- **Biometric &amp; Zero-Trust Auth**: Hardware-backed Face ID / Touch ID / Fingerprint unlock via `expo-local-authentication` + `expo-secure-store`, Google Sign-In, 30-day **Keep me logged in**, and 6-digit Step-Up Security PIN.
- **Device Ledger Vault (Offline Safety Copy)**: `mobile/services/ledgerVault.ts` preserves cached ledgers before network sync can overwrite them, enabling offline CSV/JSON export straight from the login screen and post-login reconciliation (`mobile/utils/ledgerReconcile.ts`).
- **Theme Studio &amp; Cloud Appearance Sync**: Modular `Colors`, `Typography`, and `Atmosphere` tabs with 12 curated palettes, custom `.ttf`/`.otf` font uploads, dynamic wallpaper palette extraction, and cloud sync across web and mobile.
- **Floating Calculator &amp; FX Converter**: Draggable calculator with quick bill splits (`1x`–`÷5`), modal amount injection, and 24-hour cached FX conversion (`open.er-api.com`).
- **Smart Receipt OCR &amp; Bank SMS Parser**: Snap receipts or paste bank SMS alerts directly in the Add tab for automatic amount, date, merchant, and ML category extraction.

### Touch Gestures

| Gesture | Surface | Action | Haptic |
|---|---|---|---|
| **Swipe Right** (`dx > +70px`) | Ledger Row | Quick Edit with pre-populated form | `Light` impact |
| **Swipe Left** (`dx < -70px`) | Ledger Row | Quick Delete confirmation | `Warning` |
| **Single Tap** | Ledger Row | 4-way action sheet (Split / Link Loan / Edit / Delete) | `Light` impact |
| **Horizontal Pan** | Stream Tabs | Cycle All Activity ↔ Outflows ↔ Inflows | Smooth glide |
| **Press & Drag** | Floating Calculator | Reposition anywhere on screen | Continuous |
| **Eye Tap / Pull Down** | Header / Any View | Stealth Privacy Mode / Bypass cache & sync | `Light` / System |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Keyboard, Mouse & Custom Cursor UX

Both the Web Command Studio and the Expo Desktop/Web build support full keyboard-first and wired/wireless mouse workflows:

| Input / Shortcut | Scope | Action |
|---|---|---|
| <kbd>Ctrl</kbd> / <kbd>Cmd</kbd> + <kbd>K</kbd> | Global | Open Executive Command Palette |
| <kbd>Alt</kbd> + <kbd>C</kbd> | Global | Toggle draggable Quick Calculator & Bill Splitter |
| <kbd>Alt</kbd> + <kbd>S</kbd> | Global | Toggle Stealth Privacy Mode (`••••••` value masking) |
| <kbd>Alt</kbd> + <kbd>T</kbd> | Global | Open Theme & Appearance Studio |
| <kbd>Alt</kbd> + <kbd>V</kbd> | Web Dashboard | Toggle 3D Spatial Inspect Mode |
| <kbd>/</kbd> | Dashboard | Focus ledger search filter |
| <kbd>←</kbd> / <kbd>→</kbd> | Date Inputs | Jump across DD / MM / YYYY segments (auto zero-padding) |
| <kbd>Escape</kbd> | Global | Dismiss active modal, context menu, or command palette |
| **Right-Click / Middle-Click / Wheel** | Desktop & Web | Context menus on rows/cards, quick actions, and smooth horizontal/vertical scroll navigation |
| **Custom Mouse Cursors** | Theme Studio | Switch between built-in bespoke pointer packs or **upload your own custom cursor image** with hotspot/size control |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Machine Learning Fleet

<img src="docs/images/animated-ml-loop.svg" alt="Continuous Weekly ML Retraining Loop (cron 0 2 * * 0): Capture → Verify → Retrain → Quality Gate → Atomic Hot-Reload" width="100%" />

<br/>

The **Python 3.14** FastAPI microservice (`ml/src/expense_ml/api/main.py`) runs loopback-isolated behind Spring Boot on `:8000`:

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/health` | Service health, active model metadata, and loaded classes |
| `GET` | `/api/v1/logs` | Internal retraining/inference logs (token-gated) |
| `POST` | `/api/v1/reload` | Atomic in-memory weight hot-reload (token-gated) |
| `POST` | `/api/v1/classify` | Category classification (dual-engine TF-IDF / Transformer) |
| `POST` | `/api/v1/analyze` | Combined categorization + merchant + duplicate + anomaly pipeline |
| `POST` | `/api/v1/merchants/match` | Fuzzy merchant normalization & retrieval |
| `POST` | `/api/v1/duplicates/check` | Temporal & amount proximity duplicate detection |
| `POST` | `/api/v1/anomalies/score` | Unsupervised Isolation Forest outlier scoring |
| `POST` | `/api/v1/forecast/spending` | Multi-day cash-flow trajectory forecasting |

### Reference Benchmarks ([docs/ml-architecture.md](docs/ml-architecture.md))

| Model Architecture | Role | Reference Metric |
|---|---|---|
| **Dual-Gram TF-IDF + Logistic (SAGA)** | Primary real-time categorizer | `94.8%` val accuracy • `0.932` Macro F1 |
| **DistilBERT Sequence Classifier** | Optional deep semantic fallback (`EXPENSE_ML_NO_TRANSFORMER=0`) | `97.6%` val accuracy • `0.968` Macro F1 |
| **Cosine Merchant Similarity Index** | Merchant normalization | `99.1%` Top-1 retrieval accuracy |
| **Isolation Forest Anomaly Scorer** | Outlier spend detection | Unsupervised anomaly scoring |
| **Spending Forecaster** | 7–30 day spend projection | Powers Actionable Insights & AI suite |

- **Automated Weekly Loop**: Runs Sundays at `02:00 UTC` (`0 2 * * 0`) via `AdminMlGovernanceServiceImpl` once `500` eligible labeled corrections accumulate (`EXPENSE_ML_FEEDBACK_THRESHOLD`), or on demand via PIN-gated `POST /api/admin/ml/retrain/trigger`.
- **Promotion Gate**: Candidates must satisfy accuracy, Macro F1, country slice, and India holdout thresholds and must not regress production accuracy or degrade Macro F1 by more than `0.005`.

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## REST API Surface

Full endpoint payloads and schemas live in [docs/api-specification.md](docs/api-specification.md) and Swagger UI (`/swagger-ui.html`). All **22 `@RestController` controllers** are continuously verified by `ArchitectureAndDocsTest` for `@Tag`, `@Operation`, and non-duplicate `@ApiResponse` annotations.

| Domain | Controllers | Key Responsibilities |
|---|---|---|
| **Auth & Identity** | `AuthController`, `WebAuthnController`, `PasskeyRecoveryController`, `UserController` | Sign-up/in, Google OAuth config, multi-passkey FIDO2, recovery PIN, profile/appearance/wallpaper sync |
| **Expenses & Categories** | `ExpenseController`, `ExpenseTransferController`, `RecurringExpenseController`, `CategoryController` | CRUD, transfers, recurring schedules, semantic category deduplication |
| **Income, Loans & Goals** | `IncomeController`, `IncomeTransferController`, `LoanAdjustmentController`, `SavingsGoalController` | Income streams (`SALARY`, `OTHER`, `REIMBURSEMENT`, `CUSTODY`), loans, savings vaults |
| **Budgets & Alerts** | `BudgetController`, `NotificationController` | Monthly envelopes, burn velocity, digests, update alerts |
| **Reports & Exports** | `ReportController`, `RangeReportController` | Executive & range exports (`.xlsx`, `.pdf`, `.html`, `.csv`, `.json`) and imports |
| **AI & Receipt OCR** | `MlInferenceController`, `MlFeedbackController`, `ReceiptOcrController` | Classification, edit-time AI, anomaly/forecast proxies, feedback loop, server Tesseract OCR |
| **Admin, Health & Sync** | `AdminController`, `HealthController`, `SyncController` | RBAC governance, metrics, retraining trigger/logs, DB failover status, snapshot sync |
| **HTML / Error MVC (`3`)** | `LiteWebController`, `HomeController`, `BrowserErrorPageController` | Zero-JS `/lite` app, root redirects, themed error worlds |

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/development/swagger.png">
  <img src="docs/images/development/swagger.png" alt="OpenAPI Swagger UI Interface" width="100%" />
</picture>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Production Documentation

Full production engineering guides and API contracts live under [`docs/`](docs/README.md):

| Guide | Coverage |
| --- | --- |
| [Documentation Hub](docs/README.md) | Master index of all architecture specs, runbooks, and cross-language doc standards. |
| [Developer Guide](docs/developer-guide.md) | Local setup, env vars, test suites, `curl` examples, and Javadoc / JSDoc / TSDoc / Python docstring templates. |
| [Backend Architecture](docs/backend-architecture.md) | Java 27 + Spring Boot 4 modular domain architecture, security, rate limiting, and failover. |
| [Frontend Architecture](docs/frontend-architecture.md) | Zero-build ES6+ module layering, CSS tokens, `HttpClient`, `EventBus`, and Three.js WebGL scenes. |
| [Mobile &amp; Adaptive Desktop Architecture](docs/mobile-architecture.md) | Expo Router, Material 3 `useWindowSizeClass` breakpoints, offline vault, and TSX examples. |
| [ML Architecture &amp; MLOps](docs/ml-architecture.md) | FastAPI microservice, hybrid TF-IDF + DistilBERT pipeline, anomaly detection, and retraining. |
| [REST API Specification](docs/api-specification.md) | Complete HTTP contract, auth flows, schemas, and error responses. |

## Repository Layout

| Directory | Responsibility | Stack & Highlights |
|---|---|---|
| `src/main/java/` | Core REST API, security, reporting, resilience | **Java 27** (ZGC, Virtual Threads, `record`, `Clock` injection), **Spring Boot 4.2.1**, **Apache POI 6.0.0**, **OpenPDF 4.0.0**, **JJWT 0.13.0**, **WebAuthn 2.10.1**. Zero module cycles enforced in CI. |
| `frontend/` | Web Command Studio | Zero-build HTML/CSS/JS, **8** feature plugins, **14** components, **14** UI primitives, **11** spatial WebGL modules, `esbuild` & `minify-frontend.mjs --strict`. |
| `mobile/` | Native Android, iOS & Desktop Web | **Expo SDK 58**, **RN 0.88**, **React 19.3**, **TS 6 strict**, local Kotlin/Java `notification-capture` module, custom cursor & keyboard/mouse layer, Jest suite. |
| `ml/` | Dual-engine ML & retraining pipeline | **Python 3.14**, **FastAPI**, **scikit-learn**, **pandas**, **PyTorch/Transformers**, **Astral uv**. |
| `docker/` | Unified container orchestration | Multi-stage OCI image (Temurin 27 JRE + Python 3.14 + Nginx + Supervisord). |
| `e2e/` | Browser regression automation | Playwright `1.65.1` + TypeScript (`npm run typecheck`, desktop + Pixel 7 mobile regression suites). |
| `docs/` | Engineering documentation & visuals | [API spec](docs/api-specification.md), [Backend architecture](docs/backend-architecture.md), [ML architecture](docs/ml-architecture.md), [Fallback sync](docs/fallback-sync.md), [Notifications](docs/notifications.md), [Modernization report](docs/modernization-report.md). |
| `scripts/` | Developer & CI automation | `run-all-tests.sh`, `adoption-audit.py`, `recover_hf_snapshot.py`. |

> See [AGENTS.md](AGENTS.md) for version baselines, coding standards, and deprecated-API policies.

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Quick Start

<details open>
<summary><b>1. Backend API + Zero-JS <code>/lite</code> (Java 27 / Spring Boot 4.2.1)</b></summary>
<br/>

```bash
git clone https://github.com/Yoge-2004/expense-tracker.git
cd expense-tracker

# Dev mode with in-memory H2 (also serves http://localhost:8080/lite)
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
```
</details>

<details open>
<summary><b>2. Web Command Studio (Zero-Build Frontend)</b></summary>
<br/>

```bash
python3 -m http.server 5500 --directory frontend
# Open http://localhost:5500
```
</details>

<details>
<summary><b>3. Mobile &amp; Desktop Companion (Expo SDK 58)</b></summary>
<br/>

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://localhost:8080/api npx expo start
# Press a (Android), i (iOS), or w (Web on :8081)
```
</details>

<details>
<summary><b>4. Python 3.14 ML Microservice (Optional Standalone)</b></summary>
<br/>

```bash
cd ml
uv sync --extra serve
uv run uvicorn expense_ml.api.main:app --host 127.0.0.1 --port 8000
```
</details>

<details>
<summary><b>5. Multi-Stage Docker Container (Gateway Port 7860)</b></summary>
<br/>

```bash
./mvnw clean package -DskipTests
docker build -t expense-tracker-prod .
docker run --rm -p 7860:7860 \
  -e SPRING_DATASOURCE_URL="jdbc:h2:mem:expensetrackerdb" \
  -e JWT_SECRET="replace-with-256-bit-secret" \
  expense-tracker-prod
```
</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Testing & Quality Gates

Every push to `main` is verified across backend, mobile, ML, web bundling, and browser regressions:

| Suite | Tooling | Scope | Command |
|---|---|---|---|
| **Backend + BDD + Coverage** | JUnit 6.1.3 + Cucumber 8.1.0 + JaCoCo 0.8.16 | **1,036+ tests** (`56` Cucumber scenarios / `461` steps; `68%` line / `48%` branch gate) | `./mvnw -B clean test -Pcoverage-gate` |
| **Mobile Unit & Theme Tokens** | Jest + RNTL + TypeScript 6 strict | **371 tests** (`43` suites; `0` TS/lint errors) | `cd mobile && npm run ts:check && npm test` |
| **Python ML Fleet** | Pytest + Ruff (`11` rule groups) | **81 tests** (`0` lint errors) | `cd ml && uv run ruff check src tests jobs --select E9,F,B,I,UP,SIM,C4,PIE,RET,PERF,PLR0915 && uv run pytest` |
| **Web Build & Minify** | `build-css.mjs`, `esbuild`, `minify-frontend.mjs --strict` | Zero-error CSS/JS bundle & minification check | See `.github/workflows/ci.yml` |
| **Playwright E2E Regressions** | Playwright `1.65.1` + TypeScript `7.0.2` | Desktop + Pixel 7 mobile UI, WebAuthn, and `/lite` specs | `cd e2e && npm run typecheck && npx playwright test tests/critical-ui-regressions.spec.ts --project=chromium` |
| **Architecture & Docs Fitness** | `ArchitectureAndDocsTest` + Qodana | `0` module cycles, `100%` Javadoc/OpenAPI, Java 27 idiom gate | Included in `./mvnw test` |

```bash
# Unified local test runner
./scripts/run-all-tests.sh
./scripts/run-all-tests.sh --backend --mobile-unit
./scripts/run-all-tests.sh --install-deps --all
```

<details>
<summary><b>GitHub Actions Workflows (8) &amp; Deployment Snapshots</b></summary>
<br/>

| Workflow | Purpose |
|---|---|
| `ci.yml` | Backend tests + coverage gate, web CSS/minify/bundle checks, mobile `ts:check` + Jest, Playwright, repo hygiene. |
| `ml-validation.yml` | Python 3.14 Ruff gate (11 rule groups) + `pytest`. |
| `web-regression-e2e.yml` | Playwright browser & Pixel 7 mobile UI regression verification. |
| `android-apk.yml` | Manual EAS APK build & GitHub Release publish (enforces version bump & `RELEASE_NOTES.md` entry). |
| `deploy-backend-hf.yml` | Builds JAR and deploys to `Yoge-2004/expense-tracker-backend` Hugging Face Space. |
| `hf-snapshot-recovery.yml` | Runs `scripts/recover_hf_snapshot.py` (`list`, `health`, `pause`, `restore-oid`, `cleanup`, `resume`). |
| `qodana_code_quality.yml` | Static analysis via JetBrains Qodana. |
| `ui-screenshots.yml` | Automated visual UI screenshot capture. |

<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/deployment/production.png">
  <img src="docs/images/deployment/production.png" alt="Production Deployment Topology" width="100%" />
</picture>
<br/><br/>
<p align="center">
  <img src="docs/images/deployment/docker.png" width="600" alt="Docker Container Deployment" /><br/><br/>
  <img src="docs/images/deployment/huggingface.png" width="600" alt="Hugging Face Spaces Deployment" /><br/><br/>
  <img src="docs/images/development/tests.png" width="600" alt="Test Execution Terminal" /><br/><br/>
  <img src="docs/images/development/ci.png" width="600" alt="Continuous Integration Pipeline" />
</p>
</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Environment Variables

<details>
<summary><b>Expand Environment Variables Reference</b></summary>
<br/>

| Variable | Scope | Purpose | Default / Example |
|---|---|---|---|
| `SPRING_DATASOURCE_URL` | Backend | Primary JDBC URL (Neon PostgreSQL) | `jdbc:postgresql://<host>/neondb` |
| `SPRING_DATASOURCE_USERNAME` / `_PASSWORD` | Backend | Database credentials (secret store) | Configured in Space secrets |
| `JWT_SECRET` | Backend | Session/JWT signing secret (required outside `dev`) | High-entropy 256-bit secret |
| `GOOGLE_OAUTH_CLIENT_ID` | Backend | Google OAuth Web Client ID exposed via `/api/auth/config` | `*.apps.googleusercontent.com` |
| `CORS_ALLOWED_ORIGINS` | Backend | Allowed browser origins (comma-separated) | `http://localhost:5500,https://<site>.netlify.app` |
| `HF_TOKEN` | Sync / ML | Hugging Face write token for deploy & encrypted snapshots | Space + GitHub secret |
| `DB_BACKUP_KEY` | Recovery | AES-256-GCM key for SQLite snapshots (do not rotate casually) | Space secret |
| `HF_SPACE_REPO` / `HF_REPO_TYPE` / `HF_DB_PATH` | Recovery | Snapshot repo (`space` or `dataset`) and file path | `Yoge-2004/expense-tracker-backend` |
| `hf.db.max-shrink-percent` | Recovery | Blocks backup commit if row count shrinks > this % (min 50 rows) | `30` |
| `hf.db.backup-cron` | Recovery | Scheduled encrypted snapshot backup cron | `0 0 * * * *` |
| `app.sync.secret-key` | Sync | Token authorizing `/api/sync/*` calls | Space secret |
| `SYNC_LOOPBACK_BYPASS_ENABLED` | Sync | Local-only loopback bypass — keep `false` behind proxies | `false` |
| `app.trusted-proxy.enabled` / `.cidrs` / `.hops` | Security | Honour `X-Forwarded-For` strictly from trusted proxies | `false` / loopback / `0` |
| `ADMIN_EMAIL` | Backend | Bootstrap admin identity | Configured in secret store |
| `NOTIFICATIONS_ENABLED`, `NOTIFICATIONS_ZONE` | Notifications | Scheduler switch and IANA timezone | `Asia/Kolkata` |
| `EXPENSE_ML_FEEDBACK_THRESHOLD` | ML | Eligible feedback rows required before weekly retrain | `500` |
| `EXPENSE_ML_NO_TRANSFORMER` | ML | Skip DistilBERT for free CPU retraining | `true` |
| `EXPENSE_ML_FORCE_RETRAIN` | ML | Override feedback threshold for manual run | `0` |
| `MODEL_ID` / `MODEL_TYPE` | ML | HF model repo ID and engine (`tfidf` or `transformer`) | `Yoge-2004/expense-intelligence-model` |

</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Operations & Runbook

This repository is **public** — never commit tokens, credentials, or `.env` files. All secrets live exclusively in GitHub and Hugging Face secret stores.

| Topic | Operational Notes |
|---|---|
| **Production Space** | Single Docker Space (`Yoge-2004/expense-tracker-backend`): Nginx `:7860` fronts Spring Boot `:8080` and FastAPI `:8000` (both loopback-isolated). Actuator exposes `health`, `info`, and `metrics` (details auth-gated). |
| **Deploy Side Effects** | `deploy-backend-hf.yml` compacts Space git history (`super_squash_history`) and restarts the container. Snapshot backup commits to the Space repo also trigger a rebuild/restart. |
| **Neon Failover & Snapshot** | On Neon outage, `/api/health` reports `databaseMode: FALLBACK` backed by H2 restored from `database/expense_tracker.sqlite.enc`; writes merge back on recovery ([docs/fallback-sync.md](docs/fallback-sync.md)). Backups refuse > `30%` row shrinkage unless admin-forced. |
| **Upload Limits** | Nginx `client_max_body_size 60m` matches Spring (`50 MB` file / `60 MB` request) so receipt photos, avatars, imports, and wallpaper themes never fail silently. |
| **Android Releases** | `android-apk.yml` fails fast if `mobile/app.json` version already exists on GitHub Releases or lacks a `RELEASE_NOTES.md` entry. Bump `expo.version`, `android.versionCode`, and `ios.buildNumber` together. |
| **Receipt OCR Limits** | Server Tesseract runs single-threaded (`OMP_THREAD_LIMIT=1`), 3 × 15 s attempts; text payloads capped at `20,000` chars; mobile resizes photos to ≤ 1600 px JPEG before upload. |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## Releases & License

- **Latest Release**: [**v1.3.0 — Android Build 19 / iOS Build 15**](https://github.com/Yoge-2004/expense-tracker/releases/latest)
- **Changelog**: [RELEASE_NOTES.md](RELEASE_NOTES.md)
- **API Specification**: [docs/api-specification.md](docs/api-specification.md)
- **Engineering Policy**: [AGENTS.md](AGENTS.md)

<div align="center">
  <br/>
  <sub>Engineered by <a href="https://github.com/Yoge-2004">Yoge-2004</a> • Licensed under <a href="LICENSE">Apache License 2.0</a></sub>
</div>
