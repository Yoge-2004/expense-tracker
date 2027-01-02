# Expense Tracker Mobile v1.4.2

A targeted mobile release on `v1.4.2` (Expo SDK `59`, React Native `0.89.1`) fixing chained confirmation dialogs in the Expense Actions modal alongside the `v1.4.1` platform improvements.

---

## What's New in v1.4.2

- **Expense Actions & Chained Confirmation Fix:** Fixed an animation race condition in `AlertContext` where tapping **Split / Link to Loan** or **Delete** inside **Expense Actions** immediately dismissed the follow-up confirmation dialog. Chained alerts now cancel in-flight hide animations with an epoch guard so confirmation dialogs stay open reliably.
- **Regression Coverage:** Added unit test coverage in `alertContext.test.ts` verifying interrupted fade-out animations do not close newly opened confirmation modals.
- **Included from v1.4.1:** Desktop/tablet keyboard ergonomics, Android 13+/16+ permission and battery onboarding, `502`/`504` gateway retry hardening, and lossless Neon fallback recovery.

---

## Release & Artifact Summary

| Attribute | Details |
| :--- | :--- |
| **Release Version** | 1.4.2 |
| **Android Version Code** | 31 |
| **iOS Build Number** | 27 |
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
