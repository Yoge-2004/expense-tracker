# Expense Tracker Documentation Hub

Production engineering documentation covering the full-stack Expense Tracker platform across all four runtimes: **Spring Boot (Java 27)**, **Zero-Build Web Frontend (ES6+ / CSS / WebGL)**, **Adaptive Mobile & Desktop App (React Native / Expo / TypeScript)**, and **Machine Learning Microservice (Python 3.14 / FastAPI)**.

## Quick Navigation

| Document | Audience | Scope |
| --- | --- | --- |
| [Developer Guide](developer-guide.md) | All Engineers | Local setup, environment variables, test suites, Docker/CI, and cross-language coding & documentation standards with runnable examples. |
| [REST API Specification](api-specification.md) | Backend, Web, Mobile, Integrators | Complete HTTP contract, authentication flows (JWT, HttpOnly cookie, WebAuthn, Google OAuth), request/response schemas, and error payloads. |
| [Backend Architecture](backend-architecture.md) | Backend & Platform Engineers | Java 27 + Spring Boot 4 modular domain architecture, JPA persistence, rate limiting, security posture, and resilience. |
| [Frontend Architecture](frontend-architecture.md) | Web Engineers | Zero-build ES6 module layering (`core` -> `services` -> `ui` -> `components` -> `features` -> `pages` -> `spatial`), CSS tokens, WebGL scenes, and plugin examples. |
| [Mobile & Adaptive Desktop Architecture](mobile-architecture.md) | Mobile & Cross-Platform Engineers | Expo Router navigation, Material 3 `useWindowSizeClass` breakpoints (`bottom` / `rail` / `drawer`), offline vault, OCR/notification capture, and TSX examples. |
| [ML Architecture & MLOps](ml-architecture.md) | ML & Data Engineers | Hybrid TF-IDF + DistilBERT transaction classifier, merchant normalization, anomaly detection, cash-flow forecasting, and automated retraining. |
| [Emergency Fallback & Sync-Back](fallback-sync.md) | SRE & Backend Engineers | Neon PostgreSQL primary failover to embedded H2 fallback and automatic write-reconciliation on recovery. |
| [Notifications Guide](notifications.md) | Backend & Mobile Engineers | In-app inbox, per-category preferences, and Expo Push delivery lifecycle. |
| [CSS Build Pipeline](css-build.md) | Web Engineers | Tokenized stylesheet compilation and cascade hygiene. |

## Stack At a Glance

| Layer | Directory | Primary Languages & Frameworks | Entrypoint / Port |
| --- | --- | --- | --- |
| Core API & Auth | `src/main/java/com/example/expensetracker/` | Java 27, Spring Boot 4, Spring Security, JPA/Hibernate, Apache POI, OpenPDF | `ExpenseTrackerApplication` (`:8080`) |
| Web Studio & PWA | `frontend/` | Vanilla JavaScript (ES6+), HTML5, CSS3 Custom Properties, Three.js, Chart.js | `frontend/index.html`, `frontend/dashboard.html` |
| Mobile & Adaptive Desktop | `mobile/` | TypeScript 5, React Native, Expo SDK, Expo Router, Material 3 Adaptive Layout | `mobile/app/_layout.tsx` |
| ML Inference & Training | `ml/` | Python 3.14, FastAPI, scikit-learn, PyTorch / Transformers, uv | `ml/api/main.py` (`:8000`) |

## Documentation Standards

All public modules, classes, hooks, and endpoints follow language-native documentation conventions with runnable examples:

- **Java**: Javadoc (`/** ... */`) with `@param`, `@return`, `@throws`, and `{@code ...}` usage snippets.
- **JavaScript (Web)**: JSDoc (`@module`, `@param`, `@returns`, `@example`) on core utilities, services, and plugins.
- **TypeScript (Mobile)**: TSDoc (`@file`, `@param`, `@returns`, `@example`) on hooks, contexts, and API services.
- **Python (ML)**: Google-style docstrings (`Args:`, `Returns:`, `Raises:`, `Examples:`) on FastAPI routes, pipeline stages, and model wrappers.

See the [Developer Guide](developer-guide.md#6-documentation--commenting-standards) for full templates and verification commands.
