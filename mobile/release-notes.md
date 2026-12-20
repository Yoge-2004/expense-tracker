# Expense Tracker Mobile v1.2.0

A reliability, theming, security and E2E polish release across the mobile app, web Command Studio, zero-JS `/lite` app, and Spring Boot / Python ML backend.

---

## What's New in v1.2.0

- **Web & mobile theme engine overhaul**: Adaptive wallpaper extraction preserves semantic inflow/outflow colors, enforces WCAG >= 4.5:1 contrast, auto-computes button ink, clears stale custom font families cleanly on cloud sync, applies CSS wallpaper blur on web, syncs theme/font dropdowns, and uses the active currency symbol in typography previews.
- **Expo Web login & layout**: Added `Platform.OS === 'web'` storage fallbacks (`localStorage` + memory) and fixed bottom tab bar label clipping on web.
- **Reports & custody accuracy**: Excel range exports honor the user's currency, label `CUSTODY (Excluded)` rows, populate `Frequency`, and exclude custody from `TOTAL INFLOW` via evaluated `SUMIF`. Zero-JS `/lite` uses HTML5 Standards Mode and tags custody rows.
- **Dashboard & UX fixes**: Login pill toggle alignment, modal `visibility: hidden` + focus blur, Outflow Ring rounding parity, dynamic currency filter placeholders, budget `Near Limit` / `Over Limit` insights, deduplicated `/api/ml/health` check, ML offline guard, and `390px` nowrap metrics.
- **Security hardening**: JWT `uid` claim binding prevents deleted-account email reuse; stale browser/lite session cookies are cleared on invalid/deleted tokens.
- **Architecture & quality gates**: Modular SOLID refactoring across backend, Python ML (`81` pytest + `11` Ruff rules), web (`8` plugins), and mobile (`ThemeStudioModal` tabs).

---

## Release & Artifact Summary

| Attribute | Details |
| :--- | :--- |
| **Release Version** | 1.2.0 |
| **Android Version Code** | 18 |
| **Package ID** | com.yoge.expensetracker |
| **iOS Bundle ID** | com.yoge.expensetracker |
| **Commit SHA** | main |

---

## Installation

1. Android: download the expense-tracker.apk asset from the release.
2. Verify: optionally compare the published SHA-256 checksum with your downloaded APK.

### Notes

- Reports reflect the selected date range and the persisted server-side ledger at export time.
- iOS build availability is credential-dependent; the Android release is the primary downloadable artifact when no Apple credentials are linked to EAS.
