# Mobile & Adaptive Desktop Architecture Guide

The cross-platform client (`mobile/`) is built with **React Native, Expo SDK, React 19, and strict TypeScript**, delivering a unified **Velvet Plum & Pistachio / Organic Charcoal** experience across phones, foldables, tablets, ChromeOS, and resizable desktop windows.

## 1. Directory Architecture

```text
mobile/
├── app/                     # Expo Router file-based routes
│   ├── _layout.tsx          # Root providers (Auth, Preferences, Alert, Update, ErrorBoundary)
│   ├── (tabs)/              # Authenticated adaptive shell (bottom bar / rail / drawer)
│   │   ├── _layout.tsx      # Adaptive navigation switcher backed by useWindowSizeClass()
│   │   ├── index.tsx        # Dashboard & ledger command center
│   │   ├── add-expense.tsx  # Expense, income, budget, goal & OCR receipt capture
│   │   ├── subscriptions.tsx# Recurring rules & subscription governance
│   │   └── profile.tsx      # Security PIN, passkeys, appearance studio & exports
│   ├── login.tsx / register.tsx / forgot-password.tsx
│   ├── capture.tsx          # Live receipt camera & SMS/notification debit capture
│   └── notifications.tsx    # In-app notification inbox & category preferences
├── components/              # Reusable UI primitives, charts, forms & dashboard sections
├── constants/               # Design tokens (theme.ts), motion springs (motion.ts), auth keys
├── context/                 # AuthContext, PreferencesContext, AlertContext, UpdateContext
├── hooks/                   # useWindowSizeClass, useDesktopInteractions, form & data hooks
├── services/                # REST API client, ledgerVault (offline), receiptOcr, notifications
└── __tests__/               # Jest + React Native Testing Library unit & screen tests
```

## 2. Material 3 Adaptive Breakpoints (`useWindowSizeClass`)

All screens adapt reactively via `mobile/hooks/useWindowSizeClass.ts`, which tracks `useWindowDimensions()` and computes both width/height size classes and chrome geometry:

| Width Class | Breakpoint | Navigation Chrome | Reserved Width | Typical Devices |
| --- | --- | --- | --- | --- |
| `compact` | `< 600px` | Bottom Tab Bar (`bottom`) | `0px` | Phones (portrait) |
| `medium` | `600px – 839px` | Navigation Rail (`rail`) | `84px` | Foldables (unfolded), small tablets |
| `expanded` | `840px – 1199px` | Persistent Drawer (`drawer`) | `228px` | Tablets (landscape), compact desktop windows |
| `large` | `1200px – 1599px` | Persistent Drawer (`drawer`) | `228px` | Laptops, desktop monitors |
| `extraLarge` | `>= 1600px` | Persistent Drawer (`drawer`) | `228px` | Ultrawide & 4K monitors |

### Example: Building an Adaptive Screen

```tsx
import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useWindowSizeClass } from '../hooks/useWindowSizeClass';

export function AdaptiveSummaryGrid({ children }: { children: React.ReactNode }) {
  const { widthClass, contentWidth, navigationMode } = useWindowSizeClass();

  const columns =
    widthClass === 'compact' ? 1 : widthClass === 'medium' ? 2 : 3;

  return (
    <View
      style={[
        styles.grid,
        {
          maxWidth: Math.min(contentWidth, 1280),
          flexDirection: columns === 1 ? 'column' : 'row',
        },
      ]}
      accessibilityHint={`Adaptive ${navigationMode} layout with ${columns} columns`}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { width: '100%', gap: 16, alignSelf: 'center' },
});
```

## 3. Core Services & Production Patterns

| Service | File | Responsibility |
| --- | --- | --- |
| API Transport | `services/api.ts` | Authenticated Axios/fetch wrapper with automatic token injection, retry backoff, and structured `ApiError` normalization. |
| Offline Ledger Vault | `services/ledgerVault.ts` | Local encrypted/persisted queue that caches ledger snapshots and replays offline mutations once connectivity returns. |
| Receipt OCR | `services/receiptOcr.ts` | Captures receipt photos, extracts totals/merchants, and pre-fills `useExpenseForm`. |
| Notification Capture | `services/notificationCapture.ts` | Parses bank/UPI debit notifications via `services/debitParser.ts` into draft expenses. |
| Push & Inbox | `services/notifications.ts` | Registers Expo Push tokens, syncs inbox read state, and manages per-category mute settings. |
| Background Transfers | `services/transferJobs.ts` | Submits async Excel/PDF export and CSV/XLSX import jobs (`HTTP 202`) that survive app backgrounding. |

### Example: Calling the Typed API Service

```ts
import { api } from '../services/api';

async function logExpense(userId: number) {
  const created = await api.post(`/api/expenses/user/${userId}`, {
    description: 'Chennai Metro Pass',
    amount: 450,
    date: '2026-12-26',
    categoryName: 'Transport',
  });
  return created.data;
}
```

## 4. Quality Gates & Testing

```bash
cd mobile
npx tsc --noEmit     # Strict TypeScript check
npm run lint         # ESLint flat config
npm test             # Jest test suite
```
