/**
 * @file AvatarEditModal.tsx
 * @description Accessible profile avatar customization bottom sheet.
 * Supports local photos, web image URLs, and resetting to the monogram default.
 */

import React, { memo, useState, useEffect } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform, Image } from 'react-native';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { resolveAvatarUrl } from '../../../services/api';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader } from '../../ui';

export interface AvatarEditModalProps {
  visible: boolean;
  colors: ThemeColors;
  userName: string | null;
  profilePicture: string | null;
  isSaving: boolean;
  onClose: () => void;
  onPickLocalAvatar: () => Promise<void>;
  onSaveAvatarUrl: (url: string) => Promise<void>;
  onClearAvatar: () => Promise<void>;
}

export const AvatarEditModal = memo(function AvatarEditModal({
  visible,
  colors: c,
  userName,
  profilePicture,
  isSaving,
  onClose,
  onPickLocalAvatar,
  onSaveAvatarUrl,
  onClearAvatar,
}: AvatarEditModalProps) {
  const [avatarUrlInput, setAvatarUrlInput] = useState(profilePicture || '');

  useEffect(() => {
    if (visible) {
      setAvatarUrlInput(profilePicture || '');
    }
  }, [visible, profilePicture]);

  const previewUri = resolveAvatarUrl(avatarUrlInput.trim() || profilePicture);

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
            title="Profile picture"
            subtitle="Choose a photo from your device or paste an image URL"
            icon="image-outline"
            onClose={onClose}
            closeLabel="Close profile picture modal"
          />

          <View style={styles.previewWrap}>
            <View
              style={[
                styles.bigAvatar,
                { backgroundColor: c.cardTotalBg },
              ]}
            >
              {previewUri ? (
                <Image
                  source={{ uri: previewUri }}
                  style={styles.bigAvatarImg}
                />
              ) : (
                <Text display style={[styles.avatarLetter, { color: c.primary }]}>
                  {(userName || 'U').charAt(0).toUpperCase()}
                </Text>
              )}
            </View>
          </View>

          <AppButton
            colors={c}
            label="Browse files & photos"
            icon="images-outline"
            variant="primary"
            size="lg"
            loading={isSaving}
            onPress={() => void onPickLocalAvatar()}
            style={styles.browseBtn}
          />

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
            <Text style={[styles.dividerText, { color: c.textMuted }]}>or paste URL</Text>
            <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
          </View>

          <AppInput
            colors={c}
            label="Image URL"
            icon="link-outline"
            placeholder="https://example.com/avatar.jpg"
            value={avatarUrlInput}
            onChangeText={setAvatarUrlInput}
            autoCapitalize="none"
            autoCorrect={false}
            containerStyle={styles.urlField}
          />

          <AppButton
            colors={c}
            label="Save URL"
            variant="tonal"
            size="md"
            disabled={isSaving}
            onPress={() => void onSaveAvatarUrl(avatarUrlInput.trim())}
          />

          {profilePicture ? (
            <AppButton
              colors={c}
              label="Remove current avatar"
              icon="trash-outline"
              variant="danger"
              size="md"
              disabled={isSaving}
              onPress={() => void onClearAvatar()}
              style={styles.removeBtn}
            />
          ) : null}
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
  previewWrap: {
    alignItems: 'center',
    marginVertical: 14,
  },
  bigAvatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  bigAvatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarLetter: {
    fontSize: 34,
    fontWeight: '600',
  },
  browseBtn: {
    marginBottom: 16,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  urlField: {
    marginBottom: 12,
  },
  removeBtn: {
    marginTop: 10,
  },
});
