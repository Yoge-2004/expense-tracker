/**
 * @file ManageCategoriesModal.tsx
 * @description Bottom-sheet modal for custom category creation and safe deletion.
 * Protects against accidental deletion of categories currently tied to existing
 * transactions or recurring subscriptions.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { Colors } from '../../constants/theme';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import { useManageCategories } from '../../hooks/categories/useManageCategories';
import { CategoryListSection } from './CategoryListSection';

interface ManageCategoriesModalProps {
  /** Controls modal visibility. */
  visible: boolean;
  /** Invoked when dismissing the modal. */
  onClose: () => void;
  /** Callback fired after adding or deleting a category to refresh parent state. */
  onCategoriesUpdated: () => void;
}

/** Interactive category management modal. */
export const ManageCategoriesModal: React.FC<ManageCategoriesModalProps> = ({
  visible,
  onClose,
  onCategoriesUpdated,
}) => {
  const { userId, theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const c = themeColors || Colors[theme];

  const {
    categories,
    usedIds,
    loading,
    newCatName,
    setNewCatName,
    creating,
    formError,
    setFormError,
    loadError,
    fetchCategoriesAndUsage,
    handleCreateCategory,
    handleDeleteCategory,
  } = useManageCategories({ visible, userId, showAlert, onCategoriesUpdated });

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.modalCard,
        {
          backgroundColor: c.surface,
          borderWidth: 0,
          maxWidth: 580,
          alignSelf: 'center',
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Categories"
        subtitle="Add custom categories or remove unused ones"
        icon="pricetags-outline"
        onClose={onClose}
        closeLabel="Close categories"
      />

      <View style={styles.addInputRow}>
        <TextInput
          style={[
            styles.addInput,
            { backgroundColor: c.inputBg, borderWidth: 0, color: c.text },
          ]}
          placeholder="New category name..."
          placeholderTextColor={c.textMuted}
          value={newCatName}
          onChangeText={(text) => {
            setNewCatName(text);
            if (formError) setFormError(null);
          }}
        />
        <AppButton
          colors={c}
          label="Add"
          icon="add"
          size="md"
          loading={creating}
          onPress={handleCreateCategory}
        />
      </View>

      {!!formError && (
        <View
          style={[
            styles.errorBanner,
            { backgroundColor: c.danger + '18', borderColor: c.danger + '55' },
          ]}
        >
          <Ionicons name="alert-circle" size={16} color={c.danger} />
          <Text style={[styles.errorBannerText, { color: c.danger }]}>{formError}</Text>
        </View>
      )}

      <CategoryListSection
        colors={c}
        categories={categories}
        usedIds={usedIds}
        loading={loading}
        loadError={loadError}
        onRetry={() => { void fetchCategoriesAndUsage(); }}
        onDeleteCategory={handleDeleteCategory}
      />
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 24,
    maxHeight: '82%',
  },
  addInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  addInput: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
});
