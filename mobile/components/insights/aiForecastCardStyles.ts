/**
 * @file aiForecastCardStyles.ts
 * @description Geometry constants and StyleSheet definitions for AiForecastCard.
 */
import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../constants/theme';

export const CAL_RING = 52;
export const CAL_STROKE = 5;
export const CAL_R = (CAL_RING - CAL_STROKE) / 2;
export const CAL_C = 2 * Math.PI * CAL_R;

export const aiForecastCardStyles = StyleSheet.create({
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
  badgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  calRingWrap: {
    width: CAL_RING,
    height: CAL_RING,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  calCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calPct: {
    fontSize: 11,
    fontWeight: '800',
  },
  calibratedBody: {
    gap: 10,
  },
  kpiRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  primaryVal: {
    fontSize: 34,
    letterSpacing: -1,
    lineHeight: 40,
  },
  subText: {
    fontSize: 12.5,
    marginTop: 2,
    fontWeight: '500',
  },
  chartWrap: {
    width: '100%',
    marginTop: 4,
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  axisText: {
    fontSize: 11,
    fontWeight: '700',
  },
  calibratingBody: {
    gap: 10,
  },
  calibratingVal: {
    fontSize: 27,
    letterSpacing: -0.6,
    lineHeight: 33,
  },
  progressBarTrack: {
    height: 7,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  calibratingDesc: {
    fontSize: 12,
    lineHeight: 17.5,
    fontWeight: '500',
  },
});
