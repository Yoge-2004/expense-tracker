/**
 * @file useProfileAvatarActions.ts
 * @description Manages profile avatar modal visibility, local device image uploads,
 * remote URL validation/saving, and avatar reset actions for the Profile screen.
 */

import { useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { apiRequest, ApiError } from '../../services/api';

type ShowAlertFn = (
  title: string,
  message?: string,
  buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

export interface UseProfileAvatarActionsParams {
  userId: string | null;
  showAlert: ShowAlertFn;
  updateUserProfile: (data: { profilePictureUrl?: string }) => Promise<void>;
  refreshUserProfile: () => Promise<void>;
}

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const MAX_AVATAR_URL_LENGTH = 512;

/** Hook encapsulating avatar modal state and upload/URL/reset mutations. */
export function useProfileAvatarActions({
  userId,
  showAlert,
  updateUserProfile,
  refreshUserProfile,
}: UseProfileAvatarActionsParams) {
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);

  const handleOpenAvatarModal = () => {
    setShowAvatarModal(true);
  };

  const handlePickLocalAvatar = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['image/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }
      const asset = res.assets[0];
      if (asset.size && asset.size > MAX_AVATAR_BYTES) {
        showAlert('File Too Large', 'Please select an image smaller than 5MB.', undefined, 'warning');
        return;
      }
      setIsSavingAvatar(true);
      const formData = new FormData();
      const webFile = asset.file;
      if (Platform.OS === 'web' && webFile) {
        formData.append('file', webFile);
      } else {
        const filePayload = {
          uri: asset.uri,
          name: asset.name || 'avatar.jpg',
          type: asset.mimeType || 'image/jpeg',
        };
        formData.append('file', filePayload as unknown as Blob);
      }
      await apiRequest<{ profilePictureUrl: string; message: string }>(
        `/users/${userId}/avatar`,
        {
          method: 'POST',
          body: formData,
        }
      );
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        'Profile Picture Updated',
        'Your profile picture has been updated from your device and synced.',
        undefined,
        'success'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not upload photo from device.';
      showAlert('Upload Failed', msg, undefined, 'error');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleSaveAvatar = async (cleanUrl: string) => {
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      showAlert(
        'Invalid URL',
        'Please enter a valid web image URL (starting with https://).',
        undefined,
        'warning'
      );
      return;
    }
    if (cleanUrl.length > MAX_AVATAR_URL_LENGTH) {
      showAlert('URL Too Long', 'Profile image URL cannot exceed 512 characters.', undefined, 'warning');
      return;
    }
    setIsSavingAvatar(true);
    try {
      await updateUserProfile({ profilePictureUrl: cleanUrl });
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        'Profile Picture Updated',
        cleanUrl
          ? 'Your new profile picture has been synced and applied.'
          : 'Profile picture has been reset to default monogram.',
        undefined,
        'success'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not save profile picture.';
      showAlert('Update Failed', msg, undefined, 'error');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleClearAvatar = async () => {
    setIsSavingAvatar(true);
    try {
      if (userId) {
        try {
          await apiRequest(`/users/${userId}/avatar`, { method: 'DELETE' });
        } catch {
          await updateUserProfile({ profilePictureUrl: '' });
        }
      } else {
        await updateUserProfile({ profilePictureUrl: '' });
      }
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        'Avatar Removed',
        'Your profile picture has been reset to the default monogram.',
        undefined,
        'info'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not reset avatar.';
      showAlert('Reset Failed', msg, undefined, 'error');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  return {
    showAvatarModal,
    setShowAvatarModal,
    isSavingAvatar,
    handleOpenAvatarModal,
    handlePickLocalAvatar,
    handleSaveAvatar,
    handleClearAvatar,
  };
}
