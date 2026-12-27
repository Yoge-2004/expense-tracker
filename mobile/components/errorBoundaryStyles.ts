/**
 * @file errorBoundaryStyles.ts
 * @description Extracted StyleSheet definitions for ErrorBoundary.
 */

import { StyleSheet } from 'react-native';
import { radius } from '../constants/theme';

export const errorBoundaryStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  iconBox: {
    width: 68,
    height: 68,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  messageBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radius.lg,
    padding: 14,
    width: '100%',
    marginTop: 4,
  },
  messageText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
  },
  detailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  detailsToggleText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  stackScroll: {
    maxHeight: 150,
    width: '100%',
    borderRadius: radius.md,
    padding: 12,
  },
  stackHeader: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 4,
  },
  stackText: {
    fontSize: 11,
    fontFamily: 'IBMPlexMono_400Regular',
    lineHeight: 16,
  },
  actions: {
    width: '100%',
    gap: 10,
    marginTop: 6,
  },
  compactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.lg,
    marginVertical: 6,
  },
  compactIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  compactTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  compactSub: {
    fontSize: 12,
    lineHeight: 17,
  },
});
