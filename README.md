<div align="center">

<!-- Self-contained animated hero banner (no external typing-SVG dependency) -->
<img src="docs/images/animated-hero.svg" alt="ExpenseTracker PRO — Spatial 3D Wealth Cockpit, Dual-Engine ML, Native Background Capture & Zero-Trust Security" width="100%" />

<br/><br/>

<!-- Status & Stack Badges -->
<p align="center">
  <a href="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ci.yml"><img src="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI Status" /></a>
  <a href="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ml-validation.yml"><img src="https://github.com/Yoge-2004/expense-tracker/actions/workflows/ml-validation.yml/badge.svg?branch=main" alt="ML Validation" /></a>
  <a href="https://github.com/Yoge-2004/expense-tracker/releases/latest"><img src="https://img.shields.io/badge/Release-v1.1.1_(Build_17)-D4AF37?style=flat-square&logo=github" alt="Latest Release v1.1.1" /></a>
  <a href="https://yoge-2004-expense-tracker-backend.hf.space/api/health"><img src="https://img.shields.io/badge/Space-Hugging_Face_Docker-FFD21E?style=flat-square&logo=huggingface&logoColor=111827" alt="Hugging Face Space" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-5C9EAD?style=flat-square" alt="Apache 2.0 License" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Java-27_(ZGC_%2B_Virtual_Threads)-ED8B00?style=flat-square&logo=openjdk&logoColor=white" alt="Java 27" />
  <img src="https://img.shields.io/badge/Spring_Boot-4.2.0-6DB33F?style=flat-square&logo=springboot&logoColor=white" alt="Spring Boot 4.2.0" />
  <img src="https://img.shields.io/badge/Python-3.14_(FastAPI)-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.14" />
  <img src="https://img.shields.io/badge/Expo_SDK-58_(RN_0.88.2)-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/Apache_POI-6.0.0-D22128?style=flat-square" alt="Apache POI 6.0.0" />
  <img src="https://img.shields.io/badge/OpenPDF-4.0.0-E11D48?style=flat-square" alt="OpenPDF 4.0.0" />
  <img src="https://img.shields.io/badge/Automated_Tests-1%2C488%2B_Passing-10B981?style=flat-square" alt="1,488+ Automated Tests Passing" />
</p>

<!-- Quick Navigation -->
<p align="center">
  <a href="#-whats-new-in-v111--recent-architecture"><b>What's New</b></a> •
  <a href="#-system-architecture"><b>Architecture</b></a> •
  <a href="#-feature-portfolio"><b>Features</b></a> •
  <a href="#-mobile-companion-suite"><b>Mobile</b></a> •
  <a href="#-machine-learning-fleet"><b>ML Fleet</b></a> •
  <a href="#-rest-api-surface"><b>API</b></a> •
  <a href="#-quick-start"><b>Quick Start</b></a> •
  <a href="#-testing--quality-gates"><b>Tests</b></a> •
  <a href="#-operations--runbook"><b>Operations</b></a>
</p>

<!-- Live Animated Metrics Strip -->
<img src="docs/images/animated-metrics.svg" alt="Verified Platform Metrics: 1,036 Backend + BDD tests, 371 Mobile Jest tests, 81 ML Pytest tests, 22 REST Controllers, Release v1.1.1" width="100%" />

</div>

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/hero-dashboard.png">
  <img src="docs/images/website/hero-dashboard.png" alt="ExpenseTracker PRO Spatial 3D Wealth Command Studio" width="100%" />
</picture>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## ✨ What's New in v1.1.1 & Recent Architecture

A production-grade personal finance platform spanning a **Spatial 3D Web Command Studio**, a **zero-JS `/lite` server-rendered app**, a **React Native / Expo mobile companion**, a **Spring Boot 4.2 / Java 27 core API**, and a **FastAPI Python 3.14 ML microservice** — all backed by **Neon PostgreSQL** with **AES-256-GCM SQLite failover**.

