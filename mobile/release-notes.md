# Expense Tracker Mobile v1.4.1

A synchronized platform release on `v1.4.1` (Spring Boot `4.2.1`, Java `27`, Apache POI `6.0.0`, OpenPDF `4.0.0`, Expo SDK `59`, React Native `0.89.1`, Python `3.14`) delivering desktop/tablet UI fixes, Android 13+/16+ permission and battery onboarding, gateway retry hardening, and lossless Neon fallback recovery.

---

## What's New in v1.4.1

- **Desktop, Tablet & Keyboard Ergonomics:** Fixed on-screen keyboard avoidance on auth and form screens, removed the dark top band in desktop window chrome, resolved Analytics chart overflow, fixed left navigation rail routing (`Add Record`, `Subscriptions`, `Profile`), restored global keyboard shortcuts, prevented vertical overflow in the Calculator modal, and kept hover/focus tooltips visible.
- **Android 13+ & Android 16+ Onboarding:** Improved first-launch `POST_NOTIFICATIONS` detection with a JS fallback check and updated the background battery optimization walkthrough for Android 16+.
- **Gateway Retry & Status Clarity:** Retries `502`/`504` gateway errors automatically on idempotent reads and displays explicit HTTP `502`/`503`/`504` status codes in server error banners.
- **Live Interactive Tour & Loans Fixes (from v1.4.0):** Floating coachmark dock (`InteractiveTourOverlay`), scrollable Loans & Splits modals, pre-filtered multi-loan Convert picker, and custom pointer cursor attachment across modals and popups.
- **Backend & Failover Resilience:** Automatic idempotent PostgreSQL column migration on startup/recovery, HTTP `500` mapping for SQL schema errors, `ID_GAP` fallback snapshot reconciliation on Neon restore, and off-transaction async IMAP email alert sync with ML categorization.

---

## Release & Artifact Summary

| Attribute | Details |
| :--- | :--- |
| **Release Version** | 1.4.1 |
| **Android Version Code** | 30 |
| **iOS Build Number** | 26 |
| **Package ID** | com.yoge.expensetracker |
| **iOS Bundle ID** | com.yoge.expensetracker |
| **Commit SHA** | main |

---

## Installation

1. Android: download the matching ABI APK (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`) or universal `expense-tracker.apk` asset from the release.
2. Verify: optionally compare the published SHA-256 checksum with your downloaded APK.

### Notes

- Reports reflect the selected date range and the persisted server-side ledger at export time.
- iOS build availability is credential-dependent; the Android release is the primary downloadable artifact when no Apple credentials are linked to EAS.
