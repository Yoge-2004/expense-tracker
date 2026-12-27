/**
 * @file ProfileSettingsSections.tsx
 * @description Renders the four profile settings groups (Appearance & ledger,
 * Auto-capture & alerts, App & updates, and Security & account) in either a
 * responsive two-column expanded layout or a stacked single-column layout.
 */

import React from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { useProfileController } from '../../hooks/profile/useProfileController';
import { DISPLAY_VERSION } from '../../services/appUpdate';
import { StaggeredView } from '../primitives/StaggeredView';
import { SettingsRow, SettingsToggleRow } from '../settings/SettingsRow';
import { SettingsSection } from '../settings/SettingsSection';
import { ProfileCaptureSettingsSection } from './ProfileCaptureSettingsSection';
import { ProfileSecurityAccountSection } from './ProfileSecurityAccountSection';
import { profileStyles as styles } from './profileStyles';

type ProfileController = ReturnType<typeof useProfileController>;

interface ProfileSettingsSectionsProps {
  controller: ProfileController;
}

/** Responsive settings sections container for the Profile screen. */
export function ProfileSettingsSections({ controller }: ProfileSettingsSectionsProps) {
  const {
    autoUpdateConfig,
    c,
    canInstallPackages,
    checkingUpdate,
    currItem,
    currency,
    cursorOption,
    handleCheckUpdate,
    isAtLeastExpanded,
    isLight,
    openUnknownAppsSettings,
    setAutoUpdateEnabled,
    setShowAboutModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowHelpModal,
    setShowReportModal,
    setShowThemeStudioModal,
    settingsTab,
    toggleTheme,
    updateInfo,
  } = controller;

  const appearanceSection = (settingsTab === 'all' || settingsTab === 'appearance') && (
    <StaggeredView key={`appearance-${settingsTab}`} delay={0} duration={240} direction="up">
      <SettingsSection colors={c} title="Appearance & ledger">
        <SettingsToggleRow
          colors={c}
          isLight={isLight}
          icon={isLight ? 'sunny-outline' : 'moon-outline'}
          iconTone="muted"
          title="Dark mode"
          subtitle={isLight ? 'Light paper surface' : 'Dark obsidian surface'}
          value={!isLight}
          onValueChange={() => { void toggleTheme(); }}
        />
        <SettingsRow
          colors={c}
          icon="color-palette-outline"
          iconTone="primary"
          title="Appearance studio"
          subtitle="Fonts, wallpapers, and custom colors"
          showChevron
          onPress={() => setShowThemeStudioModal(true)}
          accessibilityLabel="Open Appearance studio"
        />
        <SettingsRow
          colors={c}
          icon="navigate-outline"
          iconTone="muted"
          title="Pointer & tooltips"
          subtitle="Custom cursor design and touch long-press hints"
          value={cursorOption.shortLabel}
          showChevron
          onPress={() => setShowCursorModal(true)}
          accessibilityLabel="Customize pointer cursor and tooltips"
        />
        <SettingsRow
          colors={c}
          leading={<Text style={[styles.menuCurrencySymbol, { color: c.text }]}>{currItem?.symbol || '₹'}</Text>}
          title="Currency"
          subtitle={currItem?.name || currency}
          value={currItem ? `${currItem.symbol} ${currItem.code}` : currency}
          showChevron
          onPress={() => setShowCurrencyModal(true)}
          accessibilityLabel="Select primary currency"
        />
        <SettingsRow
          colors={c}
          icon="pricetags-outline"
          title="Categories"
          subtitle="Create, rename, or remove categories"
          showChevron
          onPress={() => setShowCategoryModal(true)}
          accessibilityLabel="Manage categories"
        />
        <SettingsRow
          colors={c}
          icon="document-text-outline"
          title="Monthly report"
          subtitle="Export, share, or email summaries"
          showChevron
          isLast
          onPress={() => setShowReportModal(true)}
          accessibilityLabel="Open monthly financial report"
        />
      </SettingsSection>
    </StaggeredView>
  );

  const captureSection = (settingsTab === 'all' || settingsTab === 'capture') && (
    <ProfileCaptureSettingsSection controller={controller} />
  );

  const appSection = (settingsTab === 'all' || settingsTab === 'app') && (
    <StaggeredView key={`app-${settingsTab}`} delay={settingsTab === 'all' ? 80 : 0} duration={240} direction="up">
      <SettingsSection colors={c} title="App & updates">
        <SettingsRow
          colors={c}
          icon="book-outline"
          title="User guide & help"
          subtitle="Features, logging tips, and shortcuts"
          showChevron
          onPress={() => setShowHelpModal(true)}
        />
        <SettingsRow
          colors={c}
          icon="cloud-download-outline"
          iconTone="primary"
          title="Check for updates"
          subtitle={
            checkingUpdate
              ? 'Checking latest release...'
              : updateInfo?.hasUpdate
                ? `New release available (${updateInfo.latestVersion})`
                : `${DISPLAY_VERSION} · Up to date`
          }
          showChevron={!checkingUpdate && !updateInfo?.hasUpdate}
          trailing={
            checkingUpdate ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : updateInfo?.hasUpdate ? (
              <View style={[styles.updateBadge, { backgroundColor: c.primary }]}>
                <Text style={[styles.updateBadgeText, { color: c.onPrimary }]}>Update</Text>
              </View>
            ) : undefined
          }
          onPress={handleCheckUpdate}
        />
        {Platform.OS === 'android' && (
          <>
            <SettingsToggleRow
              colors={c}
              isLight={isLight}
              icon="sync-outline"
              iconTone="muted"
              title="Auto-update"
              subtitle={
                autoUpdateConfig.enabled
                  ? 'Checks and prepares updates in the background'
                  : 'Manual update checks only'
              }
              value={autoUpdateConfig.enabled}
              onValueChange={(val) => { void setAutoUpdateEnabled(val); }}
            />
            <SettingsRow
              colors={c}
              icon={canInstallPackages ? 'shield-checkmark-outline' : 'lock-open-outline'}
              iconTone={canInstallPackages ? 'success' : 'warning'}
              title="Install unknown apps"
              subtitle={
                canInstallPackages
                  ? 'Allowed · Ready for direct updates'
                  : 'Action needed · Allow installs from this app'
              }
              showChevron
              onPress={() => { void openUnknownAppsSettings(); }}
            />
          </>
        )}
        <SettingsRow
          colors={c}
          icon="information-circle-outline"
          title="About ExpenseTracker"
          subtitle={`Version ${DISPLAY_VERSION}`}
          showChevron
          isLast
          onPress={() => setShowAboutModal(true)}
        />
      </SettingsSection>
    </StaggeredView>
  );

  const securityAccountSection = (settingsTab === 'all' || settingsTab === 'security') && (
    <ProfileSecurityAccountSection controller={controller} />
  );

  if (isAtLeastExpanded && settingsTab === 'all') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 20 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {appearanceSection}
          {appSection}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {captureSection}
          {securityAccountSection}
        </View>
      </View>
    );
  }

  return (
    <>
      {appearanceSection}
      {captureSection}
      {appSection}
      {securityAccountSection}
    </>
  );
}
