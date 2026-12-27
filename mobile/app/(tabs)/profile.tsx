/**
 * @file profile.tsx
 * @description Settings, preferences, and account management screen.
 * Delegates state, persistence, and side-effect orchestration to `useProfileController`,
 * settings section rendering to `ProfileSettingsSections`, and modal sheets to `ProfileModalsHost`.
 */

import React from 'react';
import { View, TouchableOpacity, Image } from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../components/primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';

import { useProfileController } from '../../hooks/profile/useProfileController';
import { resolveAvatarUrl } from '../../services/api';
import { DISPLAY_VERSION } from '../../services/appUpdate';
import { ensureColorContrast } from '../../constants/theme';
import { OfflineBanner } from '../../components/OfflineBanner';
import { AmbientAura } from '../../components/primitives/AmbientAura';
import { StaggeredView } from '../../components/primitives/StaggeredView';
import { ThemedScrollView } from '../../components/primitives/ThemedScrollbar';
import { ProfileSettingsSections } from '../../components/profile/ProfileSettingsSections';
import { ProfileModalsHost } from '../../components/profile/modals/ProfileModalsHost';
import { profileStyles as styles } from '../../components/profile/profileStyles';
import { AnimatedUnderlineTabs, AnimatedTabPanel } from '../../components/primitives/AnimatedUnderlineTabs';

const SETTINGS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'appearance', label: 'Style' },
  { key: 'capture', label: 'Auto-capture' },
  { key: 'security', label: 'Security' },
  { key: 'app', label: 'App' },
] as const;

const SETTINGS_TAB_KEYS = ['all', 'appearance', 'capture', 'security', 'app'];

/** User profile, appearance studio, security PIN, notification capture, and account settings screen. */
export default function ProfileScreen() {
  const controller = useProfileController();
  const {
    c,
    contentPadding,
    currItem,
    currency,
    handleCancelEditNickname,
    handleOpenAvatarModal,
    handleRetryProfile,
    handleSaveNickname,
    hasSecurityPin,
    insets,
    isAtLeastExpanded,
    isAtLeastLarge,
    isEditing,
    isLargeScreen,
    isLight,
    isOffline,
    nickname,
    profilePicture,
    retryingProfile,
    setIsEditing,
    setNickname,
    setSettingsTab,
    settingsTab,
    userName,
  } = controller;

  return (
    <View style={[styles.screenWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />

      <ThemedScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 10, 48),
            maxWidth: isAtLeastLarge ? 1240 : isAtLeastExpanded ? 1040 : isLargeScreen ? 720 : undefined,
            alignSelf: isLargeScreen ? 'center' : undefined,
            width: isLargeScreen ? '100%' : undefined,
            paddingLeft: Math.max(contentPadding, insets.left),
            paddingRight: Math.max(contentPadding, insets.right),
            paddingBottom: Math.max(insets.bottom + 20, 36),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {isOffline && (
          <View style={{ marginBottom: 16 }}>
            <OfflineBanner
              message="Server is offline · profile changes will sync when connected"
              onRetry={handleRetryProfile}
              retrying={retryingProfile}
            />
          </View>
        )}

        <View style={styles.header}>
          <Text display style={[styles.pageTitle, { color: c.text }]}>Profile</Text>
          <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
            Appearance, alerts, currency, and security
          </Text>
        </View>

        <StaggeredView delay={80} direction="up">
          <View style={[styles.userCard, { backgroundColor: c.cardTotalBg }]}>
            <View style={styles.userCardTop}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleOpenAvatarModal}
                style={styles.avatarWrapper}
                accessibilityRole="button"
                accessibilityLabel="Update profile picture"
              >
                <View style={[styles.bigAvatar, { backgroundColor: c.primary }]}>
                  {profilePicture ? (
                    <Image source={{ uri: resolveAvatarUrl(profilePicture) || undefined }} style={styles.bigAvatarImg} />
                  ) : (
                    <Text style={[styles.avatarLetter, { color: c.onPrimary }]}>{(userName || 'U').charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <View style={[styles.avatarEditBadge, { backgroundColor: c.card }]}>
                  <Ionicons name="camera" size={12} color={ensureColorContrast(c.primary, c.card, 4.5)} />
                </View>
              </TouchableOpacity>
              <View style={styles.userMeta}>
                {isEditing ? (
                  <View style={styles.editRow}>
                    <TextInput
                      style={[
                        styles.editInput,
                        { backgroundColor: c.card, color: c.text },
                      ]}
                      value={nickname}
                      onChangeText={setNickname}
                      maxLength={50}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={handleSaveNickname}
                      accessibilityLabel="Display name"
                    />
                    <TouchableOpacity
                      onPress={handleSaveNickname}
                      style={[styles.saveNickBtn, { backgroundColor: c.primary }]}
                      accessibilityLabel="Save display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="checkmark" size={16} color={c.onPrimary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleCancelEditNickname}
                      style={[styles.cancelNickBtn, { backgroundColor: c.card }]}
                      accessibilityLabel="Cancel editing display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="close" size={16} color={c.textMuted} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.nameRow}>
                    <Text display style={[styles.userNameText, { color: c.text }]}>{userName || 'User'}</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setNickname(userName || '');
                        setIsEditing(true);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Edit display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="pencil-outline" size={16} color={c.textMuted} />
                    </TouchableOpacity>
                  </View>
                )}
                <View style={styles.profileSummaryRow}>
                  <Text style={[styles.memberBadgeText, { color: ensureColorContrast(c.primary, c.cardTotalBg, 4.5) }]} numberOfLines={1}>
                    {isLight ? 'Light' : 'Dark'} · {currItem?.code || currency} · {hasSecurityPin ? 'PIN active' : ''}
                  </Text>
                  {!hasSecurityPin && (
                    <TouchableOpacity onPress={() => setSettingsTab('security')} accessibilityRole="button" accessibilityLabel="Set a security PIN" hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}>
                      <Text style={[styles.memberBadgeText, { color: ensureColorContrast(c.primary, c.cardTotalBg, 4.5), textDecorationLine: 'underline' }]}>Set a PIN</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </View>
          </View>
        </StaggeredView>

        <AnimatedUnderlineTabs
          tabs={[...SETTINGS_TABS]}
          activeKey={settingsTab}
          onChange={setSettingsTab}
          colors={c}
          style={{ marginBottom: 20 }}
        />

        <AnimatedTabPanel
          tabKey={settingsTab}
          tabIndex={SETTINGS_TAB_KEYS.indexOf(settingsTab)}
        >
          <ProfileSettingsSections controller={controller} />
        </AnimatedTabPanel>

        <Text numeric style={[styles.versionFooter, { color: c.textMuted }]}>
          ExpenseTracker · {DISPLAY_VERSION}
        </Text>

        <View style={{ height: 28 }} />
      </ThemedScrollView>


      <ProfileModalsHost controller={controller} />
    </View>
  );
}
