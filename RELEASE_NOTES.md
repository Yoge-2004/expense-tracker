## Version 1.4.3 (Android Version Code: 32, iOS Build: 28)

### Release Highlights
- **8-Socket HTTP/1.1 Parallel APK Downloader**: Upgraded `ApkChunkDownloader.kt` to use a dedicated OkHttp `Protocol.HTTP_1_1` client with 8 concurrent workers pulling dynamic 2 MB work-stealing segments directly into pre-allocated `FileChannel` offsets (zero post-download merge copy), bypassing Android `HttpURLConnection`'s single-socket HTTP/2 multiplexing bottleneck. Updated `ApkUpdaterHelper.kt` to jump straight into parallel downloads when a warm-up CDN URL is cached or resolve redirects with a 1-byte `Range` probe.
- **Keyboard Shortcut Disambiguation (`?` vs `/`) & Hardware `Esc`**: Fixed `?` / `Shift + /` focusing Dashboard search instead of opening the Shortcuts modal by guarding unshifted single-key bindings in `matchShortcutBinding`, binding both `?` and `Shift + /` to the Shortcuts modal, explicitly setting `shift: false` on Dashboard `/`, prioritizing `unicodeChar == '?'` and consuming `/` outside inputs in `HardwareKeyBridge.kt`, and wiring hardware `Escape` to clear and blur `SearchField`.

## Version 1.4.2 (Android Version Code: 31, iOS Build: 27)

### Release Highlights
- **Chained Alert & Expense Action Dialog Fix**: Fixed an animation race condition in `AlertContext` where tapping **Split / Link to Loan** or **Delete** inside the **Expense Actions** dialog triggered a follow-up `showAlert()` call before the 140ms fade-out animation finished, causing the interrupted fade-out callback to immediately hide the confirmation modal. Added epoch-guarded animation cancellation and pending timer cleanup so chained confirmation dialogs open reliably across the app.

## Version 1.4.1 (Android Version Code: 30, iOS Build: 26)

### Release Highlights
- **Desktop, Tablet & Keyboard Ergonomics**: Fixed on-screen keyboard overlap on login/auth and form inputs, removed the dark top band in desktop window chrome, resolved Analytics chart horizontal overflow, wired left navigation rail actions (`Add Record`, `Subscriptions`, `Profile`) cleanly, restored global keyboard shortcuts, prevented vertical overflow in the Calculator modal, kept tooltips visible on hover/focus, and updated the background battery optimization guide for Android 16+.
- **Android 13+ Notification & Gateway Resilience**: Fixed first-launch `POST_NOTIFICATIONS` permission detection on Android 13+ with a JS fallback check, added automatic retries for `502`/`504` gateway errors on idempotent reads, and surfaced explicit HTTP `502`/`503`/`504` status codes in mobile error banners.
- **Database Auto-Migration & Fallback Snapshot Recovery**: Added idempotent startup and recovery column migrations (`DatabaseMigrationConfig` via `PrimarySchemaRepairer`) for `savings_goals`, `recurring_expense`, and `incomes` (including `recurrence_anchor`), mapped SQL schema errors (`42703`) to HTTP `500` instead of `503`, and added `FallbackRestoredSnapshotReconciler` so `ID_GAP` fallback rows created during Neon quota outages are preserved and reconciled into primary before recording the new baseline.
- **Async IMAP Email Sync & ML Categorization**: Moved IMAP mailbox fetching and ML category classification (`EmailAlertCategoryClassifier`) outside `@Transactional` boundaries, added virtual-thread async fan-out with in-flight deduplication and cache eviction, and hardened frontend/Nginx container startup.

## Version 1.4.0 (Android Version Code: 29, iOS Build: 25)

