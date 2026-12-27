/**
 * @file SwipeableCard.tsx
 * @description UI-thread swipeable row powered by react-native-gesture-handler and Reanimated,
 * with desktop hover/inline actions, context menu, and accessibility action fallbacks.
 */
import React, { useState, useMemo, useCallback } from 'react';
import { View, ViewStyle, StyleProp } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { ThemedText as Text } from './primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../context/auth/AuthContext';
import { Colors } from '../constants/theme';
import { useWindowSizeClass } from '../hooks/desktop/useWindowSizeClass';
import { DesktopContextMenu } from './ui/DesktopContextMenu';
import { usePointerAndFocusState } from '../hooks/desktop/useDesktopInteractions';
import { SwipeableCardInlineActions } from './SwipeableCardInlineActions';
import { swipeableCardStyles as styles } from './swipeableCardStyles';

interface SwipeableCardProps {
  children: React.ReactNode;
  onEdit?: () => void;
  onDelete?: () => void;
  style?: StyleProp<ViewStyle>;
  editLabel?: string;
  deleteLabel?: string;
  editColor?: string;
  deleteColor?: string;
  /** Override automatic inline action buttons (defaults to true on expanded/large screens >= 840dp). */
  showInlineActions?: boolean;
}

const SPRING_CFG = { damping: 18, stiffness: 220 };

