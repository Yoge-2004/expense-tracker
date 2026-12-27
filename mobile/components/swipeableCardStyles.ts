/** StyleSheet definitions for SwipeableCard and its inline action controls. */
import { StyleSheet } from 'react-native';

export const swipeableCardStyles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 16,
    marginBottom: 8,
  },
  wrapperInline: {
    marginBottom: 0,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  inlineContent: {
    flex: 1,
    minWidth: 0,
  },
  inlineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  inlineBtn: {
    minWidth: 38,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  inlineBtnLabeled: {
    paddingHorizontal: 12,
  },
  inlineBtnPressed: {
    opacity: 0.85,
  },
  inlineBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  background: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
  },
  actionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    gap: 6,
    marginLeft: 'auto',
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
