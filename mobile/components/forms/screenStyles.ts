/**
 * @module components/forms/screenStyles
 * @description Screen-level layout styles (`screenStyles`) for the multi-tab Add/Edit Entry
 * container across compact, medium, and expanded window size classes.
 *
 * @example
 * ```tsx
 * import { screenStyles } from './screenStyles';
 * <ScrollView contentContainerStyle={screenStyles.scrollContent} />
 * ```
 */
import { StyleSheet } from 'react-native';
import { radius } from '../../constants/theme';

export const screenStyles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  loadingBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    marginBottom: 18,
  },
  pageTitle: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontSize: 13.5,
    marginTop: 4,
    lineHeight: 19,
  },
  tabsWrap: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 18,
    gap: 2,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 11,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    minHeight: 46,
  },
  tabBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  editBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  addNewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radius.pill,
    minHeight: 40,
  },
});