### Release Highlights
- **Live Interactive App Tour**: Replaced the static text tour modal with a non-blocking floating coachmark dock (`AppTourProvider` + `InteractiveTourOverlay`) that navigates live across real screens (`Home · Overview` -> `Home · Analytics` -> `Home · Goals & Loans` -> `Add` -> `Profile`), prompts hands-on exploration, supports live "Try it" actions (such as toggling Stealth Mode), and can minimize/expand or replay anytime from the Help guide.
- **Loans & Splits Modal & Convert Picker Fix**: Replaced collapsed `<ThemedScrollView>` wrappers inside `LoanFormModal` and `LoanExpensePickerModal` with standard `<ScrollView>` so the full form and transaction list render inside bottom sheets. Tapping **Convert** on multiple `"Loan"`-tagged expenses now opens a pre-filtered **Convert loan transactions** picker instead of opening a blank single-loan form.
- **Custom Pointer Cursor on Popups & Modals**: Added a `ViewTreeObserver.OnWindowFocusChangeListener` and `syncActiveWindows()` sweep in `PointerCursorModule.kt`, hooked into `AnimatedSheetModal` open events so custom Bluetooth/USB mouse cursors automatically attach to newly opened React Native `<Modal>` and Android `Dialog` windows.

## Version 1.3.9 (Android Version Code: 28, iOS Build: 24)

### Release Highlights
- **Interactive New-User App Tour**: Added a 5-step, theme-aware guided tour (`AppTourModal`) that opens automatically once per user on their first Home dashboard visit and can be replayed anytime from the Help guide on both Dashboard and Profile.
- **Cross-Channel Email & SMS Deduplication**: Added `EmailAlertDeduplicator` on the backend so IMAP email alert sync checks existing `Expense` and `Income` entries by UTR/RRN or exact amount within a ±15-minute window before inserting, preventing duplicate records when both Android notification capture and email sync are enabled.
- **Cleaner Production UI**: Removed leftover diagnostic and test controls (`Send test alert`, `Test debit simulation`, and the Add Expense `Sample` receipt button) from the mobile app.

## Version 1.3.8 (Android Version Code: 27, iOS Build: 23)

### Release Highlights
- **Clean Version Labels in Update UI**: Normalized update version labels (`formatVersionLabel`) so GitHub release tags with a leading `v` no longer render as `vv1.3.x` in the update prompt header, version pills, or banner.
- **App-Themed Notification Badge & Accent Colors**: Synced the user's active Appearance Studio primary color (`themeColors.primary`) to both local Expo notifications and native Android `SharedPreferences`, replacing hardcoded gold/plum colors across transaction capture alerts and updater notifications.
- **App-Themed Update Progress Bar**: Rendered the Android download notification progress bar using `DecoratedCustomViewStyle` with the active app theme color so Android 12+ Material You does not override it with the system accent.

## Version 1.3.7 (Android Version Code: 26, iOS Build: 22)

### Highlights
- **Aligned Notification Icon:** Replaced the old shield-with-card `notification-icon.png` with a monochrome wallet + receipt + card + `₹` coin silhouette matching the app icon.
- **ABI-Split Android APKs (Smaller & Faster Updates):** Added Expo config plugin `withAbiSplits` to build and publish separate signed APKs for `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64` alongside the universal fallback `expense-tracker.apk`.
- **Automatic Architecture Detection:** Native `getSupportedAbis()` (`Build.SUPPORTED_ABIS`) detects the phone's exact CPU architecture and selects the matching smaller APK in both the in-app updater and background auto-update daemon, with automatic universal fallback.
- **4-Stream Parallel Chunk Downloader:** Added `ApkChunkDownloader.kt` using 4 concurrent HTTP `Range` streams, 256 KB buffers, and per-chunk resumable `.part.N` files to bypass GitHub CDN single-stream throttling (falling back cleanly to single-stream if `206 Partial Content` is unavailable).

## Version 1.3.6 (Android Version Code: 25, iOS Build: 21)

### Highlights
- **Universal IMAP Email Transaction Alerts (Backend + Mobile):** Added read-only IMAP bank alert ingestion (`domain/emailalert`) with AES-256-GCM encrypted app passwords, strict Indian bank/UPI sender allowlist, SSRF-safe public host validation, HTML-to-text parsing with UTR/RRN/UPI Ref extraction, and cross-channel deduplication to capture sub-₹500 transactions even when banks stop SMS alerts.
- **Mobile Profile UI:** Added `EmailAlertsCard`, `EmailAlertsModal` (Gmail, Outlook, Yahoo, iCloud, Zoho, and Custom TLS IMAP presets), and `services/emailAlerts.ts` inside Profile -> Auto-capture & alerts, with unit tests (`emailAlertsService.test.ts` and `BankAlertEmailParserTest`).

