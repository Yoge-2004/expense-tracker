/**
 * @file AnimatedSheetModal.tsx
 * @description Decoupled backdrop fade + spring bottom sheet / adaptive centered dialog modal
 * with Escape-key dismissal on web and reduced-motion safety.
 */

import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useWindowSizeClass } from '../../../hooks/desktop/useWindowSizeClass';
import { SHEET_SPRING, UI_EASE_IN, UI_EASE_OUT } from './motionConstants';
import { AppKeyboardSheet } from '../../keyboard/AppKeyboardSheet';
import { GlobalTooltipOverlay } from '../GlobalTooltipOverlay';

function syncModalCursorOnAndroid(): void {
  if (Platform.OS !== 'android') return;
  try {
    const mod = require('../../../modules/pointer-cursor') as { syncNativeAndroidCursorWindows?: () => boolean };
    mod?.syncNativeAndroidCursorWindows?.();
  } catch {
    // Non-fatal in Expo Go / Jest.
  }
}

export interface AnimatedSheetModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  sheetStyle?: StyleProp<ViewStyle>;
  backdropColor?: string;
  showHandle?: boolean;
  handleColor?: string;
  /**
   * Controls modal layout geometry:
   * - 'adaptive' (default): bottom sheet on compact (< 600dp), centered dialog on medium+ (>= 600dp) or short viewports (< 480dp).
   * - 'sheet': always bottom-anchored.
   * - 'dialog': always centered dialog.
   */
  presentation?: 'adaptive' | 'sheet' | 'dialog';
}

export const AnimatedSheetModal: React.FC<AnimatedSheetModalProps> = ({
  visible,
  onClose,
  children,
  sheetStyle,
  backdropColor = 'rgba(0, 0, 0, 0.62)',
  showHandle = true,
  handleColor = 'rgba(255, 255, 255, 0.24)',
  presentation = 'adaptive',
}) => {
  const reduced = useReducedMotion();
  const { isAtLeastMedium, isShortHeight } = useWindowSizeClass();
  const isDialog =
    presentation === 'dialog' ||
    (presentation === 'adaptive' && (isAtLeastMedium || isShortHeight));

  const [rendered, setRendered] = useState(visible);
  const sheetProgress = useSharedValue(visible ? 1 : 0);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      backdropOpacity.set(withTiming(1, { duration: 150, easing: UI_EASE_OUT }));
      sheetProgress.set(
        reduced
          ? withTiming(1, { duration: 140, easing: UI_EASE_OUT })
          : withSpring(1, SHEET_SPRING)
      );
    } else if (rendered) {
      backdropOpacity.set(withTiming(0, { duration: 160, easing: UI_EASE_IN }));
      sheetProgress.set(withTiming(0, { duration: 180, easing: UI_EASE_IN }));
      const timer = setTimeout(() => setRendered(false), 195);
      return () => clearTimeout(timer);
    }
  }, [visible, rendered, reduced, sheetProgress, backdropOpacity]);

  useEffect(() => {
    if (!rendered || Platform.OS !== 'android') return;
    syncModalCursorOnAndroid();
    const t1 = setTimeout(syncModalCursorOnAndroid, 40);
    const t2 = setTimeout(syncModalCursorOnAndroid, 160);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [rendered]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const sheetAnimStyle = useAnimatedStyle(() => {
    const p = sheetProgress.get();
    if (reduced) {
      return { opacity: p };
    }
    return {
      opacity: Math.min(1, p * 1.6),
      transform: isDialog
        ? [
            { translateY: (1 - p) * 18 },
            { scale: 0.94 + p * 0.06 },
          ]
        : [
            { translateY: (1 - p) * 280 },
            { scale: 0.97 + p * 0.03 },
          ],
    };
  }, [isDialog, reduced]);

  if (!rendered) return null;

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
      onShow={syncModalCursorOnAndroid}
    >
      <View style={[styles.modalRoot, isDialog && styles.modalRootDialog]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: backdropColor }, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss dialog" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheetOuter,
            isDialog && styles.dialogDefaults,
            sheetStyle,
            isDialog && styles.dialogRadiusOverride,
            sheetAnimStyle,
          ]}
        >
          {showHandle && !isDialog && (
            <View style={styles.handleWrap}>
              <View style={[styles.handle, { backgroundColor: handleColor }]} />
            </View>
          )}
          {children}
        </Animated.View>
        <AppKeyboardSheet />
        <GlobalTooltipOverlay />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalRootDialog: {
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  sheetOuter: {
    width: '100%',
    overflow: 'hidden',
  },
  dialogDefaults: {
    maxWidth: 600,
    maxHeight: '88%',
  },
  dialogRadiusOverride: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
});
