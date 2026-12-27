/**
 * @file AnimatedButton.tsx
 * @description Legacy button wrapper upgraded onto SignaturePulseMark and borderless tonal surfaces.
 */

import React, { useEffect, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { ThemedText as Text } from './ThemedText';
import { SignaturePulseMark } from '../ui/motion/SignatureLoader';
import { useReducedMotion } from '../../hooks/desktop/useReducedMotion';
import { usePreferences } from '../../context/theme/PreferencesContext';
import { ensureColorContrast, radius } from '../../constants/theme';

interface AnimatedButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'outline';
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
}

export const AnimatedButton: React.FC<AnimatedButtonProps> = ({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  style,
  textStyle,
  icon,
  iconPosition = 'left',
}) => {
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const reducedMotion = useReducedMotion();
  const { themeColors: c } = usePreferences();
  const isDisabled = disabled || loading;

  useEffect(() => {
    return () => {
      scaleAnim.stopAnimation();
    };
  }, [scaleAnim]);

  const handlePressIn = () => {
    if (isDisabled || reducedMotion) return;
    Animated.spring(scaleAnim, {
      toValue: 0.95,
      useNativeDriver: true,
      tension: 120,
      friction: 7,
    }).start();
  };

  const handlePressOut = () => {
    if (isDisabled || reducedMotion) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 90,
      friction: 6,
    }).start();
  };

  const getVariantStyles = (): { container: ViewStyle; text: TextStyle; fg: string } => {
    switch (variant) {
      case 'secondary':
        return {
          container: { backgroundColor: c.inputBg },
          text: { color: c.text },
          fg: c.text,
        };
      case 'danger':
        return {
          container: { backgroundColor: c.danger },
          text: { color: c.onDanger },
          fg: c.onDanger,
        };
      case 'outline': {
        const ink = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);
        return {
          container: { backgroundColor: c.cardTotalBg },
          text: { color: ink },
          fg: ink,
        };
      }
      case 'primary':
      default:
        return {
          container: { backgroundColor: c.primary },
          text: { color: c.onPrimary },
          fg: c.onPrimary,
        };
    }
  };

  const vStyles = getVariantStyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
    >
      <Animated.View
        style={[
          styles.button,
          vStyles.container,
          disabled && styles.disabled,
          style,
          { transform: [{ scale: reducedMotion ? 1 : scaleAnim }] },
        ]}
      >
        {loading ? (
          <SignaturePulseMark color={vStyles.fg} size="sm" />
        ) : (
          <View style={styles.contentContainer}>
            {icon && iconPosition === 'left' && <View style={styles.iconContainer}>{icon}</View>}
            <Text style={[styles.text, vStyles.text, textStyle]}>{title}</Text>
            {icon && iconPosition === 'right' && <View style={styles.iconContainerRight}>{icon}</View>}
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  contentContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  iconContainer: { marginRight: 8 },
  iconContainerRight: { marginLeft: 8 },
  text: { fontSize: 15.5, fontWeight: '700', letterSpacing: 0.2 },
  disabled: { opacity: 0.5 },
});
