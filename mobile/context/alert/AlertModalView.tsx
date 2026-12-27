/**
 * @file AlertModalView.tsx
 * @description Presentational animated alert modal rendered by AlertProvider.
 */
import React from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemeColors } from '../../constants/theme';
import { ThemedText as Text } from '../../components/primitives/ThemedText';
import type { AlertButton, AlertConfig, AlertType } from './AlertContext';

interface AlertModalViewProps {
  visible: boolean;
  config: AlertConfig;
  colors: ThemeColors;
  fadeAnim: Animated.Value;
  scaleAnim: Animated.Value;
  onDismiss: () => void;
  onButtonPress: (btn: AlertButton) => void;
}

function getAlertIconInfo(type: AlertType | undefined, c: ThemeColors) {
  switch (type) {
    case 'success':
      return { name: 'checkmark-circle' as const, color: c.success, bg: c.success + '20' };
    case 'error':
      return { name: 'close-circle' as const, color: c.danger, bg: c.danger + '20' };
    case 'destructive':
      return { name: 'trash' as const, color: c.danger, bg: c.danger + '20' };
    case 'warning':
      return { name: 'warning' as const, color: c.warning, bg: c.warning + '20' };
    case 'info':
      return { name: 'information-circle' as const, color: c.highlight, bg: c.highlight + '20' };
    default:
      return { name: 'notifications' as const, color: c.primary, bg: c.primary + '20' };
  }
}

function resolveButtonPalette(btn: AlertButton, c: ThemeColors) {
  if (btn.style === 'destructive' || btn.style === 'accent') {
    return { btnBg: c.danger, textColor: c.onDanger, borderColor: 'transparent', borderWidth: 0 };
  }
  if (btn.style === 'teal') {
    return { btnBg: c.success, textColor: c.onSuccess, borderColor: 'transparent', borderWidth: 0 };
  }
  if (btn.style === 'secondary') {
    return { btnBg: c.inputBg, textColor: c.text, borderColor: c.border, borderWidth: 1 };
  }
  if (btn.style === 'cancel') {
    return { btnBg: c.inputBg, textColor: c.textMuted, borderColor: c.border, borderWidth: 1 };
  }
  return { btnBg: c.primary, textColor: c.onPrimary, borderColor: 'transparent', borderWidth: 0 };
}

export const AlertModalView: React.FC<AlertModalViewProps> = ({
  visible,
  config,
  colors: c,
  fadeAnim,
  scaleAnim,
  onDismiss,
  onButtonPress,
}) => {
  const icon = getAlertIconInfo(config.type, c);

  return (
    <Modal visible={visible} transparent={true} animationType="none" onRequestClose={onDismiss}>
      <TouchableWithoutFeedback onPress={onDismiss}>
        <Animated.View style={[styles.backdrop, { opacity: fadeAnim }]}>
          <TouchableWithoutFeedback>
            <Animated.View
              style={[
                styles.card,
                {
                  backgroundColor: c.card,
                  borderColor: c.border,
                  shadowColor: c.primary,
                  transform: [{ scale: scaleAnim }],
                },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onDismiss}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                style={[styles.closeXBtn, { backgroundColor: c.inputBg }]}
                accessibilityRole="button"
                accessibilityLabel="Close alert"
              >
                <Ionicons name="close" size={16} color={c.textMuted} />
              </TouchableOpacity>

              <View style={[styles.iconWrap, { backgroundColor: icon.bg }]}>
                <Ionicons name={icon.name} size={28} color={icon.color} />
              </View>

              <Text style={[styles.title, { color: c.text }]}>{config.title}</Text>
              {!!config.message && (
                <Text style={[styles.message, { color: c.textMuted }]}>{config.message}</Text>
              )}

              <View
                style={[
                  styles.buttonContainer,
                  config.buttons && config.buttons.length > 2 && { flexDirection: 'column' },
                ]}
              >
                {config.buttons?.map((btn, idx) => {
                  const palette = resolveButtonPalette(btn, c);
                  return (
                    <TouchableOpacity
                      key={idx}
                      activeOpacity={0.8}
                      onPress={() => onButtonPress(btn)}
                      accessibilityRole="button"
                      accessibilityLabel={btn.text}
                      style={[
                        styles.actionBtn,
                        {
                          backgroundColor: palette.btnBg,
                          borderColor: palette.borderColor,
                          borderWidth: palette.borderWidth,
                          flex: (config.buttons?.length || 1) <= 2 ? 1 : undefined,
                        },
                      ]}
                    >
                      <Text style={[styles.actionBtnText, { color: palette.textColor }]}>
                        {btn.text}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Animated.View>
          </TouchableWithoutFeedback>
        </Animated.View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    maxWidth: 360,
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 12,
  },
  closeXBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  actionBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
