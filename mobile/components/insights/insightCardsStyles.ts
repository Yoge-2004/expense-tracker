/**
 * @file insightCardsStyles.ts
 * @description Extracted StyleSheet definitions for InsightCards (SRP).
 */
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  pillRail: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    gap: 4,
    marginBottom: 16,
  },
  pillTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
  },
  pillTabText: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
  moreToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 999,
  },
  moreToggleText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  cardsContent: {
    gap: 20,
  },
  sectionWrap: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
    marginTop: 6,
  },
  sectionHeading: {
    fontSize: 19,
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
});
