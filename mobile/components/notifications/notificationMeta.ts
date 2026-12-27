/**
 * @file notificationMeta.ts
 * @description Types, semantic badge metadata, route mappings, and date bucketing for notifications.
 */

import { Ionicons } from '@expo/vector-icons';
import { type Href } from 'expo-router';
import { parseNotificationDate } from '../../utils/reminders/notificationDate';

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  route?: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPreference {
  type: string;
  label: string;
  description: string;
  enabled: boolean;
  locked: boolean;
}

export type InboxTab = 'inbox' | 'preferences';
export type InboxFilter = 'ALL' | 'UNREAD' | 'MONEY' | 'UPDATES';

export interface TypeVisualMeta {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  toneKey: 'warning' | 'danger' | 'primary' | 'success' | 'accent' | 'highlight';
}

export const TYPE_META: Record<string, TypeVisualMeta> = {
  BUDGET_WARNING: { icon: 'pie-chart-outline', label: 'Budget', toneKey: 'warning' },
  BUDGET_EXCEEDED: { icon: 'alert-circle-outline', label: 'Budget limit', toneKey: 'danger' },
  SUBSCRIPTION_DUE: { icon: 'repeat-outline', label: 'Bill', toneKey: 'accent' },
  GOAL_MILESTONE: { icon: 'flag-outline', label: 'Goal', toneKey: 'success' },
  LARGE_EXPENSE: { icon: 'trending-up-outline', label: 'Spending', toneKey: 'danger' },
  WEEKLY_DIGEST: { icon: 'bar-chart-outline', label: 'Weekly recap', toneKey: 'primary' },
  APP_UPDATE: { icon: 'sparkles-outline', label: 'App update', toneKey: 'highlight' },
  SYSTEM: { icon: 'shield-checkmark-outline', label: 'Account', toneKey: 'primary' },
};

const DEFAULT_META: TypeVisualMeta = {
  icon: 'notifications-outline',
  label: 'Notice',
  toneKey: 'primary',
};

export const MONEY_TYPES = new Set([
  'BUDGET_WARNING',
  'BUDGET_EXCEEDED',
  'SUBSCRIPTION_DUE',
  'GOAL_MILESTONE',
  'LARGE_EXPENSE',
  'WEEKLY_DIGEST',
]);

export const NOTIFICATION_ROUTES: Record<string, Href> = {
  budgets: '/(tabs)',
  goals: '/(tabs)',
  dashboard: '/(tabs)',
  subscriptions: '/(tabs)/subscriptions',
};

/** Returns icon, label, and semantic theme tone for a notification type. */
export function getNotificationMeta(type: string): TypeVisualMeta {
  return TYPE_META[(type || '').toUpperCase()] || DEFAULT_META;
}

/** Buckets a notification timestamp into Today / Yesterday / This week / Earlier. */
export function getBucketLabel(createdAt: string): string {
  const dt = parseNotificationDate(createdAt);
  if (Number.isNaN(dt.getTime())) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfItem = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfItem) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return 'This week';
  return 'Earlier';
}
