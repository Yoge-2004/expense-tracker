/**
 * @file appTourSteps.ts
 * @description Step definitions for the first-run interactive new-user app tour.
 */

import type React from 'react';
import type { Ionicons } from '@expo/vector-icons';

export interface AppTourStep {
  id: string;
  badge: string;
  title: string;
  description: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  highlights: string[];
}

export const APP_TOUR_STEPS: AppTourStep[] = [
  {
    id: 'dashboard',
    badge: 'Overview',
    title: 'Your money at a glance',
    description:
      'Start on Home to see your net cash flow, monthly inflow and outflow, and how much you can safely spend per day.',
    icon: 'grid-outline',
    highlights: [
      'Switch between Overview, Analytics, and Goals right below the header.',
      'Pull down anytime to sync the latest transactions across devices.',
      'Tap the eye icon in the header to mask balances in Stealth Mode.',
    ],
  },
  {
    id: 'capture',
    badge: 'Transactions',
    title: 'Log expenses or scan bills',
    description:
      'Record expenses and income in seconds from the Add tab, or let on-device bill scanning pre-fill the details.',
    icon: 'add-circle-outline',
    highlights: [
      'Capture receipts with your camera or gallery to auto-extract amount and merchant.',
      'Tag categories, payment modes, and notes for cleaner monthly breakdowns.',
      'Swipe left on any transaction row to edit or delete it quickly.',
    ],
  },
  {
    id: 'auto-capture',
    badge: 'Auto-capture',
    title: 'Catch bank & UPI debits automatically',
    description:
      'Never miss a debit again. Connect notification capture or transaction email sync so entries wait in your review queue.',
    icon: 'notifications-outline',
    highlights: [
      'On Android, enable Notification Capture in Profile to detect bank and UPI alerts.',
      'Sync bank or card transaction emails to queue debits for one-tap approval.',
      'Everything is reviewed by you before it lands in your ledger.',
    ],
  },
  {
    id: 'planning',
    badge: 'Planning',
    title: 'Stay ahead with budgets & goals',
    description:
      'Set monthly spending limits, track savings milestones, and keep recurring subscriptions on your radar.',
    icon: 'pie-chart-outline',
    highlights: [
      'Create category budgets and get alerted before you cross your limit.',
      'Track savings goals, loans, and month-end spending forecasts in one place.',
      'Use Analytics to spot top categories and daily burn trends.',
    ],
  },
  {
    id: 'personalize',
    badge: 'Personalize',
    title: 'Make it yours & stay backed up',
    description:
      'Customize the look and lock down your ledger from the Profile tab, with built-in tools whenever you need them.',
    icon: 'color-palette-outline',
    highlights: [
      'Pick your accent palette in Theme Studio—notifications match your theme too.',
      'Enable biometric lock and a recovery PIN to keep your finances private.',
      'Export CSV, Excel, or encrypted backups anytime, or replay this tour from Help.',
    ],
  },
];