## Version 1.3.5 (Android Version Code: 24, iOS Build: 20)

### Highlights
- **Custom mouse cursor across every screen and modal:** Mounted `useDesktopCursorAndFocusStyles` at the root `RootLayoutNav` (`mobile/app/_layout.tsx`) so Login, Register, Forgot Password, and Notifications apply the custom pointer cursor immediately on launch. Extended `PointerCursorModule.kt` to attach its pass-through `PointerCursorOverlayView` across all active window `DecorView`s (including React Native `<Modal>` dialog windows).
- **Zero-quota local Android CI builds:** Switched `.github/workflows/android-apk.yml` to `eas build --local` directly on GitHub Actions runners so Android APK releases consume zero Expo cloud build turns, while making iOS cloud builds opt-in (`ENABLE_EAS_IOS_BUILD=true`).

## Version 1.3.4 (Android Version Code: 23, iOS Build: 19)

### Hotfix Summary
- **Fixed in-app keyboard self-closing immediately on focus across all screens:** `ThemedTextInput`'s unmount cleanup `useEffect` depended on the full `appKeyboard` context object instead of the stable `blurInput` callback. Every call to `focusInput()` updated `activeSession`, producing a new context reference that triggered the cleanup effect and immediately called `blurInput(inputId)` on the same render commit, closing the keyboard as soon as you tapped any input (login, signup/register, forgot password, expense/income/budget/savings forms, and modals).
- **Fixed keyboard layering inside modals:** Rendered `AppKeyboardSheet` inside `AnimatedSheetModal` so the themed in-app keyboard appears above Android `<Modal>` dialog windows rather than behind them.

# Expense Tracker Release Notes

## Version 1.3.3 (Android Version Code: 22, iOS Build: 18)

Hotfix release resolving the in-app touch keyboard self-dismissal on Android and extending native Bluetooth mouse cursor rendering across 100% of the Android window.

### Highlights
- **Fix In-App Keyboard Opening:** Removed `Keyboard.dismiss()` from `AppKeyboardContext.focusInput` (which previously blurred the newly focused `TextInput` on Android and immediately closed `AppKeyboardSheet`), added `onPressIn` re-open support in `ThemedTextInput`, and raised the keyboard sheet overlay to `zIndex: 99999` / `elevation: 64`.
- **Full-Window Android Pointer Cursor:** Upgraded `PointerCursorModule.kt` with a topmost transparent pass-through `PointerCursorOverlayView` (`onResolvePointerIcon`) attached to `DecorView` so custom Bluetooth mouse and stylus cursors render across 100% of the screen—over buttons, cards, scroll views, and text inputs—without intercepting touches or scroll events.

## Version 1.3.2 (Android Version Code: 21, iOS Build: 17)

Input ergonomics, hardware pointer, biometric compatibility, and crash-resilience release for Expense Tracker Mobile.

