/**
 * @file aboutModalStyles.ts
 * @description Shared StyleSheet definitions for the AboutModal bottom sheet and its update card.
 */

import { StyleSheet } from 'react-native';

export const aboutModalStyles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxWidth: 540,
    overflow: 'hidden',
  },
  headerWrap: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 16,
    gap: 12,
  },
  heroSection: {
    alignItems: 'center',
    borderRadius: 20,
    padding: 18,
  },
  logoIconBox: {
    width: 54,
    height: 54,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  appTitle: {
    fontSize: 22,
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  tagline: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  updateCard: {
    borderRadius: 18,
    padding: 14,
  },
  updateCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  updateHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  updateTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  refreshBtn: {
    padding: 4,
  },
  updateBody: {
    marginTop: 8,
  },
  updateSub: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  releaseName: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  downloadProgressWrap: {
    marginTop: 10,
    marginBottom: 6,
  },
  downloadMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  downloadStageText: {
    fontSize: 12,
    fontWeight: '600',
  },
  downloadPctText: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  downloadBytesText: {
    fontSize: 10.5,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  errorText: {
    fontSize: 11.5,
  },
  updateActionBtn: {
    marginTop: 12,
  },
  githubLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    marginTop: 4,
  },
  githubLinkText: {
    fontSize: 11.5,
    textDecorationLine: 'underline',
  },
  checkNowBtn: {
    alignSelf: 'flex-start',
    marginTop: 10,
  },
  pillarsGrid: {
    gap: 10,
  },
  pillarBox: {
    borderRadius: 16,
    padding: 13,
  },
  pillarTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  pillarTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  pillarDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  techCard: {
    borderRadius: 16,
    padding: 13,
  },
  techTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  techSub: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    paddingHorizontal: 20,
  },
});