export const SwipeableCard: React.FC<SwipeableCardProps> = ({
  children,
  onEdit,
  onDelete,
  style,
  editLabel = 'Edit',
  deleteLabel = 'Delete',
  editColor,
  deleteColor,
  showInlineActions,
}) => {
  const { theme, themeColors } = useAuth();
  const { isAtLeastExpanded, isAtLeastLarge } = useWindowSizeClass();
  const c = themeColors || Colors[theme];
  const isLight = theme === 'light';

  const translateX = useSharedValue(0);

  const resolvedEditBg = editColor || c.primary;
  const resolvedEditColor = c.onPrimary;
  const resolvedDeleteBg = deleteColor || c.danger;
  const resolvedDeleteColor = isLight ? '#FFFFFF' : c.bg;
  const troughBg = c.surfaceHover;
  const cardPointer = usePointerAndFocusState();
  const editPointer = usePointerAndFocusState(!onEdit);
  const deletePointer = usePointerAndFocusState(!onDelete);
  const hasActions = Boolean(onEdit || onDelete);
  const [ctxMenu, setCtxMenu] = useState<{ visible: boolean; x: number; y: number }>({ visible: false, x: 0, y: 0 });
  const contextMenuProps = hasActions
    ? ({
        onContextMenu: (e: {
          preventDefault?: () => void;
          nativeEvent?: { pageX?: number; pageY?: number };
          clientX?: number;
          clientY?: number;
        }) => {
          e.preventDefault?.();
          setCtxMenu({
            visible: true,
            x: e.clientX ?? e.nativeEvent?.pageX ?? 120,
            y: e.clientY ?? e.nativeEvent?.pageY ?? 120,
          });
        },
      } as Record<string, unknown>)
    : {};
  const pointerOrFocusActive =
    cardPointer.isHovered ||
    cardPointer.isFocused ||
    editPointer.isHovered ||
    editPointer.isFocused ||
    deletePointer.isHovered ||
    deletePointer.isFocused;
  const inlineActionsVisible =
    (showInlineActions ?? (isAtLeastExpanded || pointerOrFocusActive)) && hasActions;

  const triggerEdit = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onEdit?.();
  }, [onEdit]);

  const triggerDelete = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    onDelete?.();
  }, [onDelete]);

  const canDelete = Boolean(onDelete);
  const canEdit = Boolean(onEdit);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(hasActions)
        .activeOffsetX([-12, 12])
        .failOffsetY([-10, 10])
        .onUpdate((e) => {
          const minX = canDelete ? -110 : 0;
          const maxX = canEdit ? 110 : 0;
          translateX.value = Math.max(minX, Math.min(maxX, e.translationX));
        })
        .onEnd((e) => {
          if (canDelete && e.translationX < -70) {
            translateX.value = withSpring(0, SPRING_CFG);
            runOnJS(triggerDelete)();
          } else if (canEdit && e.translationX > 70) {
            translateX.value = withSpring(0, SPRING_CFG);
            runOnJS(triggerEdit)();
          } else {
            translateX.value = withSpring(0, SPRING_CFG);
          }
        }),
    [canDelete, canEdit, hasActions, translateX, triggerDelete, triggerEdit]
  );

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const bgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-50, -10, 0, 10, 50], [1, 0.2, 0, 0.2, 1], Extrapolation.CLAMP),
  }));
  const deleteStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-80, -25, 0], [1, 0.4, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(translateX.value, [-80, 0], [1, 0.85], Extrapolation.CLAMP) }],
  }));
  const editStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, 25, 80], [0, 0.4, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(translateX.value, [0, 80], [0.85, 1], Extrapolation.CLAMP) }],
  }));

  const swipeContent = (
    <View style={[styles.wrapper, inlineActionsVisible ? styles.wrapperInline : style]}>
      <Animated.View style={[styles.background, { backgroundColor: troughBg, borderColor: c.border }, bgStyle]}>
        {onEdit ? (
          <Animated.View style={[styles.actionLeft, { backgroundColor: resolvedEditBg }, editStyle]}>
            <Ionicons name="pencil" size={14} color={resolvedEditColor} />
            <Text style={[styles.actionText, { color: resolvedEditColor }]}>{editLabel}</Text>
          </Animated.View>
        ) : <View />}

        {onDelete ? (
          <Animated.View style={[styles.actionRight, { backgroundColor: resolvedDeleteBg }, deleteStyle]}>
            <Text style={[styles.actionText, { color: resolvedDeleteColor }]}>{deleteLabel}</Text>
            <Ionicons name="trash" size={14} color={resolvedDeleteColor} />
          </Animated.View>
        ) : <View />}
      </Animated.View>

      <GestureDetector gesture={panGesture}>
        <Animated.View style={cardStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );

  const accessibilityActions = [
    ...(onEdit ? [{ name: 'edit', label: editLabel }] : []),
    ...(onDelete ? [{ name: 'delete', label: deleteLabel }] : []),
  ];

  const handleAccessibilityAction = (event: { nativeEvent: { actionName: string } }) => {
    if (event.nativeEvent.actionName === 'edit') triggerEdit();
    else if (event.nativeEvent.actionName === 'delete') triggerDelete();
  };

  const contextMenuElement = hasActions ? (
    <DesktopContextMenu
      visible={ctxMenu.visible}
      position={{ x: ctxMenu.x, y: ctxMenu.y }}
      colors={c}
      onClose={() => setCtxMenu((prev) => ({ ...prev, visible: false }))}
      items={[
        ...(onEdit ? [{ id: 'edit', label: editLabel, icon: 'pencil-outline' as const, onPress: triggerEdit }] : []),
        ...(onDelete ? [{ id: 'delete', label: deleteLabel, icon: 'trash-outline' as const, destructive: true, onPress: triggerDelete }] : []),
      ]}
    />
  ) : null;

  if (!inlineActionsVisible) {
    return (
      <View
        {...cardPointer.pointerHandlers}
        {...contextMenuProps}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={handleAccessibilityAction}
      >
        {swipeContent}
        {contextMenuElement}
      </View>
    );
  }

  return (
    <View
      style={[styles.inlineRow, style]}
      {...cardPointer.pointerHandlers}
      {...contextMenuProps}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={handleAccessibilityAction}
    >
      <View style={styles.inlineContent}>{swipeContent}</View>
      <SwipeableCardInlineActions
        colors={c}
        isAtLeastLarge={isAtLeastLarge}
        onEdit={onEdit}
        onDelete={onDelete}
        editLabel={editLabel}
        deleteLabel={deleteLabel}
        resolvedEditBg={resolvedEditBg}
        resolvedDeleteBg={resolvedDeleteBg}
        resolvedDeleteColor={resolvedDeleteColor}
        editPointer={editPointer}
        deletePointer={deletePointer}
        onInlineEdit={triggerEdit}
        onInlineDelete={triggerDelete}
      />
      {contextMenuElement}
    </View>
  );
};