| Highlight | Surface | What Changed |
|---|---|---|
| **Spatial 3D WebGL Vault** | Web | Three.js Allocation Ring, 3D Cashflow Pillars, Liquid Vault, Spatial Inspect Mode (<kbd>Alt</kbd>+<kbd>V</kbd>), and 6 interactive 3D error worlds. |
| **Plug-and-Play Feature Plugins** | Web | Dashboard decomposed into **8 feature plugins** (`ai-insights`, `expense-ai`, `import-template`, `notifications`, `planning-crud`, `profile-security`, `reports`, `subscriptions-categories`), cutting `dashboard-page.js` down to **734 lines**. |
| **Preview-First OOXML Excel** | Web + API | Real Excel workbook preview rendering cell styles, merges, and sheet relationships via `workbook.xml.rels`, alongside PDF, HTML, CSV, and JSON exports. |
| **Zero-JS `/lite` Web App** | Backend | `LiteWebController` serves feature phones and retro browsers with pure server-rendered HTML, safe CSV exports, brute-force lockouts, and full custody/reimbursement math. |
| **Custody Income & Reimbursements** | All | New `CUSTODY` (Safekeeping / Non-Accountable) income kind stays logged and badged while excluded from monthly/total inflows and outflows. Reimbursement offsets stay aligned across budgets, insights, and exports. |
| **Closed-App SMS/UPI Capture** | Android | Native `TransactionListenerService` + `BackgroundTransactionSync` parses and records bank/UPI notifications **even while the app is closed**, with flood guards, merchant cleanup, restricted-settings guidance, and an iPhone Shortcuts guide. |
| **Automatic Daemon APK Updater** | Android | Resumable background downloads with live speed & ETA, notification **Install** action, unknown-apps onboarding, `https`-only redirect guards, and release-version collision checks. |
| **Auth & Security Suite** | All | **Keep me logged in**, **multi-passkey** WebAuthn FIDO2, **Google Sign-In** (`GET /api/auth/config`), `HttpOnly` `ET_SESSION` + HMAC CSRF double-submit cookies, step-up Admin PIN, bounded rate limiting, and PII email masking. |
| **Smart Categories & Edit-Time AI** | All | Cross-platform category deduplication (exact + semantic) and AI categorization when **editing** existing expenses, not just creating them. |
| **Theme Studio & Cloud Sync** | Mobile + Web | Modular `ThemeStudioModal` (`Typography`, `Atmosphere`, `Colors` tabs) with dynamic palette extraction, cloud-synced wallpapers/themes, `100dvh` mobile web fallbacks, and GFM Markdown in-app changelog rendering. |
| **Weekly ML Loop & Fitness Gates** | ML + CI | Weekly retraining cron (`0 2 * * 0`), `ArchitectureAndDocsTest` (0 module cycles, 100% OpenAPI coverage, design-idiom rules), JaCoCo `coverage-gate`, and **11 Ruff rule groups** in CI. |
| **Segregated Date Inputs & UX** | Web | Keyboard-navigable DD/MM/YYYY date fields with auto zero-padding, fixed Cash Runway / Weekend Spend Rhythm analytics, natural randomized reminders, and logging streaks. |

<details>
<summary><b>📑 Table of Contents</b></summary>

