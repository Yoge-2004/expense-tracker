/**
 * @file cashFlowPulseStyles.ts
 * @description SVG ring geometry constants and StyleSheet definitions for CashFlowPulseCard.
 */

import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../constants/theme';

export const RING_SIZE = 54;
export const RING_STROKE = 5;
export const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
export const RING_CIRC = 2 * Math.PI * RING_RADIUS;

export const cashFlowPulseStyles = StyleSheet.create({
  outer: {
    width: '100%',
    borderRadius: radius.xl,
  },
  heroCard: {
    width: '100%',
    borderRadius: radius.xl,
    padding: spacing.lg,
    overflow: 'hidden',
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconChip: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTag: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 19,
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPct: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  balanceBlock: {
    marginBottom: 14,
  },
  primaryVal: {
    fontSize: 36,
    letterSpacing: -1.1,
    lineHeight: 42,
  },
  subText: {
    fontSize: 12.5,
    marginTop: 2,
    fontWeight: '500',
  },
  ratioTrack: {
    height: 7,
    borderRadius: radius.pill,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 14,
  },
  ratioFill: {
    height: '100%',
  },
  flowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: radius.lg,
  },
  flowItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  flowLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  flowLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  flowValue: {
    fontSize: 15,
    fontWeight: '700',
  },
  flowDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
  },
});
