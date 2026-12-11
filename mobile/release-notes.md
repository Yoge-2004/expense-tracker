# Expense Tracker Mobile v1.1.1

An updates, sign-in and clean-up release for the mobile app, with matching server and web changes. It also replaces the earlier 1.1.0 download, which had been re-published from a newer commit than its tag.

---

## What's New in v1.1.1

- **Automatic app updates**: a background updater with resumable downloads that show speed and time remaining, an Install action in the notification, and a guided first-time setup for installing from unknown apps.
- **Keep me logged in**: stay signed in on a device you trust.
- **More than one passkey**: register several passkeys on one account; biometric sign-in fixes.
- **Google sign-in**: the server now provides the Google configuration, passkey data is read correctly, and the fallback button no longer shows a white frame.
- **Custody income**: a new income kind, Custody (safekeeping), for money you hold for someone else. It is left out of both inflows and outflows.
- **No duplicate categories**: exact and near-identical categories are merged across the server, website and app, and the AI categoriser now also works when you edit an expense.
- **Corrected insights**: the Cash Runway projection, Weekend Spend Rhythm and daily burn rate calculations are fixed, and the AI analytics tabs are simpler.
- **Easier notification capture**: guided steps for Android's restricted-settings switch and for the iPhone shortcut, with live capture events from the native module.
- **Interface fixes**: export previews, theme-switch lag, dropdown menus, separate day, month and year date fields with automatic zero-padding and arrow-key navigation on desktop, release tables that render cleanly, the update button layout, wallpaper and theme sync, and alerts with a chime on mobile web.
- **Reports**: Excel previews show the real cell styles and merged cells, and sheets are found through the workbook's own relationships.
- **Recurring items**: recurring expenses and incomes sync correctly.
- **Website**: on Netlify the site calls the API through its same-origin proxy again, which fixes sign-in showing "Failed to fetch" while the server is waking up.
- **Under the hood**: React Native 0.88.2 aligned with the Expo SDK 58 table, and updated Java, ML and mobile dependencies.

---

## Release & Artifact Summary

| Attribute | Details |
| :--- | :--- |
| **Release Version** | 1.1.1 |
| **Android Version Code** | 17 |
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