1. [Platform Surfaces](#-platform-surfaces)
2. [System Architecture](#-system-architecture)
3. [Feature Portfolio](#-feature-portfolio)
4. [Mobile Companion Suite](#-mobile-companion-suite)
5. [Keyboard & Desktop Accelerators](#-keyboard--desktop-accelerators)
6. [Machine Learning Fleet](#-machine-learning-fleet)
7. [REST API Surface](#-rest-api-surface)
8. [Repository Layout & Engineering Principles](#-repository-layout--engineering-principles)
9. [Quick Start](#-quick-start)
10. [Deployment & DevOps](#-deployment--devops)
11. [Testing & Quality Gates](#-testing--quality-gates)
12. [Environment Variables](#-environment-variables)
13. [Operations & Runbook](#-operations--runbook)
14. [Releases & License](#-releases--license)

</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🌐 Platform Surfaces

| Surface | Path | Runtime | Best For |
|---|---|---|---|
| **Web Command Studio** | `frontend/` | Zero-build HTML/CSS/JS + WebGL (classic `<script>` tags, ES-module-ready plugins) | Desktop, tablet, and modern mobile browsers; 3D WebGL vault, OOXML previews, WebAssembly OCR. |
| **Zero-JS `/lite` Web App** | `LiteWebController` (`/lite`) | Spring MVC server-rendered HTML | Feature phones, ultra-low-bandwidth links, retro/JS-disabled browsers. |
| **Mobile Companion** | `mobile/` | Expo SDK 58 • React Native 0.88.2 • React 19.3 • TS ~6.0 strict | Android (APK with closed-app capture & daemon updater) and iOS (Shortcuts guide, Face ID, TestFlight). |
| **Legacy Web Archive** | `frontend-legacy/` | Preserved static HTML/JS archive | Historical fallback reference (e.g., `legacy-mobile.html`); not primary target for new features. |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/platform-overview.png">
  <img src="docs/images/website/platform-overview.png" alt="ExpenseTracker PRO Cross-Platform Overview" width="100%" />
</picture>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🏗️ System Architecture

<img src="docs/images/animated-architecture.svg" alt="Live Distributed Architecture: Web Command Studio, /lite, and Mobile Native App → Nginx :7860 → Spring Boot 4.2 + Java 27 (:8080) & Python 3.14 FastAPI (:8000) → Neon PostgreSQL, H2 + AES-256-GCM SQLite Backup, and Hugging Face Hub" width="100%" />

<br/>

```mermaid
flowchart TB
    subgraph Clients["Client Surfaces"]
        Web["Web Command Studio (frontend/)<br/>Three.js • 8 Plugins • Tesseract.js"]
        Lite["Zero-JS /lite (Spring MVC)<br/>Feature Phones • Safe CSV"]
        Mob["Mobile Native (mobile/)<br/>Expo 58 • RN 0.88.2 • Android/iOS"]
    end

    subgraph Space["Hugging Face Docker Space (Public Gateway :7860)"]
        Nginx["Nginx Reverse Proxy (:7860)<br/>60 MB upload cap • gzip • loopback isolation"]
        API["Spring Boot 4.2.0 / Java 27 (:8080)<br/>Virtual Threads • ZGC • 22 REST Controllers • POI 6 / OpenPDF 4"]
        ML["FastAPI ML Fleet / Python 3.14 (:8000)<br/>TF-IDF • DistilBERT • Isolation Forest • Forecast"]
        Nginx --> API
        API <-->|"127.0.0.1 + internal token"| ML
    end

    subgraph Storage["Persistence & Model Registry"]
        Neon["Neon PostgreSQL 42.7.15<br/>Primary ACID Cluster"]
        Fallback["Emergency H2 + SQLite Backup<br/>AES-256-GCM encrypted snapshot"]
        HFHub["Hugging Face Hub<br/>Versioned ML Registry (production)"]
    end

    Web & Lite & Mob --> Nginx
    API --> Neon
    API -.->|"Failover & merge-back"| Fallback
    ML <--> HFHub
    API -.->|"Encrypted snapshot sync"| HFHub
```

<details>
<summary><b>🗄️ View Static Architecture & Data-Sync Diagrams</b></summary>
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

## 💎 Feature Portfolio

### 1. Spatial 3D WebGL Vault & Modular Command Studio
- **Interactive 3D Visualizations**: Three.js Allocation Ring, 3D Cashflow Pillars, and Liquid Vault with click-to-drill-down filtering, Spatial Inspect Mode (<kbd>Alt</kbd>+<kbd>V</kbd>), and 6 themed 3D error worlds (`400`, `403`, `404`, `500`, `502`, `503`).
- **Smart Pulse & 12-Week Activity Mosaic**: Natural-language quick-add, daily burn estimate, spike inspection, responsive desktop/mobile mosaic grid, and What-If spending simulator.
- **Workspace Customizer & Perf Guard**: Toggle and reorder dashboard panels; `perf-guard.js` selects **full** or **lite** visual mode automatically (honoring `prefers-reduced-motion` and keeping animations GPU-composited).
- **8 Plug-and-Play Feature Plugins**: Cleanly decoupled scripts in `frontend/js/features/` so new features plug in without bloating `dashboard-page.js`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/dashboard.png">
  <img src="docs/images/website/dashboard.png" alt="Dashboard Command Studio" width="100%" />
</picture>

<details>
<summary><b>📸 View Unified Ledger & Responsive Layouts</b></summary>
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

---

### 2. Inflow Governance, `CUSTODY` Safekeeping & Reimbursements
- **First-Class Income Streams**: Track salary, freelance, dividends, rentals, and recurring inflows with separate outflow/inflow ledger filters and net cash-flow velocity ratios.
- **`CUSTODY` (Safekeeping / Non-Accountable)**: Log money held for friends or family with an explicit badge while excluding it from both Monthly/Total Inflows and Outflows (web, `/lite`, mobile, and reports).
- **Reimbursement Offsets**: Loan adjustments and reimbursements offset effective budget spend consistently across budgets, insights, `/lite`, and exports.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/income.png">
  <img src="docs/images/website/income.png" alt="Income Streams Dashboard" width="100%" />
</picture>

<details>
<summary><b>🔍 View Inflow Stream Detail Breakdown</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/income-detail.png">
  <img src="docs/images/website/income-detail.png" alt="Income Stream Detail and Breakdown" width="100%" />
</picture>
</details>

---

### 3. Dual-Mode Receipt OCR & Multi-Tax Matrix
- **Web**: Tesseract.js runs locally in the browser via WebAssembly (private by default) with Canvas contrast/sharpening filters and interactive tax pills (`Base`, `CGST`, `SGST`, `IGST`, `VAT`, `Tips`, `Discounts`), falling back to `POST /api/expenses/ocr` if needed.
- **Mobile**: Always uploads to `POST /api/expenses/ocr` after resizing images to at most 1600 px JPEG (EXIF-rotated, 60 s timeout). Server Tesseract runs single-threaded (`OMP_THREAD_LIMIT=1`, up to 3 × 15 s attempts). Failures always surface specific error messages — never fabricated sample receipts.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/add-expense.png">
  <img src="docs/images/website/add-expense.png" alt="Multi-Tax Receipt OCR Scanner Interface" width="100%" />
</picture>

---

### 4. Preview-First Exports & Power BI-Grade Excel Workbooks
- **Real OOXML Browser Previews**: Excel export previews render actual cell styles, merges, and sheet mappings resolved via `workbook.xml.rels` — no mismatched expense/income sheets.
- **Apache POI 6.0.0 `.xlsx` Workbooks**: Executive Summary KPIs, Expense Ledger, Income Ledger, Category Breakdown with `SUMIF` formulas, and Budget Variance sheets.
- **OpenPDF 4.0.0 Statements, HTML, CSV & JSON**: Vector PDFs with audit summaries, safe formula-neutralized CSVs, and portable JSON / encrypted SQLite snapshots.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/reports.png">
  <img src="docs/images/website/reports.png" alt="Executive Reporting and Analytics Engine" width="100%" />
</picture>

<details>
<summary><b>🔍 View Data Hub & Report Export Center</b></summary>
<br/>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/website/report-exports.png">
  <img src="docs/images/website/report-exports.png" alt="Report Exports & Data Hub" width="100%" />
</picture>
</details>

---

### 5. Budgets, Recurring Commitments & Savings Goals
- **Budget Envelopes & Burn Alerts**: Category caps with 80% / 90% / 100% warnings, Safe-to-Spend allowance, corrected Cash Runway, and Weekend Spend Rhythm insights.
- **Recurring Engine**: Daily midnight (`00:00`, `Asia/Kolkata`) processing for recurring expenses, incomes, and savings contributions — synced immediately into totals and charts.
- **Savings Vault**: Goal milestones, incremental contributions, and projected completion timelines backed strictly by PostgreSQL/H2 records.

<details>
<summary><b>🎯 View Budgets, Recurring & Savings Galleries</b></summary>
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

---

### 6. Zero-Trust Security & Authentication
- **Session Model**: `HttpOnly` `ET_SESSION` cookie + HMAC CSRF double-submit token for browsers; **JJWT 0.13.0** Bearer tokens for native mobile; optional **Keep me logged in** for trusted devices.
- **Multi-Passkey WebAuthn / FIDO2**: Register and manage multiple biometric/hardware passkeys per account with replay-proof challenges.
- **Google Sign-In**: Server-supplied client config (`GET /api/auth/config`) with backend ID-token audience verification and styled fallback button.
- **RBAC & Step-Up PIN**: Distinct `USER`, `ADMIN`, and `SUPER_ADMIN` privileges; 6-digit step-up PIN for destructive exports, role edits, and manual ML retraining triggers.
- **Hardening**: Memory-bounded rate limiting, trusted-proxy `X-Forwarded-For` validation, PII email masking, `rw-------` temp SQLite snapshot permissions, HTML-report XSS sanitization, and `https`-only APK redirect validation.

<details>
<summary><b>🔐 View Sign-In & Registration Surfaces</b></summary>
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

---

### 7. Appearance, Ergonomics & Productivity
- **12 Luxury Atmosphere Palettes + Wallpaper Sync**: Dynamic multi-hue palette extraction, blur/opacity controls, and font switching synced across web and mobile via the backend appearance API.
- **Segregated Keyboard Date Inputs**: Separate DD / MM / YYYY numeric segments with automatic zero-padding and desktop arrow-key traversal.
- **Floating Calculator & FX Converter**: Quick bill splits (`1x`–`÷5`), modal injection, and 24-hour cached FX conversion (`open.er-api.com`).
- **Stealth Privacy Mode & Natural Reminders**: One-key value masking (`••••••`), randomized natural check-in copy, and habit-building logging streaks.

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 📱 Mobile Companion Suite

Built on **Expo SDK 58**, **Expo Router ~58.0**, **React Native 0.88.2**, **React 19.3.0**, and **TypeScript ~6.0 (strict)**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/mobile/app-collage.png">
  <img src="docs/images/mobile/app-collage.png" alt="ExpenseTracker PRO Mobile App Collage" width="100%" />
</picture>

<details>
<summary><b>📱 View Individual Mobile Screens</b></summary>
<br/>
<p align="center">
  <img src="docs/images/mobile/auth.png" width="320" alt="Mobile Auth" />
  <img src="docs/images/mobile/dashboard.png" width="320" alt="Mobile Dashboard" />
  <img src="docs/images/mobile/add-expense.png" width="320" alt="Mobile Add Expense" />
  <img src="docs/images/mobile/planning.png" width="320" alt="Mobile Planning" />
  <img src="docs/images/mobile/navigation.png" width="320" alt="Mobile Navigation" />
  <br/><br/>
  <img src="docs/images/mobile/landscape.png" width="720" alt="Mobile Landscape Tablet View" />
</p>
</details>

### Key Mobile Capabilities
- **Closed-App Automatic Transaction Capture (Android, opt-in)**: Local Expo module (`mobile/modules/notification-capture/`) uses a `NotificationListenerService` (`TransactionListenerService`) — **no SMS permission** — plus `BackgroundTransactionSync` to parse, de-duplicate, and **record bank/UPI notifications even while the app is closed**. Includes flood protection, cleaner merchant descriptions, OTP/chat filtering, a 10-minute cross-app dedup window, 24 h retries, guided Android 13+ *Allow restricted settings* steps, and an **iPhone Shortcuts** setup guide.
- **Automatic Background APK Updater (Android)**: Resumable downloads with speed and ETA, progress notification with direct **Install** action, unknown-apps permission onboarding, and safe handling for iOS (routes to Safari/TestFlight per App Store policy).
- **Modular Theme Studio**: Split into `ColorsTab`, `TypographyTab`, and `AtmosphereTab` with custom `.ttf`/`.otf` font imports, wallpaper auto-palette extraction, and 0 ms theme switching.
- **Device Ledger Vault (Offline Safety Copy)**: `mobile/services/ledgerVault.ts` backs up cached ledgers before network sync can overwrite them. Export offline straight from the login screen or reconcile/restore missing records after sign-in (`mobile/utils/ledgerReconcile.ts`).
- **GFM Markdown Release Notes**: In-app update dialog renders formatted changelog tables, headings, and lists cleanly without button overflow.

### Touch Gestures Matrix

| Gesture | Surface | Action | Haptic |
|---|---|---|---|
| **Swipe Right** (`dx > +70px`) | Ledger Row | Quick Edit with pre-populated form | `Light` impact |
| **Swipe Left** (`dx < -70px`) | Ledger Row | Quick Delete confirmation | `Warning` |
| **Single Tap** | Ledger Row | 4-way action sheet (Split / Link Loan / Edit / Delete) | `Light` impact |
| **Horizontal Pan** | Stream Tabs | Cycle All Activity ↔ Outflows ↔ Inflows | Smooth glide |
| **Press & Drag** | Floating Calculator | Reposition anywhere on screen | Continuous |
| **Eye Tap / Pull Down** | Header / Any View | Stealth Privacy Mode / Bypass cache & sync | `Light` / System |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🎮 Keyboard & Desktop Accelerators

| Shortcut | Scope | Action |
|---|---|---|
| <kbd>Ctrl</kbd> / <kbd>Cmd</kbd> + <kbd>K</kbd> | Global | Open Executive Command Palette |
| <kbd>Alt</kbd> + <kbd>C</kbd> | Global | Toggle draggable Quick Calculator & Bill Splitter |
| <kbd>Alt</kbd> + <kbd>S</kbd> | Global | Toggle Stealth Privacy Mode (mask monetary values) |
| <kbd>Alt</kbd> + <kbd>T</kbd> | Global | Open Web Studio (themes, fonts, wallpaper) |
| <kbd>Alt</kbd> + <kbd>V</kbd> | Dashboard | Toggle 3D Spatial Inspect Mode |
| <kbd>/</kbd> | Dashboard | Focus ledger search filter |
| <kbd>←</kbd> / <kbd>→</kbd> | Date Inputs | Jump across DD / MM / YYYY segments (auto-pads single digits) |
| <kbd>Escape</kbd> | Global | Dismiss active dialog, menu, or command palette |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🧠 Machine Learning Fleet

<img src="docs/images/animated-ml-loop.svg" alt="Continuous Weekly ML Retraining Loop (cron 0 2 * * 0): Capture → Verify → Retrain → Quality Gate → Atomic Hot-Reload" width="100%" />

<br/>

The Python **3.14** FastAPI microservice (`ml/src/expense_ml/api/main.py`) runs loopback-isolated behind Spring Boot:

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/health` | Service health, active model metadata, and loaded classes |
| `GET` | `/api/v1/logs` | Internal retraining/inference logs (token-gated; hidden `/logs` alias) |
| `POST` | `/api/v1/reload` | Atomic in-memory weight hot-reload (token-gated; hidden `/reload` alias) |
| `POST` | `/api/v1/classify` | Category classification (dual-engine TF-IDF / Transformer) |
| `POST` | `/api/v1/analyze` | Combined categorization + merchant + duplicate + anomaly pipeline |
| `POST` | `/api/v1/merchants/match` | Fuzzy merchant normalization & retrieval |
| `POST` | `/api/v1/duplicates/check` | Temporal/amount proximity duplicate detection |
| `POST` | `/api/v1/anomalies/score` | Unsupervised Isolation Forest outlier scoring |
| `POST` | `/api/v1/forecast/spending` | Multi-day cash-flow trajectory forecasting |

### Reference Model Performance (`docs/ml-architecture.md`)

> Figures below are reference benchmarks documented in [docs/ml-architecture.md](docs/ml-architecture.md); live metrics depend on the currently promoted Hugging Face Hub model revision.

| Model Architecture | Role | Reference Metric |
|---|---|---|
| **Dual-Gram TF-IDF + Logistic (SAGA)** | Primary real-time categorizer | `94.8%` val accuracy • `0.932` Macro F1 |
| **DistilBERT Sequence Classifier** | Optional deep semantic fallback (`EXPENSE_ML_NO_TRANSFORMER=0`) | `97.6%` val accuracy • `0.968` Macro F1 |
| **Cosine Merchant Similarity Index** | Merchant normalization | `99.1%` Top-1 retrieval accuracy |
| **Isolation Forest Anomaly Scorer** | Outlier spend detection | Unsupervised anomaly scoring |
| **Spending Forecaster** | 7–30 day spend projection | Consumed by Actionable Insights & AI suite |

### Retraining & Promotion Gate
- **Weekly schedule**: `0 2 * * 0` (Sundays 02:00 UTC) configured in `AdminMlGovernanceServiceImpl` — plus manual `SUPER_ADMIN` PIN-gated triggers (`POST /api/admin/ml/retrain/trigger`).
- **Feedback threshold**: Default `500` eligible labeled corrections (`EXPENSE_ML_FEEDBACK_THRESHOLD=500`), overridable with `EXPENSE_ML_FORCE_RETRAIN=1`.
- **Gate rules**: Candidate must meet minimum accuracy, Macro F1, country slice, and India holdout gates and must not regress production accuracy or degrade Macro F1 by more than `0.005`; otherwise promotion is rejected automatically.

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🔌 REST API Surface

Full endpoint payloads, status codes, and schemas live in [docs/api-specification.md](docs/api-specification.md) and live Swagger UI (`/swagger-ui.html`). All **22 `@RestController` API controllers** are verified by `ArchitectureAndDocsTest` for `@Tag`, `@Operation`, and non-duplicate `@ApiResponse` annotations.

| Domain | Controllers | Key Responsibilities |
|---|---|---|
| **Auth & Identity** | `AuthController`, `WebAuthnController`, `PasskeyRecoveryController`, `UserController` | Sign-up/in, Google config & OAuth, multi-passkey FIDO2, recovery PIN, profile/appearance/wallpaper sync |
| **Expenses & Categories** | `ExpenseController`, `ExpenseTransferController`, `RecurringExpenseController`, `CategoryController` | CRUD, transfers, recurring schedules, semantic category management & dedup |
| **Income, Loans & Goals** | `IncomeController`, `IncomeTransferController`, `LoanAdjustmentController`, `SavingsGoalController` | Income streams incl. `CUSTODY`, reimbursements, savings vaults & milestones |
| **Budgets & Alerts** | `BudgetController`, `NotificationController` | Monthly envelopes, burn velocity, daily/weekly digests, update alerts |
| **Reports & Exports** | `ReportController`, `RangeReportController` | Range/monthly exports (`.xlsx`, `.pdf`, `.html`, `.csv`, `.json`) and statement imports |
| **AI & Receipt OCR** | `MlInferenceController`, `MlFeedbackController`, `ReceiptOcrController` | Classification, analysis, anomaly/forecast proxies, feedback loop, server Tesseract OCR |
| **Admin, Health & Sync** | `AdminController`, `HealthController`, `SyncController` | RBAC governance, metrics, retraining trigger/logs, DB failover status, snapshot sync |
| **HTML / Error MVC (`3`)** | `LiteWebController`, `HomeController`, `BrowserErrorPageController` | Zero-JS `/lite` app, root redirects, themed error pages |

<br/>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/development/swagger.png">
  <img src="docs/images/development/swagger.png" alt="OpenAPI Swagger UI Interface" width="100%" />
</picture>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 📂 Repository Layout & Engineering Principles

| Directory | Responsibility | Stack & Design Highlights |
|---|---|---|
| `src/main/java/` | Core REST API, security, reporting, resilience | **Java 27** (ZGC, Virtual Threads, `record`, `switch ->`, `_`, `Clock` injection), **Spring Boot 4.2.0**, **Hibernate/JPA**, **Apache POI 6.0.0**, **OpenPDF 4.0.0**, **JJWT 0.13.0**, **WebAuthn 2.10.1**. Zero module cycles enforced by `ArchitectureAndDocsTest`. |
| `frontend/` | Modern Web Command Studio | Zero-build HTML/CSS/JS, **8** feature plugins, **14** components, **14** UI primitives, **11** spatial WebGL modules, CSS build/check script, `esbuild` & `minify-frontend.mjs --strict`, `perf-guard.js`. |
| `frontend-legacy/` | Archived legacy website | Preserved static archive incl. `legacy-mobile.html`. |
| `mobile/` | Native Android & iOS companion | **Expo SDK 58**, **RN 0.88.2**, **React 19.3.0**, **TS ~6.0 strict**, local Kotlin/Java `notification-capture` module, modular `theme-studio/` tabs, Jest + token assertions. |
| `ml/` | Dual-engine ML & retraining pipeline | **Python 3.14**, **FastAPI 0.141+**, **scikit-learn 1.9+**, **pandas 3.1+**, **torch 2.14+**, **transformers 5.17+**, **Astral uv**, decomposed `master_pipeline` / `fetch` / `retrain`. |
| `docker/` | Unified container orchestration | Multi-stage OCI image (Temurin 27 JRE + Python 3.14 + Nginx + Supervisord). |
| `e2e/` | Browser regression automation | Playwright + TypeScript (`npm run typecheck`, `critical-ui-regressions.spec.ts`, full specs). |
| `docs/` | Engineering documentation & assets | [API spec](docs/api-specification.md), [Backend architecture](docs/backend-architecture.md), [ML architecture](docs/ml-architecture.md), [Fallback sync](docs/fallback-sync.md), [Notifications](docs/notifications.md), [Modernization report](docs/modernization-report.md). |
| `scripts/` | Developer & CI automation | `run-all-tests.sh`, `adoption-audit.py`, `recover_hf_snapshot.py`. |

> See [AGENTS.md](AGENTS.md) for project version baselines, Java 27 / Python 3.14 / TypeScript coding standards, and deprecated-API rules.

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🚀 Quick Start

<details open>
<summary><b>1. Backend API + Zero-JS <code>/lite</code> (Java 27 / Spring Boot 4.2.0)</b></summary>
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
<summary><b>3. Mobile Companion (Expo SDK 58)</b></summary>
<br/>

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://localhost:8080/api npx expo start
# Press a (Android), i (iOS), or w (Web on :8081)
```
</details>

<details>
<summary><b>4. Python 3.14 ML Microservice (Optional standalone)</b></summary>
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

<details>
<summary><b>6. Legacy Web Archive (Optional)</b></summary>
<br/>

```bash
python3 -m http.server 63342 --directory frontend-legacy
# Open http://localhost:63342 or http://localhost:63342/legacy-mobile.html
```
</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🚢 Deployment & DevOps

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/deployment/production.png">
  <img src="docs/images/deployment/production.png" alt="Production Deployment Topology" width="100%" />
</picture>

<br/>

### GitHub Actions Workflows (`8`)

| Workflow | Purpose |
|---|---|
| `ci.yml` | Backend tests + coverage gate, web CSS/minify/bundle checks, mobile `ts:check` + Jest, Playwright, repo hygiene. |
| `ml-validation.yml` | Python 3.14 Ruff gate (**11 rule groups**: `E9,F,B,I,UP,SIM,C4,PIE,RET,PERF,PLR0915`) + `pytest`. |
| `web-regression-e2e.yml` | Playwright browser regression verification. |
| `android-apk.yml` | Manual EAS APK build & GitHub Release publish (enforces version bump & `RELEASE_NOTES.md` entry). |
| `deploy-backend-hf.yml` | Builds JAR and uploads to `Yoge-2004/expense-tracker-backend` Hugging Face Space. |
| `hf-snapshot-recovery.yml` | Runs `scripts/recover_hf_snapshot.py` from GitHub (`list`, `health`, `pause`, `restore-oid`, `cleanup`, `resume`). |
| `qodana_code_quality.yml` | Static analysis via JetBrains Qodana. |
| `ui-screenshots.yml` | Automated visual UI screenshot capture. |

<details>
<summary><b>🚢 View Runtime & Local Development Snapshots</b></summary>
<br/>
<p align="center">
  <img src="docs/images/deployment/docker.png" width="600" alt="Docker Container Deployment" /><br/><br/>
  <img src="docs/images/deployment/huggingface.png" width="600" alt="Hugging Face Spaces Deployment" /><br/><br/>
  <img src="docs/images/development/backend-running.png" width="600" alt="Backend Running" /><br/><br/>
  <img src="docs/images/development/web-local.png" width="600" alt="Web Local Server" /><br/><br/>
  <img src="docs/images/development/mobile-running.png" width="600" alt="Mobile Running" /><br/><br/>
  <img src="docs/images/development/environment.png" width="600" alt="Development Environment" />
</p>
</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 🧪 Testing & Quality Gates

All core automated suites are verified clean across backend, mobile, ML, and web:

| Suite | Tooling | Verified Result | Command |
|---|---|---:|---|
| **Backend + BDD + Coverage** | JUnit 6.1.3 + Cucumber 8.1.0 + JaCoCo 0.8.16 | **1,036 passed** (`56` Cucumber / `461` steps; `354` classes gated) | `./mvnw -B clean test -Pcoverage-gate` |
| **Mobile Unit & Theme Tokens** | Jest + RNTL + TS ~6.0 strict | **371 passed**, 1 skipped (`43` suites; `0` TS/lint errors) | `cd mobile && npm run ts:check && npm test` |
| **Python ML Fleet** | Pytest + Ruff (`11` rule groups) | **81 passed** (`0` lint errors) | `cd ml && uv run ruff check src tests jobs --select E9,F,B,I,UP,SIM,C4,PIE,RET,PERF,PLR0915 && uv run pytest` |
| **Web Build & Minify** | `build-css.mjs`, `esbuild`, `minify-frontend.mjs --strict` | **68 files** (`680 KB → 478 KB` raw; `201 KB → 158 KB` gzip) | See `ci.yml` web checks |
| **Playwright Critical Regressions** | Playwright Chromium + TS | **10 passed** (`86` test specs in `e2e/tests/`, typecheck clean) | `cd e2e && npm run typecheck && npx playwright test tests/critical-ui-regressions.spec.ts --project=chromium` |
| **Architecture & Docs Fitness** | `ArchitectureAndDocsTest` | **0** cycles, **100%** Javadoc/OpenAPI, Java 27 idiom gate | Included in `./mvnw test` |

```bash
# Unified runner across suites
./scripts/run-all-tests.sh
./scripts/run-all-tests.sh --backend --mobile-unit
./scripts/run-all-tests.sh --install-deps --all
```

<details>
<summary><b>📊 View Test & CI Terminal Snapshots</b></summary>
<br/>
<p align="center">
  <img src="docs/images/development/tests.png" width="600" alt="Test Execution Terminal" /><br/><br/>
  <img src="docs/images/development/ci.png" width="600" alt="Continuous Integration Pipeline" />
</p>
</details>

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## ⚙️ Environment Variables

<details>
<summary><b>⚙️ Expand Environment Variables Reference (Names & Purpose Only)</b></summary>
<br/>

| Variable | Scope | Purpose | Default / Example |
|---|---|---|---|
| `SPRING_DATASOURCE_URL` | Backend | Primary JDBC URL (Neon PostgreSQL) | `jdbc:postgresql://<host>/neondb` |
| `SPRING_DATASOURCE_USERNAME` / `_PASSWORD` | Backend | Database credentials (Space secrets) | Configured in secret store |
| `JWT_SECRET` | Backend | Session/JWT signing secret (required outside `dev`) | High-entropy secret |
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

## 🧭 Operations & Runbook

This repository is **public** — never commit tokens, credentials, or `.env` files. All secrets live solely in GitHub / Hugging Face secret stores (`HF_TOKEN`, `EXPO_TOKEN`, `HF_RECOVERY_TOKEN`, `SPRING_DATASOURCE_*`, `JWT_SECRET`, `DB_BACKUP_KEY`, `app.sync.secret-key`).

| Topic | Operational Notes |
|---|---|
| **Production Space** | Single Docker Space (`Yoge-2004/expense-tracker-backend`): Nginx `:7860` fronts Spring Boot `:8080` and FastAPI `:8000` (both loopback-isolated). Actuator exposes `health`, `info`, and `metrics` (details gated by auth, mail/env disabled). |
| **Deploy Side Effects** | `deploy-backend-hf.yml` compacts Space git history (`super_squash_history`) and restarts the container. Every snapshot backup commit to the Space repo also triggers a Space rebuild/restart. Check workflow enabled state before assuming a push deploys. |
| **Neon Failover & Snapshot** | On Neon outage, `/api/health` reports `databaseMode: FALLBACK` backed by H2 restored from `database/expense_tracker.sqlite.enc`; writes merge back on recovery ([docs/fallback-sync.md](docs/fallback-sync.md)). Backups refuse > `30%` row shrinkage unless admin-forced. Recommended hardening: move snapshots to a private `dataset` repo (`HF_REPO_TYPE=dataset`) and add scheduled `pg_dump` backups. |
| **Upload Limits** | Nginx `client_max_body_size 60m` matches Spring (`50 MB` file / `60 MB` request) so receipt photos, avatars, imports, and wallpaper themes never fail silently at 1 MB. |
| **Android Releases** | `android-apk.yml` (manual) fails fast if `mobile/app.json` version already exists on GitHub Releases or lacks a `RELEASE_NOTES.md` entry. Bump `expo.version`, `android.versionCode`, and `ios.buildNumber` together. |
| **Schema & Test DB** | Schema currently evolves via JPA `ddl-auto=update` plus startup compatibility helpers (Flyway/Liquibase migrations not yet introduced). Backend tests run on H2 PostgreSQL compatibility mode while production runs Neon PostgreSQL. |
| **Receipt OCR Limits** | Server Tesseract runs single-threaded (`OMP_THREAD_LIMIT=1`), 3 × 15 s attempts; text payloads capped at `20,000` chars; mobile resizes photos to ≤ 1600 px JPEG before upload. |
| **Native Capture Verification** | Filter (`CaptureFilterTest`) and queue (`captureQueue.test.ts`) have automated unit tests; Kotlin/Java `NotificationListenerService` + APK updater manifest behavior compiles in EAS builds and should be smoke-tested on a physical Android device for every release. |

<img src="docs/images/animated-divider.svg" alt="" width="100%" />

## 📦 Releases & License

- **Latest Release**: [**v1.1.1 — Android Build 17 / iOS Build 13**](https://github.com/Yoge-2004/expense-tracker/releases/latest)
- **Changelog**: [RELEASE_NOTES.md](RELEASE_NOTES.md)
- **API Specification**: [docs/api-specification.md](docs/api-specification.md)
- **Engineering Policy**: [AGENTS.md](AGENTS.md)

<div align="center">
  <br/>
  <sub>Engineered by <a href="https://github.com/Yoge-2004">Yoge-2004</a> • Licensed under <a href="LICENSE">Apache License 2.0</a></sub>
</div>
