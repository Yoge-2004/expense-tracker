/**
 * @file helpGuideSections.ts
 * @description Static walkthrough section metadata for HelpGuideModal.
 */

import type { Ionicons } from '@expo/vector-icons';

export interface GuideSection {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  badge: string;
  summary: string;
  bullets: string[];
}

export const HELP_GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'dashboard',
    icon: 'speedometer-outline',
    title: '1. Dashboard & cash flow hero',
    badge: 'Basics',
    summary: 'An instant pulse of your monthly and all-time financial position.',
    bullets: [
      'Total inflow: sum of salaries, freelance payouts, and earned income.',
      'Total outflow: sum of expenses, bills, and recurring subscriptions.',
      'Net cash flow: surplus or deficit with live sparkline trajectory and split bar.',
      'Interactive tiles: tap Safe / day or Daily burn for Analytics, or Top spend to filter Activity.',
    ],
  },
  {
    id: 'transactions',
    icon: 'swap-horizontal-outline',
    title: '2. Logging inflows & expenses',
    badge: 'Transactions',
    summary: 'Track every entry with multi-color categories and instant actions.',
    bullets: [
      'Add tab: record expenses, incomes, savings goals, or budgets cleanly.',
      'Swipe actions: swipe rows right to edit or left to delete with haptic feedback.',
      'Stream tabs: switch between All, Outflows, and Inflows right above Activity.',
      'Recurring bills: flag repeating expenses to track upcoming renewals.',
    ],
  },
  {
    id: 'gestures',
    icon: 'hand-left-outline',
    title: '3. Touch gestures & shortcuts',
    badge: 'Gestures',
    summary: 'Move through your ledger quickly with tactile gestures.',
    bullets: [
      'Swipe row right: quick edit any transaction.',
      'Swipe row left: delete confirmation with warning haptic.',
      'Tap a row: convert/link to loan, edit, or delete.',
      'Swipe Activity tabs: slide horizontally across All / Outflows / Inflows.',
      'Stealth privacy mode: tap the eye icon in the header to mask balances.',
      'Pull to refresh: pull down on Home or Subscriptions to trigger the live sync ribbon.',
    ],
  },
  {
    id: 'notifications',
    icon: 'notifications-outline',
    title: '4. Alerts & auto-capture',
    badge: 'Automation',
    summary: 'Record bank SMS and UPI payments automatically on Android APK builds.',
    bullets: [
      'Guided setup: Profile -> Alerts walks through Restricted Settings, SMS, Notification Access, and Battery.',
      'Background sync: Android JobScheduler retries queued alerts automatically once online.',
      'Privacy first: OTPs and personal chats are ignored on device.',
    ],
  },
  {
    id: 'envelopes',
    icon: 'wallet-outline',
    title: '5. Budgets & savings goals',
    badge: 'Planning',
    summary: 'Set spending guardrails and track savings milestones.',
    bullets: [
      'Category budgets: assign monthly or custom interval limits.',
      'Visual warnings: bars shift smoothly toward amber and rose as limits approach.',
      'Savings goals: record quick deposits directly from Subscriptions or Goals.',
    ],
  },
  {
    id: 'exports',
    icon: 'document-text-outline',
    title: '6. Spreadsheets & backups',
    badge: 'Reporting',
    summary: 'Export audit-ready financial reports and restore safely anytime.',
    bullets: [
      'Excel workbook: multi-sheet export with native formulas and AutoFilters.',
      'PDF statement: clean printable monthly performance report.',
      'Two-way CSV/Excel backup: export and re-import with fuzzy header matching.',
    ],
  },
  {
    id: 'security',
    icon: 'shield-checkmark-outline',
    title: '7. Biometrics & recovery PIN',
    badge: 'Security',
    summary: 'Keep your financial ledger protected with hardware-backed controls.',
    bullets: [
      'Biometric unlock: protect access with Face ID or Fingerprint.',
      '6-digit recovery PIN: zero-email password reset when email OTP is unavailable.',
    ],
  },
  {
    id: 'calculator',
    icon: 'calculator-outline',
    title: '8. Calculator & bill splitter',
    badge: 'Tools',
    summary: 'Split group expenses and convert currencies without leaving the app.',
    bullets: [
      'Quick launch: tap the calculator icon in the Home header anytime.',
      'Bill splitter: tap 1x through ÷5 to divide shared bills cleanly.',
      'Live FX converter: expand FX to convert currencies using cached daily rates.',
      'One-tap insert: send the calculated amount straight into Add expense.',
    ],
  },
];
