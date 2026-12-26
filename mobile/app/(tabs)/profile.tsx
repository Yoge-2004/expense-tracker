/**
 * @file profile.tsx
 * @description Settings, preferences, and account management screen.
 * Delegates state, persistence, and side-effect orchestration to `useProfileController`
 * and settings section rendering to `ProfileSettingsSections`.
 */

import React from 'react';
import { View, TouchableOpacity, Image } from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../components/ThemedText';
import { Ionicons } from '@expo/vector-icons';

import { useProfileController } from '../../hooks/useProfileController';
import { ApiError, resolveAvatarUrl } from '../../services/api';
import { DISPLAY_VERSION } from '../../services/appUpdate';
import { ensureColorContrast } from '../../constants/theme';
import { OfflineBanner } from '../../components/OfflineBanner';
import { AmbientAura } from '../../components/AmbientAura';
import { StaggeredView } from '../../components/StaggeredView';
import { ManageCategoriesModal } from '../../components/ManageCategoriesModal';
import { ThemedScrollView } from '../../components/ThemedScrollbar';
import { MonthlyReportModal } from '../../components/MonthlyReportModal';
import { HelpGuideModal } from '../../components/HelpGuideModal';
import { AboutModal } from '../../components/AboutModal';
import { ThemeStudioModal } from '../../components/ThemeStudioModal';
import { CurrencySelectorModal } from '../../components/profile/CurrencySelectorModal';
import { CursorStyleModal } from '../../components/profile/CursorStyleModal';
import { SecurityPinModal } from '../../components/profile/SecurityPinModal';
import { AvatarEditModal } from '../../components/profile/AvatarEditModal';
import { DeleteAccountModal } from '../../components/profile/DeleteAccountModal';
import { ProfileSettingsSections } from '../../components/profile/ProfileSettingsSections';
import { profileStyles as styles } from '../../components/profile/profileStyles';
import { AnimatedUnderlineTabs, AnimatedTabPanel } from '../../components/AnimatedUnderlineTabs';

/** User profile, appearance studio, security PIN, notification capture, and account settings screen. */
export default function ProfileScreen() {
  const controller = useProfileController();
  const {
    c,
    closePinModal,
    contentPadding,
    currItem,
    currency,
    handleCancelEditNickname,
    handleClearAvatar,
    handleExecuteDeleteAccount,
    handleOpenAvatarModal,
    handlePickLocalAvatar,
    handleRetryProfile,
    handleSaveAvatar,
    handleSaveNickname,
    handleSavePin,
    hasSecurityPin,
    insets,
    isAtLeastExpanded,
    isAtLeastLarge,
    isDeletingAccount,
    isEditing,
    isLargeScreen,
    isLight,
    isOffline,
    isSavingAvatar,
    nickname,
    profilePicture,
    retryingProfile,
    setIsEditing,
    setNickname,
    setSettingsTab,
    setShowAboutModal,
    setShowAvatarModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowDeleteModal,
    setShowHelpModal,
    setShowReportModal,
    setShowThemeStudioModal,
    settingsTab,
    showAboutModal,
    showAlert,
    showAvatarModal,
    showCategoryModal,
    showCurrencyModal,
    showCursorModal,
    showDeleteModal,
    showHelpModal,
    showPinModal,
    showReportModal,
    showThemeStudioModal,
    updateCurrency,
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
        {/* Offline Banner */}
        {isOffline && (
          <View style={{ marginBottom: 16 }}>
            <OfflineBanner
              message="Server is offline · profile changes will sync when connected"
              onRetry={handleRetryProfile}
              retrying={retryingProfile}
            />
          </View>
        )}

        {/* Header */}
        <View style={styles.header}>
          <Text display style={[styles.pageTitle, { color: c.text }]}>Profile</Text>
          <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
            Appearance, alerts, currency, and security
          </Text>
        </View>

        {/* User Card (tonal M3 surface) */}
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
                  <Text
                    style={[
                      styles.memberBadgeText,
                      { color: ensureColorContrast(c.primary, c.cardTotalBg, 4.5) },
                    ]}
                    numberOfLines={1}
                  >
                    {isLight ? 'Light' : 'Dark'} · {currItem?.code || currency} · {hasSecurityPin ? 'PIN active' : 'No PIN'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </StaggeredView>

        {/* Quick Settings Filter (animated hairline underline tabs) */}
        <AnimatedUnderlineTabs
          tabs={[
            { key: 'all', label: 'All' },
            { key: 'appearance', label: 'Style' },
            { key: 'capture', label: 'Alerts' },
            { key: 'security', label: 'Security' },
            { key: 'app', label: 'App' },
          ]}
          activeKey={settingsTab}
          onChange={setSettingsTab}
          colors={c}
          style={{ marginBottom: 20 }}
        />

        <AnimatedTabPanel
          tabKey={settingsTab}
          tabIndex={['all', 'appearance', 'capture', 'security', 'app'].indexOf(settingsTab)}
        >
          <ProfileSettingsSections controller={controller} />
        </AnimatedTabPanel>

        <Text numeric style={[styles.versionFooter, { color: c.textMuted }]}>
          ExpenseTracker · {DISPLAY_VERSION}
        </Text>

        <View style={{ height: 28 }} />
      </ThemedScrollView>

      {insets.top > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: c.bg,
            opacity: 0.92,
          }}
        />
      )}

      {/* Profile Avatar Modal */}
      <AvatarEditModal
        visible={showAvatarModal}
        colors={c}
        userName={userName}
        profilePicture={profilePicture}
        isSaving={isSavingAvatar}
        onClose={() => setShowAvatarModal(false)}
        onPickLocalAvatar={handlePickLocalAvatar}
        onSaveAvatarUrl={handleSaveAvatar}
        onClearAvatar={handleClearAvatar}
      />

      {/* Currency Picker Modal */}
      <CurrencySelectorModal
        visible={showCurrencyModal}
        currency={currency}
        colors={c}
        onClose={() => setShowCurrencyModal(false)}
        onSelectCurrency={async (code) => {
          try {
            await updateCurrency(code);
            setShowCurrencyModal(false);
          } catch (e: unknown) {
            const msg = e instanceof ApiError ? e.message : 'Could not update your currency.';
            showAlert('Currency Update Failed', msg, undefined, 'error');
          }
        }}
      />

      {/* Security PIN Setup Modal */}
      <SecurityPinModal
        visible={showPinModal}
        colors={c}
        hasExistingPin={hasSecurityPin}
        onClose={closePinModal}
        onSavePin={handleSavePin}
        showAlert={showAlert}
      />

      {/* Delete Account Modal */}
      <DeleteAccountModal
        visible={showDeleteModal}
        colors={c}
        isDeleting={isDeletingAccount}
        onClose={() => setShowDeleteModal(false)}
        onDeleteAccount={handleExecuteDeleteAccount}
      />

      <MonthlyReportModal visible={showReportModal} onClose={() => setShowReportModal(false)} />
      <ManageCategoriesModal
        visible={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onCategoriesUpdated={() => { }}
      />
      <HelpGuideModal visible={showHelpModal} onClose={() => setShowHelpModal(false)} />
      <AboutModal visible={showAboutModal} onClose={() => setShowAboutModal(false)} />
      <ThemeStudioModal visible={showThemeStudioModal} onClose={() => setShowThemeStudioModal(false)} />
      <CursorStyleModal
        visible={showCursorModal}
        onClose={() => setShowCursorModal(false)}
        colors={c}
        isLight={isLight}
      />
    </View>
  );
}
