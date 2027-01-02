# Expense Tracker Mobile v1.4.3

A performance and desktop-ergonomics release on `v1.4.3` (Expo SDK `59`, React Native `0.89.1`) upgrading the in-app Android APK downloader to 8 true parallel HTTP/1.1 TCP sockets and fixing `?` vs `/` keyboard shortcut routing.

---

## What's New in v1.4.3

- **Faster In-App APK Downloads (8 Parallel HTTP/1.1 Sockets):** Replaced Android's HTTP/2-multiplexed `HttpURLConnection` downloader with an OkHttp `HTTP/1.1` 8-worker dynamic 2 MB work-stealing downloader writing directly to file offsets via `FileChannel` (zero merge copy) and skipping wasted full-`GET` probes before parallel mode.
- **Keyboard Shortcuts (`?` & `Esc`) Fix:** Fixed `?` / `Shift + /` focusing Dashboard search instead of opening the Shortcuts guide, prevented unshifted single-key bindings from firing when `Shift` is held, consumed `/` outside inputs on Android hardware keyboards, and wired hardware `Esc` to clear and blur ledger search.
- **Included from v1.4.2:** Fixed chained confirmation dialogs (**Split / Link to Loan**, **Delete**) inside **Expense Actions** with epoch-guarded animation cancellation in `AlertContext`.

---

## Release & Artifact Summary

| Attribute | Details |
| :--- | :--- |
| **Release Version** | 1.4.3 |
| **Android Version Code** | 32 |
| **iOS Build Number** | 28 |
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
