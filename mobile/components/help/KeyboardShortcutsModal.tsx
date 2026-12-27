/**
 * @file KeyboardShortcutsModal.tsx
 * @description Centered keyboard & mouse keymappings reference dialog
 * accessible via `?` or the Navigation Rail/Drawer footer button.
 */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { AnimatedSheetModal, ModalHeader } from '../ui';

export interface KeyboardShortcutsModalProps {
  visible: boolean;
  onClose: () => void;
  colors: ThemeColors;
}

const SHORTCUT_GROUPS: {
  title: string;
  items: { keys: string[]; description: string }[];
}[] = [
  {
    title: 'Global Navigation & Controls',
    items: [
      { keys: ['Alt', '1'], description: 'Go to Dashboard' },
      { keys: ['Alt', '2'], description: 'Open Add Record' },
      { keys: ['Alt', 'N'], description: 'Create new record (reset form)' },
      { keys: ['Alt', '3'], description: 'Go to Subscriptions' },
      { keys: ['Alt', '4'], description: 'Go to Profile & Settings' },
      { keys: ['Alt', '← / →'], description: 'Previous / next main tab' },
      { keys: ['Alt', 'T'], description: 'Toggle Dark / Light theme' },
      { keys: ['Alt', 'S'], description: 'Toggle Stealth / Privacy mode' },
      { keys: ['?'], description: 'Open or close this keymappings guide' },
    ],
  },
  {
    title: 'Screen-Specific Shortcuts',
    items: [
      { keys: ['/'], description: 'Focus Ledger search (or Ctrl/Cmd + K)' },
      { keys: ['1', '–', '5'], description: 'Switch active segment or filter tab on current screen' },
      { keys: ['Ctrl/Cmd', 'Enter'], description: 'Submit active form in Add Record' },
      { keys: ['Alt', 'C'], description: 'Open Manage Categories (Add Record)' },
      { keys: ['Alt', 'P'], description: 'Open Pointer & Tooltips settings (Profile)' },
      { keys: ['R'], description: 'Refresh Dashboard or Subscriptions' },
      { keys: ['E'], description: 'Open Export / Import (Dashboard)' },
      { keys: ['H'], description: 'Open User Guide & Help (Dashboard)' },
    ],
  },
  {
    title: 'Keyboard Focus & Row Control',
    items: [
      { keys: ['Tab'], description: 'Move focus to next control or inline row action' },
      { keys: ['Shift', 'Tab'], description: 'Move focus to previous control' },
      { keys: ['Enter'], description: 'Activate focused button, tab, or row' },
      { keys: ['Space'], description: 'Toggle switches and checkboxes' },
      { keys: ['Esc'], description: 'Close active dialog, menu, or clear search' },
    ],
  },
  {
    title: 'Mouse & Pointer Mappings',
    items: [
      { keys: ['Left Click'], description: 'Select, open details, or activate control' },
      { keys: ['Right Click'], description: 'Open row context menu (View, Edit, Delete)' },
      { keys: ['Hover'], description: 'Reveal inline Edit/Delete buttons & tooltips' },
      { keys: ['Side Back'], description: 'Navigate back (mouse thumb button 4)' },
      { keys: ['Long Press'], description: 'Show tooltip on touchscreens (hold 500ms)' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  visible,
  onClose,
  colors: c,
}) => {
  const accent = ensureColorContrast(c.primary, c.card, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      presentation="dialog"
      sheetStyle={[
        styles.sheet,
        { backgroundColor: c.card, borderColor: c.border },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Keyboard & mouse mappings"
        subtitle="Full control across phones, tablets, Googlebook OS, and desktop"
        onClose={onClose}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {SHORTCUT_GROUPS.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={[styles.groupTitle, { color: accent }]}>{group.title}</Text>
            <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
              {group.items.map((item, idx) => (
                <View
                  key={item.description}
                  style={[
                    styles.row,
                    idx < group.items.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: c.border,
                    },
                  ]}
                >
                  <Text style={[styles.desc, { color: c.text }]}>{item.description}</Text>
                  <View style={styles.keysWrap}>
                    {item.keys.map((k, kIdx) => (
                      <React.Fragment key={`${item.description}-${k}`}>
                        {kIdx > 0 && k !== '–' && item.keys[kIdx - 1] !== '–' ? (
                          <Text style={[styles.plus, { color: c.textMuted }]}>+</Text>
                        ) : null}
                        <View
                          style={[
                            styles.kbd,
                            { backgroundColor: c.keyBg, borderColor: c.border },
                          ]}
                        >
                          <Text numeric style={[styles.kbdText, { color: c.text }]}>
                            {k}
                          </Text>
                        </View>
                      </React.Fragment>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    maxWidth: 560,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  scroll: {
    maxHeight: 500,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 18,
  },
  group: {
    gap: 8,
  },
  groupTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  desc: {
    fontSize: 13,
    flex: 1,
  },
  keysWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  plus: {
    fontSize: 11,
    fontWeight: '600',
  },
  kbd: {
    minWidth: 26,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kbdText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
