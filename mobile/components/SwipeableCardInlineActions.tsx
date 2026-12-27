/** Inline desktop/pointer edit and delete action buttons for SwipeableCard (SRP). */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from './primitives/ThemedText';
import { ThemeColors } from '../constants/theme';
import { AppTooltip } from './ui/AppTooltip';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../hooks/desktop/useDesktopInteractions';
import { swipeableCardStyles as styles } from './swipeableCardStyles';

type PointerState = ReturnType<typeof usePointerAndFocusState>;

interface SwipeableCardInlineActionsProps {
  colors: ThemeColors;
  isAtLeastLarge: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  editLabel: string;
  deleteLabel: string;
  resolvedEditBg: string;
  resolvedDeleteBg: string;
  resolvedDeleteColor: string;
  editPointer: PointerState;
  deletePointer: PointerState;
  onInlineEdit: () => void;
  onInlineDelete: () => void;
}

export const SwipeableCardInlineActions: React.FC<SwipeableCardInlineActionsProps> = ({
  colors: c,
  isAtLeastLarge,
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
  resolvedEditBg,
  resolvedDeleteBg,
  resolvedDeleteColor,
  editPointer,
  deletePointer,
  onInlineEdit,
  onInlineDelete,
}) => (
  <View style={styles.inlineActions}>
    {onEdit ? (
      <AppTooltip label={editLabel} colors={c} placement="top" disabled={isAtLeastLarge}>
        <Pressable
          focusable
          {...editPointer.interactiveHandlers}
          accessibilityRole="button"
          accessibilityLabel={editLabel}
          onPress={onInlineEdit}
          style={(pressState) => {
            const { pressed, hovered, focused } = readPressState(pressState, editPointer);
            return [
              styles.inlineBtn,
              getPointerCursorStyle(false),
              isAtLeastLarge && styles.inlineBtnLabeled,
              {
                backgroundColor: hovered || pressed ? c.fillStrong : c.surface,
                borderColor: hovered || focused ? resolvedEditBg : c.border,
              },
              pressed && styles.inlineBtnPressed,
              getFocusRingStyle(focused, resolvedEditBg, 11),
            ];
          }}
        >
          <Ionicons name="pencil-outline" size={16} color={resolvedEditBg} />
          {isAtLeastLarge ? (
            <Text style={[styles.inlineBtnText, { color: c.text }]} numberOfLines={1}>
              {editLabel}
            </Text>
          ) : null}
        </Pressable>
      </AppTooltip>
    ) : null}

    {onDelete ? (
      <AppTooltip label={deleteLabel} colors={c} placement="top" disabled={isAtLeastLarge}>
        <Pressable
          focusable
          {...deletePointer.interactiveHandlers}
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
          onPress={onInlineDelete}
          style={(pressState) => {
            const { pressed, hovered, focused } = readPressState(pressState, deletePointer);
            return [
              styles.inlineBtn,
              getPointerCursorStyle(false),
              isAtLeastLarge && styles.inlineBtnLabeled,
              {
                backgroundColor: hovered || pressed ? resolvedDeleteBg : c.surface,
                borderColor: hovered || pressed || focused ? resolvedDeleteBg : c.border,
              },
              pressed && styles.inlineBtnPressed,
              getFocusRingStyle(focused, resolvedDeleteBg, 11),
            ];
          }}
        >
          {(pressState) => {
            const { pressed, hovered: isHovered } = readPressState(pressState, deletePointer);
            const iconColor = isHovered || pressed ? resolvedDeleteColor : resolvedDeleteBg;
            return (
              <>
                <Ionicons name="trash-outline" size={16} color={iconColor} />
                {isAtLeastLarge ? (
                  <Text
                    style={[
                      styles.inlineBtnText,
                      { color: isHovered || pressed ? resolvedDeleteColor : c.text },
                    ]}
                    numberOfLines={1}
                  >
                    {deleteLabel}
                  </Text>
                ) : null}
              </>
            );
          }}
        </Pressable>
      </AppTooltip>
    ) : null}
  </View>
);