### Highlights
- **App-Owned Touch Keyboard Override (#153):** Replaced the OS soft keyboard across all `ThemedTextInput` fields on Android, iOS, and touch web devices (`showSoftInputOnFocus={false}`) with a theme-aware `AppKeyboardSheet` supporting QWERTY, symbols, email quick chips, numeric/decimal keypads, haptic feedback, and Android hardware Back dismissal.
- **Native Android PointerCursor Module (#154):** Added `mobile/modules/pointer-cursor` (`PointerCursorModule.kt`) using Android API 24+ `PointerIcon` so Bluetooth/USB mice, trackpads, and styluses render live `luxe`, `minimal`, `high-contrast`, and user-uploaded custom cursors on mobile devices.
- **Dynamic Face Unlock & Fingerprint Biometrics (#152):** Dynamically detects enrolled hardware (`Face Unlock`, `Fingerprint`, or `Face or Fingerprint`) with matching icons and passes `biometricsSecurityLevel: 'weak'` to `expo-local-authentication` so Android Class 2 Face Unlock works alongside Class 3 Fingerprint.
- **Self-Healing Crash Recovery (#151):** Isolated screen-level crashes inside an inner `ErrorBoundary` below `UpdateProvider` / `UpdateBanner` and added a direct **Open releases** recovery action so users can download fixed APKs even if a screen throws.
- **Tests & Documentation:** Expanded Jest unit test coverage (`appKeyboardContext.test.ts`, `mobileHardeningCoverage.test.ts`) and updated `mobile/README.md` and `mobile/modules/pointer-cursor/README.md`.

## Version 1.3.1 (Android Version Code: 20, iOS Build: 16)

Hotfix release resolving the Android `NavigationContainer` context crash on boot and hardening navigation architecture checks.

### Highlights
- **Fix Android boot crash (#148):** Replaced `@react-navigation/native`'s `useIsFocused` with an `expo-router`-backed `useScreenFocused` hook across `DashboardScreen`, `useProfileController`, `useAddExpenseScreen`, and `useSubscriptionsController`.
- **Clean dependency tree:** Removed `@react-navigation/native` from `mobile/package.json` and refreshed `mobile/package-lock.json` (`513b068`) to eliminate duplicate `@react-navigation/core` runtime contexts.
- **Architectural guard (#150):** Added `mobile/__tests__/navigationContextGuard.test.ts` to fail CI if `@react-navigation/*` imports or dependencies are reintroduced alongside `expo-router`.

## Version 1.3.0 (Android Version Code: 19, iOS Build: 15)

A flagship release unifying all platform surfaces on `v1.3.0` (Spring Boot `4.2.1`, Java `27`, Apache POI `6.0.0`, OpenPDF `4.0.0`, Expo SDK `58`, React Native `0.88`, Python `3.14`) with upgraded executive exports, adaptive desktop/mouse ergonomics, and a neobank redesign.

### Highlights
- **Executive Excel & PDF Exports:** Upgraded Income Excel workbooks to a 2-sheet Apache POI 6.0.0 BI layout (`Executive Overview` + `Incomes`) with live `SUMIF`/`SUMIFS`/`COUNTIFS` KPIs, native XDDF column & doughnut charts, and amber `CUSTODY` highlights; upgraded Income and Financial Statement PDFs to the OpenPDF 4.0.0 private-banking editorial design with KPI strips, vector category/source & goal progress bars, and running page footers.
- **Adaptive Desktop, Keyboard, Mouse & Custom Cursors:** Added 2-column responsive tablet/desktop layouts, collapsible adaptive navigation rail, full keyboard and wired/wireless mouse keymappings (context menus, middle-click, scroll-wheel navigation, hover/touch tooltips), and built-in plus user-uploaded custom mouse cursors.
- **Modern Neobank Redesign:** Rebuilt Dashboard Overview, Analytics charts (interactive tap-to-focus donut, 7D/14D/30D velocity spline, clean Budget vs Actual), and categorized Settings with quick-filter pills.
- **Interactive Restricted-Settings Wizard:** Step-by-step Android 13+ notification capture guide with App Info visual tutorial, direct Settings deep-links, and automatic live verification on return.
- **Full Multi-Color Theme Engine:** 24-sector circular-mean wallpaper palette extractor propagated consistently across Web and Mobile (login, dashboard, charts, alerts, and destructive actions).
- **Semantic Category Deduplication:** Backend, Web, and Mobile canonical alias resolution prevents duplicate semantic categories.
- **Fluid Animations & Transitions:** Enabled smooth tab shifts, stack transitions, tuned spring choreography on mobile, and GPU-accelerated view/card/modal transitions on web.

## Version 1.2.0 (Android Version Code: 18, iOS Build: 14)

A reliability, theming, security and E2E polish release across the mobile app, web Command Studio, zero-JS `/lite` app, and Spring Boot / Python ML backend.

- **Web & mobile theme engine overhaul**: Adaptive wallpaper extraction now preserves semantic inflow/outflow colors, enforces WCAG >= 4.5:1 contrast on dark/light surfaces, auto-computes readable button ink (`--btn-ink`), clamps mobile extracted accent lightness, clears stale custom font families cleanly across cloud sync, applies CSS wallpaper blur on web, syncs theme/font dropdowns, and uses the active currency symbol in typography previews.
- **Expo Web login & layout**: Added `Platform.OS === 'web'` storage handling (`localStorage` + memory fallback) so sign-in and session persistence work without `SecureStore` errors, and adjusted bottom tab bar height/line-height so labels never clip on web.
- **Reports & custody accuracy**: Excel range exports now use `from`, `to`, and the user's currency (instead of defaulting to `Rs.`), add a `Kind` column marking `CUSTODY (Excluded)` deposits, populate `Frequency`, and exclude custody from `TOTAL INFLOW` via `SUMIF` with evaluated cached totals. Zero-JS `/lite` switched to HTML5 Standards Mode and tags custody rows `[SAFEKEEPING · EXCLUDED]`.
- **Dashboard & UX fixes**: Single pill toggle alignment on login (`Keep me logged in`), closed modal `visibility: hidden` + focus blur (zero `aria-hidden` warnings), 3D Outflow Ring center/legend rounding parity, dynamic `Min`/`Max` currency placeholders, `BudgetStatusDto.limit`/`spent` support in Actionable Insights (`Near Limit` & `Over Limit`), deduplicated boot `/api/ml/health` checks, ML offline guard suppressing `409` console noise while typing, and single-line `/day`/`/mo` metrics on `390px` screens.
- **Security hardening**: Newly issued JWTs bind a numeric `uid` claim so deleting an account and re-registering with the same email cannot reuse an old token; rejected or deleted-account cookie sessions now clear stale `ET_SESSION`, `ET_CSRF`, and `ET_LITE_SESSION` cookies.
- **Architecture & quality gates**: Modular SOLID refactoring across backend (`@ConfigurationProperties`, `Clock`), ML Python (expanded 11-rule Ruff gate + clean `master_pipeline.py` passing `81` pytest tests), web (`8` plug-and-play dashboard plugins), and mobile (`ThemeStudioModal` split into focused tabs).

---

## Version 1.1.1 (Android Version Code: 17, iOS Build: 13)

An updates, sign-in and clean-up release for the mobile app, with matching server and web changes. It also replaces the earlier 1.1.0 download, which had been re-published from a newer commit than its tag.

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

## Version 1.1.0 (Android Version Code: 16, iOS Build: 12)

A stability, security and design release covering everything since 1.0.13.

- **Notification capture**: better capture reliability and transaction parsing from bank and UPI notifications.
- **Navigation**: a dedicated bottom navigation bar, an action sheet and a device switcher.
- **Adaptive layouts**: responsive from 180 px watches to 8K displays, plus a full-featured retro and feature-phone web version with sign-in, budgets, goals, reports and sync.
- **Sessions and appearance**: expired sessions sign you out cleanly, theme and wallpaper choices persist, and error messages are clearer.
- **Security (server)**: failed password-reset and one-time-code attempts now count and lock correctly, passkey challenges can no longer be replayed, a stored cross-site scripting hole in the HTML monthly report is closed, no account is ever created with a default admin password, full-database exports need a Super Admin and PIN and are audited, the rate limiter is memory-bounded, and client addresses in logs can no longer be forged.
- **Money maths**: budget alerts subtract reimbursements like the budget screen, range reports place salary in the month it counts toward, Excel totals match the PDF, and the doubled percent sign in insights is fixed.
- **Reliability**: backups run once instead of twice, snapshot encryption streams instead of loading whole files into memory, scheduled jobs no longer starve live requests of database connections, recurring items are processed one at a time and respect goal status and end dates, and the fallback database starts cleanly during a Neon outage.
- **Admin**: clearer admin roles, correct platform totals, and disabled users are shown as disabled.
- **Under the hood**: Expo SDK 58 alignment and dependency updates, plus hardening of the ML service.

---

## Version 1.0.13 (Android Version Code: 15, iOS Build: 11)

A theming and polish release.

- **Better palettes**: wallpaper colours are extracted across several hues instead of one, removing the monochrome look from cards, shadows and elements.
- **Custom themes**: create, edit and delete your own themes, and the calculator follows the palette.
- **Website clean-up**: layout, styling and behaviour separated into their own files, with fixes for contrast, search focus and theme-toggle behaviour.
- **Security**: dependency vulnerabilities fixed in logback, json-smart, asm and android-json.

---

## Version 1.0.12 (Android Version Code: 14, iOS Build: 10)

A receipt-scanning release for the mobile app.

- **Honest scan results**: a failed scan now says what went wrong (offline, timed out, session expired, file too large, nothing readable) instead of showing a sample receipt.
- **Smaller uploads**: photos are resized to at most 1600 px wide and rotated correctly on the phone before they are sent, so scans start sooner.
- **More patient**: the scan waits up to 60 seconds for a slow server.
- **Server updates that go with it**: large photos, profile pictures and file imports are accepted up to 60 MB (they were refused above 1 MB), and text recognition runs faster.

---

## Version 1.0.11 (Android Version Code: 13, iOS Build: 9)

A theming and polish release for the mobile app.

- **Palette-aware colours**: chart and category colours no longer come from the wallpaper image; they follow your theme colours.
- **Separate gradient**: Primary Brand and Primary Gradient are independent choices in the theme studio.
- **Readable on any palette**: buttons, chips, badges, avatar, calculator and spinners pick a readable text colour for the palette in use.
- **Themed components**: progress bars and the offline banner follow the theme.
- **Dependencies**: TypeScript 7, updated Expo packages and tooling.

---

## Version 1.0.10 (Android Version Code: 12, iOS Build: 8)

A data-safety release for the mobile app.

- **Safety copy**: the ledger cached on the phone is copied aside before the first network sync and kept if the server later returns far less data. It survives sign-out and expired sessions.
- **Restore to server**: Compare with server, Restore to server (uploads only what is missing and verifies afterwards), Export device copy (works offline) and Import device copy file, all on the Export / Import screen.
- **Duplicate protection**: exact matches are skipped; records the server holds in an edited form are left alone unless you choose to include them.
- **Prompts**: a dashboard banner when the phone holds more than the server, and an offline export link on the sign-in screen.
- **Backend**: snapshot backups no longer commit when only log-like tables change, and are throttled; a restore no longer overwrites unmerged fallback writes.
- **Fix**: Record Expense buttons no longer clip on very narrow phones.

---

## Version 1.0.9 (Android Version Code: 11, iOS Build: 7)

A major performance and cross-platform release focused on **zero-latency theme switching, scroll context isolation for infinite virtualized transaction ledgers, accurate ledger loading lifecycle states, iOS Retina scrollbar gutter separation, and strict iOS App Store & sandbox compliance**.

---

### Key Highlights

#### 1. Instant, Zero-Latency Theme Switching (Parity with Web)
- **Eliminated Route Screen Fades**: Removed React Navigation stack animation delays by configuring `animation: 'none'` on the root tab router (`(tabs)` in `_layout.tsx`) and tab bar navigator (`_layout.tsx`). Previously, theme color switches triggered full 180ms screen fade transitions simulating lag.
- **Immediate Touchdown Response**: Upgraded `ThemeToggleBtn` to a high-priority `Pressable` with `onPressIn` and `hitSlop={8}`, triggering the theme toggle instantaneously at $t = 0\text{ ms}$ upon contact rather than waiting for touch release.
- **Zero Transition Overhead**: Removed the 180ms synthetic rotation animation from the theme toggle icon for immediate visual state toggling.
- **GPU Offloading & Memoization**: Wrapped `AmbientAura.tsx` in `React.memo` and decoupled it from `AuthContext` to prevent expensive background blur re-renders and GPU contention during theme toggles. Memoized `LoansSection.tsx` and auth context getters.

#### 2. Infinite Virtualized Ledger & Accurate Loading States
- **Clean ScrollContext Isolation**: Isolated the inner transaction `FlatList` in `DashboardLedger.tsx` by wrapping it in `<ScrollContext.Provider value={null}>` via `(ScrollView as any).Context`. This permanently eliminates the React Native warning:
  > *VirtualizedLists should never be nested inside plain ScrollViews with the same orientation...*
- **Accurate Loading Lifecycle Indicator**: Fixed premature display of the final state footer. While transactions are in-flight (`isLoading` or `isRefreshing`) or dynamically streaming more rows on scroll, the list displays an active spinner with `"Loading transactions..."` or `"Loading more transactions..."`.
- **True End-of-Transactions Indicator**: The final banner (`— ✓ ALL {N} TRANSACTIONS LOADED —`) is strictly and exclusively rendered when network fetching is complete and all records have been loaded into view.
- **Progressive Stream Loading**: Displays an initial batch of 25 records and smoothly auto-expands as the user scrolls (`onEndReached`), combining ultra-fast initial render times with seamless infinite scroll.
- **Clipped Container Fix**: Increased container bottom padding (`paddingBottom: 16`) so the final transaction card and footer are fully visible with ample clearance above the bottom border.

#### 3. iOS Platform Fidelity & Sandbox Safeguards
- **Scrollbar Separation Gutter**: Adjusted inner ledger scrolling margins (`paddingRight: 14`) to provide a clean 5px gutter from the gold custom scrollbar track (`right: 3, width: 6`), preventing visual card clipping on high-DPI iOS Retina and Android displays.
- **iOS Nested Scroll Trap Prevention**: Added `bounces={false}` and `overScrollMode="never"` to inner list containers to prevent nested scroll traps and momentum conflicts on iOS.
- **Face ID Usage Compliance**: Added explicit `NSFaceIDUsageDescription` to `ios.infoPlist` in `app.json` for biometric authentication compliance.
- **iOS 14+ Pasteboard Privacy Protection**: Guarded SMS clipboard reading with `if (Platform.OS !== 'android') return;` to prevent unnecessary "Expense Tracker pasted from clipboard" privacy banners on iOS.
- **In-App Update Policy Alignment**: In-app binary updates automatically direct to Safari or TestFlight on iOS, complying with Apple App Store review guidelines prohibiting third-party executable downloads.

---

### Release Artifacts & Specifications (v1.0.9)

| Attribute | Details |
| :--- | :--- |
| **Mobile App Version** | `1.0.9` |
| **Android Version Code** | `11` |
| **iOS Build Number** | `7` |
| **Package ID** | `com.yoge.expensetracker` |
| **iOS Bundle Identifier** | `com.yoge.expensetracker` |
| **Backend Framework** | Spring Boot 4.1.1 (Java 27 preview / 21) |
| **ML Engine** | PyTorch / scikit-learn / Hugging Face Hub |

---

## Version 1.0.5 (Android Version Code: 7)

A major release focused on **profile picture synchronization across web & mobile, dual-mode OCR receipt scanning (file browsing + live camera), resilient low-power background export/import processing, 50MB multipart limits, and modernized 2026 asynchronous scheduling**.

---

### Key Highlights

#### 1. Profile Picture Synchronization & Management
- **Cross-Surface Avatar Parity**: Mobile app now fetches and displays user avatars directly from `GET /api/users/{userId}` (synced with Google OAuth and custom web profiles).
- **Proactive Lifecycle Syncing**: User profile pictures update automatically on app launch, dashboard focus (`useFocusEffect`), and pull-to-refresh actions Corp.
- **In-App Mobile Avatar Editor**: Added an interactive camera badge and avatar editor modal in the mobile Settings screen allowing users to preview, set, update, or remove profile image URLs.
- **Backend Persistence**: Updated `UpdateProfileRequest` and `UserController` to validate and persist `profilePictureUrl` in the database.

#### 2. Dual-Mode Tesseract OCR Receipt Ingestion
- **Device File Browsing**: Removed hardcoded `capture="environment"` attribute, enabling users on mobile and desktop to browse photos and documents from device storage and galleries.
- **Dedicated Actions**: Provided distinct **\"Browse Receipt\"** and **\"Take Photo\"** buttons in the receipt scan interface for clear user intent.
- **Multi-Tax Extraction**: Preserved client-side WebAssembly OCR extraction for line items, amounts, merchants, and tax structures (CGST, SGST, IGST, VAT).

#### 3. Resilient Bulk Export/Import for Large Ledgers
- **Low-Power Task Persistence**: In-flight export and import job states are continuously persisted to `AsyncStorage` (`@expense_tracker_active_transfer_job`).
- **OS Suspension & Wake Recovery**: Added `AppState` listeners to seamlessly restore transfer cards and progress percentages when the device resumes from background suspension, screen lock, or OS low-power modes.
- **Chunked Memory Processing**: Replaced monolithic joins with chunked row serialization (`CHUNK_SIZE = 2500`) and event-loop yielding (`await new Promise(r => setTimeout(r, 0))`), preventing JavaScript heap spikes (OOM) and OS watchdog kills when exporting thousands or lakhs of transactions.

#### 4. File Upload Limits
- **50MB Multipart Threshold**: Increased Spring Boot multipart file upload limits (`spring.servlet.multipart.max-file-size=50MB`, `spring.servlet.multipart.max-request-size=60MB`) to accommodate high-volume ledgers exceeding 500,000+ transaction rows.

#### 5. 2026 Runtime Standards & Modernized Scheduling
- **`requestIdleCallback` Scheduler**: Completely replaced deprecated `InteractionManager.runAfterInteractions` with a standard cooperative idle task scheduler pattern and asynchronous fallbacks.
- **Clean Deprecation Log**: Fully resolved all deprecation warnings under React Native 0.86+ and Expo SDK 57.

---

### Release Artifacts & Specifications (v1.0.5)

| Attribute | Details |
| :--- | :--- |
| **Mobile App Version** | `1.0.5` |
| **Android Version Code** | `7` |
| **iOS Build Number** | `6` |
| **Package ID** | `com.yoge.expensetracker` |
| **iOS Bundle Identifier** | `com.yoge.expensetracker` |
| **Backend Framework** | Spring Boot 4.1.1 (Java 27 preview / 21) |
| **ML Engine** | PyTorch / scikit-learn / Hugging Face Hub |

---

## Version 1.0.4 (Android Version Code: 6)

A major release focused on **bulk notification clearing, instant touch search responsiveness, verified ML model retraining loops & Hugging Face Hub synchronization, theme transition perfection, and executive financial reporting** Corp.

---

### Key Highlights

#### 1. Notification Management (Web & Mobile)
- **Clear All Notifications**: Users can now clear their entire notification inbox with a single action on both the website dashboard and mobile app Corp.
- **Backend Bulk Clearing**: Added `@DeleteMapping` at `/api/notifications/user/{userId}` calling `AppNotificationRepository.deleteByUser(User user)`.
- **Instant Badge Counter Synchronization**: Cleared notifications immediately update the bell badge count and notification trays in real-time.
- **Safety Safeguard**: Confirmation dialogs prevent accidental bulk deletion on mobile (`useAlert()`) and desktop web.

#### 2. Search UX & Keyboard Responsiveness
- **Single-Tap 'X' Clearing**: Fixed search bar clear button in the mobile app where tapping the **X** icon previously retracted the keyboard instead of clearing text.
- **Handled Tap Persistence**: Added `keyboardShouldPersistTaps="handled"` on scroll views and currency picker modals, combined with `onPressIn` and expanded hit slop.

#### 3. Machine Learning & Automated Model Publishing
- **SMS Financial Categorization**: Wired automated SMS listeners for credit/inflow and debit transactions to the Hugging Face hosted ML inference service.
- **Model Training Loops**: Verified end-to-end dataset preparation, stratified splitting, TF-IDF / Transformer training, evaluation gates, and metadata manifest generation.
- **Hugging Face Repository Publishing**: Verified candidate evaluation gates (accuracy & macro F1 thresholds), automated branch creation, and artifact upload to the model repository (`Yoge-2004/expense-intelligence-model`) and serving Space restart.
- **Test Suite Health**: All 51 ML pytest tests passing seamlessly with headless Agg plotting backend.

#### 4. Visual & Financial Export Refinements
- **Theme Switcher Rotation**: Corrected 360-degree rotation animation so the dark-mode moon icon remains upright instead of inverting to -180 degrees.
- **Excel Formatting**: Formatted Savings Retention Rate percentage accurately in executive Excel workbooks.
- **Code Cleanliness**: Cleaned modern Java 21 inspections in `ExportServiceImpl` (`getFirst()`, record classes, unused style methods).

---

### Release Artifacts & Specifications (v1.0.4)

| Attribute | Details |
| :--- | :--- |
| **Mobile App Version** | `1.0.4` |
| **Android Version Code** | `6` |
| **iOS Build Number** | `5` |
| **Package ID** | `com.yoge.expensetracker` |
| **iOS Bundle Identifier** | `com.yoge.expensetracker` |
| **Backend Framework** | Spring Boot 4.1.1 (Java 27 preview / 21) |
| **ML Engine** | PyTorch / scikit-learn / Hugging Face Hub |
