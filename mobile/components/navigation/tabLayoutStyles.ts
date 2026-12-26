/**
 * @file tabLayoutStyles.ts
 * @description Tab metadata registry and shared styles for the adaptive root tab layout,
 * navigation rail, persistent drawer, and Material 3 spring pill icon.
 */

import { StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/** Display, icon, and keyboard-shortcut metadata for a root tab route. */
export interface TabMeta {
  label: string;
  drawerLabel: string;
  accessibilityLabel: string;
  iconFocused: keyof typeof Ionicons.glyphMap;
  iconOutline: keyof typeof Ionicons.glyphMap;
  iconSize?: number;
  shortcut: string;
}

/** Static metadata map keyed by Expo Router `(tabs)` route name. */
export const TAB_META: Record<string, TabMeta> = {
  index: {
    label: 'Home',
    drawerLabel: 'Dashboard',
    accessibilityLabel: 'Dashboard',
    iconFocused: 'home',
    iconOutline: 'home-outline',
    shortcut: 'Alt+1',
  },
  'add-expense': {
    label: 'Add',
    drawerLabel: 'Add Record',
    accessibilityLabel: 'Add record',
    iconFocused: 'add-circle',
    iconOutline: 'add-circle-outline',
    iconSize: 23,
    shortcut: 'Alt+2',
  },
  subscriptions: {
    label: 'Subscriptions',
    drawerLabel: 'Subscriptions',
    accessibilityLabel: 'Subscriptions',
    iconFocused: 'repeat',
    iconOutline: 'repeat-outline',
    shortcut: 'Alt+3',
  },
  profile: {
    label: 'Profile',
    drawerLabel: 'Profile',
    accessibilityLabel: 'Profile and settings',
    iconFocused: 'person',
    iconOutline: 'person-outline',
    shortcut: 'Alt+4',
  },
};

export const tabLayoutStyles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bottomTabLabel: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: 3,
    marginBottom: 0,
    includeFontPadding: false,
  },
  bottomTabIcon: {
    height: 32,
    width: 60,
    marginBottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  railContainer: {
    borderRightWidth: StyleSheet.hairlineWidth,
    flexDirection: 'column',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    marginBottom: 14,
  },
  brandRowCompact: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  brandBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  brandSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  railDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 6,
    marginBottom: 14,
  },
  railItems: {
    flex: 1,
    gap: 6,
  },
  railItem: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 14,
    minHeight: 56,
  },
  railAccentBar: {
    position: 'absolute',
    left: 0,
    top: 14,
    bottom: 14,
    width: 3,
    borderRadius: 2,
  },
  railLabel: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.1,
    marginTop: 4,
    includeFontPadding: false,
    textAlign: 'center',
  },
  drawerItem: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  drawerAccentBar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
  },
  drawerLabel: {
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.05,
    flexShrink: 1,
  },
  pressedItem: {
    opacity: 0.82,
  },
  m3IconWrap: {
    width: 60,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shortcutDrawerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  shortcutRailBtn: {
    alignSelf: 'center',
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  shortcutKbd: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutKbdText: {
    fontSize: 11,
    fontWeight: '700',
  },
  m3Pill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
  },
});
