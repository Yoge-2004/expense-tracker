/**
 * @file AlertContext.tsx
 * @description Global custom in-app Alert and Confirmation modal context.
 * Replaces native OS dialogs with a modern, animated theme-aware notification card.
 */

import React, { createContext, useCallback, useContext, useState } from 'react';
import { Animated } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors } from '../../constants/theme';
import { useAuth } from '../auth/AuthContext';
import { AlertModalView } from './AlertModalView';

export type AlertType = 'default' | 'success' | 'error' | 'warning' | 'info' | 'destructive';

export interface AlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive' | 'secondary' | 'teal' | 'accent';
  onPress?: () => void;
}

export interface AlertConfig {
  title: string;
  message?: string;
  buttons?: AlertButton[];
  type?: AlertType;
}

interface AlertContextType {
  showAlert: (
    title: string,
    message?: string,
    buttons?: AlertButton[],
    type?: AlertType
  ) => void;
  hideAlert: () => void;
}

const AlertContext = createContext<AlertContextType | undefined>(undefined);

export const AlertProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme || 'dark'];

  const [visible, setVisible] = useState(false);
  const [config, setConfig] = useState<AlertConfig>({ title: '' });
  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [scaleAnim] = useState(() => new Animated.Value(0.92));

  const showAlert = useCallback(
    (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      type: AlertType = 'default'
    ) => {
      if (type === 'error' || type === 'destructive') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      } else if (type === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else if (type === 'warning') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }

      setConfig({
        title,
        message,
        buttons: buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }],
        type,
      });
      setVisible(true);

      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 65, useNativeDriver: true }),
      ]).start();
    },
    [fadeAnim, scaleAnim]
  );

  const hideAlert = useCallback(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 0, duration: 140, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 0.94, duration: 140, useNativeDriver: true }),
    ]).start(() => {
      setVisible(false);
    });
  }, [fadeAnim, scaleAnim]);

  const handleButtonPress = useCallback(
    (btn: AlertButton) => {
      hideAlert();
      if (btn.onPress) {
        setTimeout(() => {
          btn.onPress?.();
        }, 100);
      }
    },
    [hideAlert]
  );

  return (
    <AlertContext.Provider value={{ showAlert, hideAlert }}>
      {children}
      <AlertModalView
        visible={visible}
        config={config}
        colors={c}
        fadeAnim={fadeAnim}
        scaleAnim={scaleAnim}
        onDismiss={hideAlert}
        onButtonPress={handleButtonPress}
      />
    </AlertContext.Provider>
  );
};

/**
 * Hook to access global in-app alert and confirmation dialog.
 */
export function useAlert(): AlertContextType {
  const context = useContext(AlertContext);
  if (!context) {
    throw new Error('useAlert must be used within an AlertProvider');
  }
  return context;
}
