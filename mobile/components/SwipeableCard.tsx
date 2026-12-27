import React, { useState, useMemo } from 'react';
import {
  Animated,
  PanResponder,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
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

  const [pan] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));

  const resolvedEditBg = editColor || c.primary;
  const resolvedEditColor = c.onPrimary;
  const resolvedDeleteBg = deleteColor || (isLight ? '#BE123C' : '#991B1B');
  const resolvedDeleteColor = '#FFFFFF';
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

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: () => {},
        onPanResponderMove: (_, g) => {
          const minX = onDelete ? -110 : 0;
          const maxX = onEdit ? 110 : 0;
          pan.setValue({ x: Math.max(minX, Math.min(maxX, g.dx)), y: 0 });
        },
        onPanResponderRelease: (_, g) => {
          if (onDelete && g.dx < -70) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 50, useNativeDriver: true }).start(() => {
              onDelete();
            });
          } else if (onEdit && g.dx > 70) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 50, useNativeDriver: true }).start(() => {
              onEdit();
            });
          } else {
            Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 60, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 7, tension: 60, useNativeDriver: true }).start();
        },
      }),
    [onDelete, onEdit, pan]
  );

  const bgOpacity = pan.x.interpolate({ inputRange: [-50, -10, 0, 10, 50], outputRange: [1, 0.2, 0, 0.2, 1], extrapolate: 'clamp' });
  const deleteOpacity = pan.x.interpolate({ inputRange: [-80, -25, 0], outputRange: [1, 0.4, 0], extrapolate: 'clamp' });
  const deleteScale = pan.x.interpolate({ inputRange: [-80, 0], outputRange: [1, 0.85], extrapolate: 'clamp' });
  const editOpacity = pan.x.interpolate({ inputRange: [0, 25, 80], outputRange: [0, 0.4, 1], extrapolate: 'clamp' });
  const editScale = pan.x.interpolate({ inputRange: [0, 80], outputRange: [0.85, 1], extrapolate: 'clamp' });

  const handleInlineEdit = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onEdit?.();
  };

  const handleInlineDelete = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    onDelete?.();
  };

  const swipeContent = (
    <View style={[styles.wrapper, inlineActionsVisible ? styles.wrapperInline : style]}>
      <Animated.View style={[styles.background, { backgroundColor: troughBg, borderColor: c.border, opacity: bgOpacity }]}>
        {onEdit ? (
          <Animated.View style={[styles.actionLeft, { backgroundColor: resolvedEditBg, opacity: editOpacity, transform: [{ scale: editScale }] }]}>
            <Ionicons name="pencil" size={14} color={resolvedEditColor} />
            <Text style={[styles.actionText, { color: resolvedEditColor }]}>{editLabel}</Text>
          </Animated.View>
        ) : <View />}

        {onDelete ? (
          <Animated.View style={[styles.actionRight, { backgroundColor: resolvedDeleteBg, opacity: deleteOpacity, transform: [{ scale: deleteScale }] }]}>
            <Text style={[styles.actionText, { color: resolvedDeleteColor }]}>{deleteLabel}</Text>
            <Ionicons name="trash" size={14} color={resolvedDeleteColor} />
          </Animated.View>
        ) : <View />}
      </Animated.View>

      <Animated.View style={{ transform: [{ translateX: pan.x }] }} {...panResponder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );

  const accessibilityActions = [
    ...(onEdit ? [{ name: 'edit', label: editLabel }] : []),
    ...(onDelete ? [{ name: 'delete', label: deleteLabel }] : []),
  ];

  const handleAccessibilityAction = (event: { nativeEvent: { actionName: string } }) => {
    if (event.nativeEvent.actionName === 'edit') handleInlineEdit();
    else if (event.nativeEvent.actionName === 'delete') handleInlineDelete();
  };

  const contextMenuElement = hasActions ? (
    <DesktopContextMenu
      visible={ctxMenu.visible}
      position={{ x: ctxMenu.x, y: ctxMenu.y }}
      colors={c}
      onClose={() => setCtxMenu((prev) => ({ ...prev, visible: false }))}
      items={[
        ...(onEdit ? [{ id: 'edit', label: editLabel, icon: 'pencil-outline' as const, onPress: handleInlineEdit }] : []),
        ...(onDelete ? [{ id: 'delete', label: deleteLabel, icon: 'trash-outline' as const, destructive: true, onPress: handleInlineDelete }] : []),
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
        onInlineEdit={handleInlineEdit}
        onInlineDelete={handleInlineDelete}
      />
      {contextMenuElement}
    </View>
  );
};
