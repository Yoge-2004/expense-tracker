/**
 * @file DesktopContextMenu.tsx
 * @description Clean right-click / keyboard context menu overlay for rows and cards
 * across mouse, trackpad, and keyboard workflows.
 */

import React, { useEffect } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../hooks/desktop/useDesktopInteractions';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  shortcut?: string;
  destructive?: boolean;
  onPress: () => void;
}

export interface DesktopContextMenuProps {
  visible: boolean;
  position: { x: number; y: number };
  items: ContextMenuItem[];
  colors: ThemeColors;
  onClose: () => void;
}

const MENU_WIDTH = 210;

export const DesktopContextMenu: React.FC<DesktopContextMenuProps> = ({
  visible,
  position,
  items,
  colors: c,
  onClose,
}) => {
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  if (!visible || items.length === 0) return null;

  const estHeight = items.length * 42 + 12;
  const left = Math.max(12, Math.min(position.x, width - MENU_WIDTH - 12));
  const top = Math.max(12, Math.min(position.y, height - estHeight - 12));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Close context menu"
        />
        <View
          accessibilityRole="menu"
          style={[
            styles.menu,
            {
              left,
              top,
              width: MENU_WIDTH,
              backgroundColor: c.card,
              borderColor: c.border,
            },
          ]}
        >
          {items.map((item) => (
            <ContextMenuRow
              key={item.id}
              item={item}
              colors={c}
              onSelect={() => {
                onClose();
                item.onPress();
              }}
            />
          ))}
        </View>
      </View>
    </Modal>
  );
};

function ContextMenuRow({
  item,
  colors: c,
  onSelect,
}: {
  item: ContextMenuItem;
  colors: ThemeColors;
  onSelect: () => void;
}) {
  const pointerState = usePointerAndFocusState();
  const fg = item.destructive
    ? ensureColorContrast(c.danger, c.card, 4.5)
    : c.text;
  const ringColor = item.destructive ? c.danger : c.primary;

  return (
    <Pressable
      focusable
      {...pointerState.interactiveHandlers}
      accessibilityRole="menuitem"
      accessibilityLabel={item.label}
      onPress={onSelect}
      style={(pressState) => {
        const { pressed, hovered, focused } = readPressState(pressState, pointerState);
        return [
          styles.row,
          getPointerCursorStyle(false),
          (hovered || pressed) && {
            backgroundColor: item.destructive ? c.danger + '1A' : c.fillSubtle,
          },
          getFocusRingStyle(focused, ringColor, 8),
        ];
      }}
    >
      <Ionicons name={item.icon} size={16} color={fg} />
      <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
        {item.label}
      </Text>
      {item.shortcut ? (
        <Text numeric style={[styles.shortcut, { color: c.textMuted }]}>
          {item.shortcut}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  menu: {
    position: 'absolute',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 8,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
  shortcut: {
    fontSize: 11,
    fontWeight: '600',
  },
});
