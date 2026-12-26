/**
 * @file releaseNotesStyles.ts
 * @description Extracted StyleSheet definitions for FormattedReleaseNotes (SRP).
 */
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    overflow: 'hidden',
    marginVertical: 4,
    flexShrink: 1,
  },
  scrollView: {
    flexShrink: 1,
  },
  scrollContent: {
    padding: 14,
    gap: 8,
  },
  compactScroll: {
    padding: 10,
    gap: 6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 6,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  headingSpacing: {
    marginTop: 10,
  },
  subheadingSpacing: {
    marginTop: 6,
  },
  headingIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subheadingAccentBar: {
    width: 3,
    height: 14,
    borderRadius: 2,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 1.5,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 7,
  },
  taskIcon: {
    marginTop: 2,
  },
  orderedIndex: {
    fontSize: 12.5,
    fontWeight: '700',
    minWidth: 18,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  bulletBody: {
    flex: 1,
    minWidth: 0,
  },
  inlineText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  boldText: {
    fontWeight: '700',
  },
  italicText: {
    fontStyle: 'italic',
  },
  strikeText: {
    textDecorationLine: 'line-through',
  },
  inlineLink: {
    textDecorationLine: 'underline',
    fontWeight: '600',
  },
  codeSpan: {
    fontSize: 11.5,
    fontFamily: 'IBMPlexMono_500Medium',
  },
  prBadge: {
    fontWeight: '700',
    fontSize: 12,
  },
  mentionBadge: {
    fontWeight: '600',
    fontSize: 12,
  },
  blockquoteBox: {
    borderLeftWidth: 3,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    gap: 4,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  alertLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  codeBlockBox: {
    borderRadius: 12,
    overflow: 'hidden',
    marginVertical: 2,
  },
  codeBlockHeader: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  codeBlockLang: {
    fontSize: 11,
    fontWeight: '600',
  },
  codeBlockText: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: 'IBMPlexMono_400Regular',
    padding: 10,
  },
  tableScrollWrap: {
    gap: 4,
    marginVertical: 2,
  },
  tableScrollContent: {
    paddingRight: 2,
  },
  scrollHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    opacity: 0.85,
  },
  scrollHintText: {
    fontSize: 10,
  },
  tableBox: {
    borderRadius: 12,
    overflow: 'hidden',
    marginVertical: 2,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tableHeaderRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  paragraphRow: {
    paddingVertical: 1.5,
  },
  changelogLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
    marginTop: 6,
  },
  changelogLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyContainer: {
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 12,
  },
});
