# ExpenseTracker Mobile Design System

Durable source of truth for the React Native / Expo app (`mobile/`), aligned to `mobile/constants/theme.ts` and `mobile/constants/themeTypography.ts`.

## App Read
- **Product:** Personal-finance ledger (`ExpenseTracker`) for daily income, expenses, budgets, subscriptions, savings goals, and friend loans.
- **Audience & context:** One-handed daily phone use on Android and iOS, web best-effort.
- **Posture:** `unified-brand` (**Ledger & Lumina**) with Material 3 Expressive tonal layering and docked bottom navigation.
- **Dials:** `DESIGN_EXPRESSION: 6` · `MOTION_INTENSITY: 4` · `VISUAL_DENSITY: 5`

## SAFE / RISK Register
- **SAFE:** Clear semantic money colors reserved for money flow (Income/Surplus `#1E7A50` light / `#57CA95` dark, Expense/Deficit `#B83248` light / `#F27B8E` dark, Budget caution `#9A5F10` light / `#EBB859` dark); keep light-mode money colors on cards (`#FCF7FB`, ≥ 5.0:1) rather than directly on `bg` (`#E3D4E2`). Docked 4-tab bar (`Home`, `Add`, `Subscriptions`, `Profile`); `>= 48dp` Android / `>= 44pt` iOS touch targets; tabular numerals (`numeric`) on every amount.
- **RISK 1 — Ledger & Lumina Plum (`#6D3B5E` / `#DAA5CB` primary + `#8E6546` / `#D2AA87` warm bronze) on Plum-Tinted Light / Plum-Black Dark (`#E3D4E2` / `#110A14`):** Separates brand actions (plum & bronze) from money flow (emerald inflows / crimson outflows / amber caution). User-assignable category palette (`paletteColors`) includes high-distinction hues such as `#A78BFA`, `#C084FC`, and `#6D28D9` for multi-category charts and chips.
- **RISK 2 — Material 3 Tonal Elevation:** Hierarchy comes from layered surfaces (`#E3D4E2 → #FCF7FB → #FDF9FC` light; `#110A14 → #2C1F33 → #362640` dark, giving 1.25:1 `bg → card` and 1.12:1 `card → surface` in dark mode) with hairline borders (`c.border`) only where separation needs reinforcement.
- **RISK 3 — Expressive Shape Contrast:** Pill CTAs and chips (`radius.pill: 999`), rounded tonal cards (`radius.lg: 16` / `radius.xl: 20`), bottom sheets (`radius.sheet: 26`), structured inputs (`radius.md: 12`), and compact elements (`radius.sm: 8`).
- **Coherence Resolution:** Default font preset (`FontPresets.grotesk`) uses `HankenGrotesk_700Bold` / `HankenGrotesk_600SemiBold` for display titles, `HankenGrotesk_400Regular`–`700Bold` across UI controls and rows, and `IBMPlexMono_400Regular`–`600SemiBold` for numeric metadata. Optional `fraunces` preset (`Fraunces_600SemiBold`) is selectable in Theme Studio.

## Token Locations
- Colors, contrast helpers, semantic `on*` tokens: `mobile/constants/theme.ts`
- Typography presets, `spacing`, `radius`, `hitSlop`: `mobile/constants/themeTypography.ts`
- Runtime dynamic theme & cloud appearance sync: `mobile/context/PreferencesContext.tsx`
- Static-font-safe text primitives (`numeric`, `display`): `mobile/components/primitives/ThemedText.tsx`
- Quick Calculator event bus (header trigger, no overlapping FAB): `mobile/utils/calculatorEvents.ts`

## Nav Read
- Auth group: `/login`, `/register`, `/forgot-password`
- Tabs (4): `Home` (`index`) · `Add` (`add-expense`) · `Subscriptions` (`subscriptions`) · `Profile` (`profile`)
- Secondary routes: `/notifications`, `/capture`
