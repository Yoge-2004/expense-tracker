/**
 * @file DeleteAccountModal.tsx
 * @description Safe permanent account deletion bottom sheet.
 * Requires explicit typed confirmation of "DELETE" and password validation.
 */

import React, { memo, useState, useEffect } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader } from '../../ui';

export interface DeleteAccountModalProps {
  visible: boolean;
  colors: ThemeColors;
  isDeleting: boolean;
  onClose: () => void;
  onDeleteAccount: (password: string) => Promise<void>;
}

export const DeleteAccountModal = memo(function DeleteAccountModal({
  visible,
  colors: c,
  isDeleting,
  onClose,
  onDeleteAccount,
}: DeleteAccountModalProps) {
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  useEffect(() => {
    if (visible) {
      setDeleteConfirmText('');
      setDeletePassword('');
    }
  }, [visible]);

  const isFormValid =
    deleteConfirmText.trim() === 'DELETE' && deletePassword.trim().length > 0;
  const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);

  const handleDelete = async () => {
    if (!isFormValid || isDeleting) return;
    await onDeleteAccount(deletePassword.trim());
  };

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[styles.sheet, { backgroundColor: c.surface }]}
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.body}>
          <ModalHeader
            colors={c}
            title="Delete account?"
            subtitle="Permanent action — cannot be undone"
            icon="warning-outline"
            onClose={onClose}
            closeLabel="Cancel account deletion"
          />

          <View style={[styles.warningBox, { backgroundColor: c.cardCountBg }]}>
            <Ionicons name="alert-circle-outline" size={18} color={dangerInk} style={styles.warnIcon} />
            <Text style={[styles.warningText, { color: c.text }]}>
              All expenses, budgets, recurring commitments, goals, loans, and categories will be permanently erased.
            </Text>
          </View>

          <View style={styles.fields}>
            <AppInput
              colors={c}
              label="Current account password"
              icon="lock-closed-outline"
              accentColor={c.danger}
              placeholder="Enter current password"
              secureTextEntry
              value={deletePassword}
              onChangeText={setDeletePassword}
            />

            <AppInput
              colors={c}
              label="Type DELETE to confirm"
              icon="trash-outline"
              accentColor={c.danger}
              placeholder="DELETE"
              autoCapitalize="characters"
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
            />
          </View>

          <View style={styles.btnRow}>
            <AppButton
              colors={c}
              label="Cancel"
              variant="ghost"
              size="md"
              onPress={onClose}
              accessibilityLabel="Cancel account deletion"
              style={styles.cancelBtn}
            />

            <AppButton
              colors={c}
              label="Delete account"
              variant="primary"
              bgColor={isFormValid ? c.danger : c.cardCountBg}
              fgColor={isFormValid ? c.onDanger : c.text}
              size="md"
              loading={isDeleting}
              disabled={!isFormValid}
              onPress={() => void handleDelete()}
              accessibilityLabel="Confirm permanent account deletion"
              style={styles.deleteBtn}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </AnimatedSheetModal>
  );
});

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxWidth: 520,
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: 16,
    padding: 13,
    marginBottom: 16,
  },
  warnIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  warningText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  fields: {
    gap: 12,
    marginBottom: 18,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
  },
  deleteBtn: {
    flex: 1.35,
  },
});
