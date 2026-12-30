/**
 * @file appTourSteps.ts
 * @description Live, interactive guided tour steps that navigate the user across real
 * app screens and prompt hands-on exploration of core features.
 */

import type React from 'react';
import type { Ionicons } from '@expo/vector-icons';

export type TourDashboardSegment = 'overview' | 'analytics' | 'goals';
export type TourTryActionKind = 'toggle-stealth' | 'navigate-step' | 'none';

export interface AppTourStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  actionPrompt: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  route: '/(tabs)' | '/(tabs)/add-expense' | '/(tabs)/profile';
  dashboardSegment?: TourDashboardSegment;
  tryActionLabel?: string;
  tryActionKind?: TourTryActionKind;
  highlights: string[];
}

export const APP_TOUR_STEPS: AppTourStep[] = [
  {
    id: 'dashboard-overview',
    badge: 'Home · Overview',
    title: 'Explore your live dashboard',
    description:
      'Your net cash flow, monthly inflow/outflow, and safe daily spend live right here on Home.',
    actionPrompt: 'Try tapping Stealth Mode below (or the eye icon in the header) to mask and unmask balances live.',
    icon: 'grid-outline',
    route: '/(tabs)',
    dashboardSegment: 'overview',
    tryActionLabel: 'Try Stealth Mode',
    tryActionKind: 'toggle-stealth',
    highlights: [
      'Pull down anytime to sync the latest transactions across devices.',
      'Swipe left on any ledger row below to edit or delete it quickly.',
    ],
  },
  {
    id: 'dashboard-analytics',
    badge: 'Home · Analytics',
    title: 'Inspect budgets & spending trends',
    description:
      'We switched your dashboard to the Analytics view so you can inspect category breakdowns, budgets, and AI insights.',
    actionPrompt: 'Scroll the screen behind this card or switch between the insight tabs, then continue when ready.',
    icon: 'bar-chart-outline',
    route: '/(tabs)',
    dashboardSegment: 'analytics',
    tryActionLabel: 'Open Analytics',
    tryActionKind: 'navigate-step',
    highlights: [
      'Compare monthly category spending against your active budgets.',
      'Review month-end spending forecasts and daily burn rates.',
    ],
  },
  {
    id: 'dashboard-goals',
    badge: 'Home · Goals & Loans',
    title: 'Track savings goals, loans & splits',
    description:
      'Now you are on the Goals view—manage savings targets, friend IOUs, and convert Loan-tagged expenses into peer loans.',
    actionPrompt: 'Scroll down to Loans & splits to try "+ New" or "Convert", then tap Next to log an expense.',
    icon: 'flag-outline',
    route: '/(tabs)',
    dashboardSegment: 'goals',
    tryActionLabel: 'Open Goals & Loans',
    tryActionKind: 'navigate-step',
    highlights: [
      'Track who owes you and what you owe separately from living expenses.',
      'Set due-date reminders for pending peer loans and splits.',
    ],
  },
  {
    id: 'add-expense',
    badge: 'Add Tab',
    title: 'Log a transaction or scan a bill',
    description:
      'You are now on the Add tab. Enter an expense or income manually, or scan a receipt with on-device OCR.',
    actionPrompt: 'Try tapping the amount field, switching Expense/Income, or exploring receipt scan before moving on.',
    icon: 'add-circle-outline',
    route: '/(tabs)/add-expense',
    tryActionLabel: 'Jump to Add tab',
    tryActionKind: 'navigate-step',
    highlights: [
      'Auto-extract merchant and total from camera or gallery receipts.',
      'Tag categories and payment modes for accurate analytics.',
    ],
  },
  {
    id: 'profile-settings',
    badge: 'Profile Tab',
    title: 'Set up auto-capture & personalization',
    description:
      'Welcome to Profile—here you can enable Android Notification Capture, connect IMAP Email Alerts, customize Theme Studio, and pick a custom cursor.',
    actionPrompt: 'Scroll through Profile to check Auto-capture, Theme Studio, or Biometrics, then tap Finish tour.',
    icon: 'color-palette-outline',
    route: '/(tabs)/profile',
    tryActionLabel: 'Open Profile',
    tryActionKind: 'navigate-step',
    highlights: [
      'Notification Capture & Email Alerts automatically deduplicate bank/UPI debits.',
      'Replay this interactive tour anytime from the Help guide.',
    ],
  },
];
