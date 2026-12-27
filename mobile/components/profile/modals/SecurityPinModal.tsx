import { AlertButton, AlertType } from '../../../context/alert/AlertContext';
/**
 * @file SecurityPinModal.tsx
 * @description Accessible 6-digit numeric recovery PIN configuration sheet.
 */

import React, { memo, useState, useEffect } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader } from '../../ui';

/** Proof of identity the server requires before it replaces an existing PIN. */
export interface PinChangeCredential {
  currentPin?: string;
  currentPassword?: string;
}

export interface SecurityPinModalProps {
  visible: boolean;
  colors: ThemeColors;
  /** True when a PIN is already set, so the current PIN (or account password) must be entered to change it. */
  hasExistingPin?: boolean;
  onClose: () => void;
  onSavePin: (pin: string, current?: PinChangeCredential) => Promise<void>;
  showAlert: (title: string, message: string, buttons?: AlertButton[], type?: AlertType) => void;
}

export const SecurityPinModal = memo(function SecurityPinModal({
  visible,
  colors: c,
  hasExistingPin = false,
  onClose,
  onSavePin,
  showAlert,
}: SecurityPinModalProps) {
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [isSavingPin, setIsSavingPin] = useState(false);

  useEffect(() => {
    if (visible) {
      setNewPin('');
      setConfirmPin('');
      setCurrentPin('');
      setCurrentPassword('');
      setIsSavingPin(false);
    }
  }, [visible]);

  const handleSave = async () => {
    if (!/^[0-9]{6}$/.test(newPin.trim())) {
      showAlert('Invalid PIN', 'PIN must be exactly 6 numeric digits.', undefined, 'warning');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      showAlert('Mismatch', 'PIN entries do not match.', undefined, 'warning');
      return;
    }
    let current: PinChangeCredential | undefined;
    if (hasExistingPin) {
      if (/^[0-9]{6}$/.test(currentPin.trim())) {
        current = { currentPin: currentPin.trim() };
      } else if (currentPassword.length > 0) {
        current = { currentPassword };
      } else {
        showAlert(
          'Current PIN required',
          'Enter your current 6-digit PIN, or your account password if you forgot it.',
          undefined,
          'warning'
        );
        return;
      }
    }
    setIsSavingPin(true);
    try {
      await onSavePin(newPin.trim(), current);
    } finally {
      setIsSavingPin(false);
    }
  };

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[styles.sheet, { backgroundColor: c.surface }]}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.body}
        >
          <ModalHeader
            colors={c}
            title="Security PIN setup"
            subtitle="6-digit recovery PIN for instant account access"
            icon="shield-checkmark-outline"
            onClose={onClose}
            closeLabel="Close security PIN setup"
          />

          <Text style={[styles.desc, { color: c.textMuted }]}>
            Configure a 6-digit numeric PIN for zero-email account recovery. You can reset your password anytime even if email OTP is unavailable.
          </Text>

          <View style={styles.fields}>
            {hasExistingPin && (
              <>
                <AppInput
                  colors={c}
                  label="Current 6-digit PIN"
                  icon="key-outline"
                  placeholder="Current 6-digit PIN"
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  numeric
                  value={currentPin}
                  onChangeText={setCurrentPin}
                  accessibilityLabel="Current security PIN"
                />
                <AppInput
                  colors={c}
                  label="Forgot it? Account password"
                  icon="lock-closed-outline"
                  placeholder="Account password (optional)"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  accessibilityLabel="Account password"
                />
              </>
            )}

            <AppInput
              colors={c}
              label="New 6-digit PIN"
              icon="shield-outline"
              placeholder="Enter 6-digit PIN"
              keyboardType="number-pad"
              maxLength={6}
              secureTextEntry
              numeric
              value={newPin}
              onChangeText={setNewPin}
            />

            <AppInput
              colors={c}
              label="Confirm 6-digit PIN"
              icon="checkmark-circle-outline"
              placeholder="Confirm 6-digit PIN"
              keyboardType="number-pad"
              maxLength={6}
              secureTextEntry
              numeric
              value={confirmPin}
              onChangeText={setConfirmPin}
            />
          </View>

          <View style={styles.actions}>
            <AppButton
              colors={c}
              label="Cancel"
              variant="ghost"
              size="md"
              onPress={onClose}
              style={styles.cancelBtn}
            />
            <AppButton
              colors={c}
              label="Save security PIN"
              variant="primary"
              size="md"
              loading={isSavingPin}
              onPress={() => void handleSave()}
              style={styles.saveBtn}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AnimatedSheetModal>
  );
});

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxWidth: 520,
    maxHeight: '88%',
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  desc: {
    fontSize: 13,
    lineHeight: 18.5,
    marginBottom: 16,
  },
  fields: {
    gap: 12,
    marginBottom: 18,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 0.85,
  },
  saveBtn: {
    flex: 1.4,
  },
});
