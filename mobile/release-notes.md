# Expense Tracker Mobile v1.3.0

A flagship release unifying all platform surfaces on `v1.3.0` (Spring Boot `4.2.1`, Java `27`, Apache POI `6.0.0`, OpenPDF `4.0.0`, Expo SDK `58`, React Native `0.88`, Python `3.14`) with upgraded executive exports, adaptive desktop/mouse ergonomics, and a neobank redesign.

---

## What's New in v1.3.0

- **Executive Excel & PDF Exports:** Upgraded Income Excel workbooks to a 2-sheet Apache POI 6.0.0 BI layout (`Executive Overview` + `Incomes`) with live `SUMIF`/`SUMIFS`/`COUNTIFS` KPIs, native XDDF column & doughnut charts, and amber `CUSTODY` highlights; upgraded Income and Financial Statement PDFs to the OpenPDF 4.0.0 private-banking editorial design with KPI strips, vector category/source & goal progress bars, and running page footers.
- **Adaptive Desktop, Keyboard, Mouse & Custom Cursors:** Added 2-column responsive tablet/desktop layouts, collapsible adaptive navigation rail, full keyboard and wired/wireless mouse keymappings (context menus, middle-click, scroll-wheel navigation, hover/touch tooltips), and built-in plus user-uploaded custom mouse cursors.
- **Modern Neobank Redesign:** Rebuilt Dashboard Overview, Analytics charts (interactive tap-to-focus donut, 7D/14D/30D velocity spline, clean Budget vs Actual), and categorized Settings with quick-filter pills.
- **Interactive Restricted-Settings Wizard:** Step-by-step Android 13+ notification capture guide with App Info visual tutorial, direct Settings deep-links, and automatic live verification on return.
- **Full Multi-Color Theme Engine:** 24-sector circular-mean wallpaper palette extractor propagated consistently across Web and Mobile (login, dashboard, charts, alerts, and destructive actions).
- **Semantic Category Deduplication:** Backend, Web, and Mobile canonical alias resolution prevents duplicate semantic categories.
- **Fluid Animations & Transitions:** Enabled smooth tab shifts, stack transitions, tuned spring choreography on mobile, and GPU-accelerated view/card/modal transitions on web.

---

## Release & Artifact Summary

| Attribute | Details |
| :--- | :--- |
| **Release Version** | 1.3.0 |
| **Android Version Code** | 19 |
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
