/**
 * @file notificationsPrefStyles.ts
 * @description Empty-state and notification-preferences style definitions composed into `notificationsStyles.ts`.
 */

import type { TextStyle, ViewStyle } from 'react-native';
import { radius, spacing } from '../../constants/theme';

export const notificationsPrefStyles = {
  emptyCard: {
    marginTop: 16,
    borderRadius: radius.xl,
    padding: 26,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontSize: 21,
    letterSpacing: -0.3,
  },
  emptySub: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 4,
  },
  prefsContent: {
    paddingHorizontal: spacing.lg,
    gap: 10,
  },
  groupTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 6,
    marginLeft: 2,
  },
  groupCard: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  prefIconChip: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  prefTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prefLabel: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  prefHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  testCard: {
    borderRadius: radius.xl,
    padding: 16,
    gap: 12,
    marginTop: 6,
  },
  testCopy: {
    gap: 3,
  },
  testTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  testSub: {
    fontSize: 12.5,
    lineHeight: 18,
  },
} satisfies Record<string, ViewStyle | TextStyle>;
