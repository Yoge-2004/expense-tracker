/**
 * @file AlertContext.tsx
 * @description Global custom in-app Alert and Confirmation modal context.
 * Replaces native OS dialogs with a modern, animated theme-aware notification card.
 */

import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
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

  const alertEpochRef = useRef(0);
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const pendingActionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingTimer = useCallback(() => {
    if (pendingActionTimerRef.current !== null) {
      clearTimeout(pendingActionTimerRef.current);
      pendingActionTimerRef.current = null;
    }
  }, []);

  const showAlert = useCallback(
    (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      type: AlertType = 'default'
    ) => {
      alertEpochRef.current += 1;
      clearPendingTimer();
      activeAnimRef.current?.stop();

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

      const anim = Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(scaleAnim, { toValue: 1, friction: 8, tension: 65, useNativeDriver: true }),
      ]);
      activeAnimRef.current = anim;
      anim.start();
    },
    [clearPendingTimer, fadeAnim, scaleAnim]
  );

  const hideAlert = useCallback(() => {
    const hideEpoch = ++alertEpochRef.current;
    clearPendingTimer();
    activeAnimRef.current?.stop();

    const anim = Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 0, duration: 140, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 0.94, duration: 140, useNativeDriver: true }),
    ]);
    activeAnimRef.current = anim;
    anim.start(({ finished }) => {
      if (finished && alertEpochRef.current === hideEpoch) {
        setVisible(false);
      }
    });
  }, [clearPendingTimer, fadeAnim, scaleAnim]);

  const handleButtonPress = useCallback(
    (btn: AlertButton) => {
      hideAlert();
      if (btn.onPress) {
        pendingActionTimerRef.current = setTimeout(() => {
          pendingActionTimerRef.current = null;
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
