/**
 * @file notificationsStyles.ts
 * @description Shared StyleSheet for the Notifications screen and its swipeable item cards.
 */

import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../constants/theme';
import { notificationsPrefStyles } from './notificationsPrefStyles';

export const notificationsStyles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsWrap: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  loadingText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    gap: 10,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 6,
    marginBottom: 4,
  },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 2,
    marginLeft: 2,
  },
  swipeContainer: {
    position: 'relative',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  swipeBackground: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  swipeAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swipeActionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  itemCard: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  unreadRail: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 3.5,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    zIndex: 2,
  },
  itemPressable: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
  },
  typeBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  itemContent: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  timeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemTime: {
    fontSize: 11,
    fontWeight: '500',
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  itemTitle: {
    fontSize: 14.5,
    lineHeight: 20,
    letterSpacing: -0.15,
  },
  itemBody: {
    fontSize: 13,
    lineHeight: 18.5,
  },
  footerHint: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 10,
  },
  ...notificationsPrefStyles,
});
