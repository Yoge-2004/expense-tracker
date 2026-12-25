# ExpenseTracker Mobile Design System

Durable source of truth for the React Native / Expo app (`mobile/`).

## App Read
- **Product:** Personal-finance ledger (`ExpenseTracker`) for daily income, expenses, budgets, subscriptions, savings goals, and friend loans.
- **Audience & context:** One-handed daily phone use on Android and iOS, web best-effort.
- **Posture:** `unified-brand` with **Material 3 Expressive** tonal layering and docked bottom navigation.
- **Dials:** `DESIGN_EXPRESSION: 6` · `MOTION_INTENSITY: 4` · `VISUAL_DENSITY: 5`

## SAFE / RISK Register
- **SAFE:** Clear semantic money colors strictly reserved for money flow (Income/Surplus emerald, Expense/Deficit crimson, Budget caution amber); docked 4-tab bar (`Home`, `Add`, `Subscriptions`, `Profile`); `>= 48dp` Android / `>= 44pt` iOS touch targets; tabular numerals (`numeric`) on every amount; `Hanken Grotesk` UI + `IBM Plex Mono` numeric metadata.
- **RISK 1 — Velvet Plum & Pistachio (`#6D3B5E` / `#DAA5CB` primary + `#8E6546` / `#D2AA87` warm bronze) on Pistachio Mist / Organic Charcoal (`#F3F5F0` / `#121413`):** Zero blue, zero cream/terracotta, zero AI indigo/violet. Separates editorial brand actions (plum & bronze) from money flow (sage emerald inflows / rose crimson outflows / ochre caution).
- **RISK 2 — Material 3 Tonal Elevation instead of wireframe borders:** Hierarchy comes from layered surfaces (`#F3F5F0 → #EFE8F0 → #FFFFFF` light; `#121413 → #1B1E1C → #281F27` dark) with hairline dividers only inside grouped lists. *Cost:* shadows remain minimal and surface contrast steps must be preserved in both modes.
- **RISK 3 — Expressive Shape Contrast:** Pill CTAs and chips (`radius.pill: 999`), rounded tonal cards (`radius.lg: 20` / `radius.xl: 24`), structured inputs (`radius.md: 12`). *Cost:* consistent role-based radii across every screen.
- **Coherence Resolution:** Reserve `Fraunces` optical serif strictly for hero balances and primary brand/screen display titles while keeping `Hanken Grotesk` across all controls, rows, and labels.

## Token Locations
- Colors, spacing, radius, hitSlop, font presets: `mobile/constants/theme.ts`
- Runtime dynamic theme & cloud appearance sync: `mobile/context/PreferencesContext.tsx`
- Static-font-safe text primitives (`numeric`, `display`): `mobile/components/ThemedText.tsx`
- Quick Calculator event bus (header trigger, no overlapping FAB): `mobile/utils/calculatorEvents.ts`

## Nav Read (unchanged)
- Auth group: `/login`, `/register`, `/forgot-password`
- Tabs (4): `Home` (`index`) · `Add` (`add-expense`) · `Subscriptions` (`subscriptions`) · `Profile` (`profile`)
- Secondary routes: `/notifications`, `/capture`

