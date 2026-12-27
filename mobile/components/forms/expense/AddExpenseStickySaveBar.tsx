/**
 * @file AddExpenseStickySaveBar.tsx
 * @description Keyboard-aware sticky submit bar for {@link ../../../app/(tabs)/add-expense.tsx}.
 * Appears directly above the soft keyboard while editing so users can save without dismissing
 * the keyboard or scrolling to the bottom of the form.
 */

import React, { useEffect, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { ThemeColors } from '../../../constants/theme';
import { spacing } from '../../../constants/themeTypography';
import { AppButton } from '../../ui';

/** Props for {@link AddExpenseStickySaveBar}. */
export interface AddExpenseStickySaveBarProps {
  colors: ThemeColors;
  label: string;
  loading: boolean;
  onPress: () => void;
  paddingHorizontal: number;
}

/** Pinned save action rendered only while the soft keyboard is visible on native platforms. */
export const AddExpenseStickySaveBar: React.FC<AddExpenseStickySaveBarProps> = ({
  colors: c,
  label,
  loading,
  onPress,
  paddingHorizontal,
}) => {
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (!keyboardVisible) return null;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: c.card,
          borderTopColor: c.border,
          paddingHorizontal,
        },
      ]}
    >
      <AppButton
        colors={c}
        label={label}
        icon="checkmark-circle-outline"
        iconPosition="right"
        size="md"
        loading={loading}
        onPress={onPress}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.xs + 2,
    paddingBottom: spacing.xs + 2,
  },
});
