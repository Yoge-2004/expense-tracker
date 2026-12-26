/**
 * @file profile.tsx
 * @description Settings, preferences, and account management screen.
 * Delegates state, persistence, and side-effect orchestration to `useProfileController`
 * while rendering the responsive settings layout and companion modals.
 */

import React from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Image,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../components/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { useProfileController } from '../../hooks/useProfileController';
import { ApiError, resolveAvatarUrl } from '../../services/api';
import { clearSavedPin } from '../../utils/pinVault';
import { DISPLAY_VERSION } from '../../services/appUpdate';
import { ensureColorContrast, radius } from '../../constants/theme';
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
import { profileStyles as styles } from '../../components/profile/profileStyles';
import { NotificationCaptureCard } from '../../components/profile/NotificationCaptureCard';
import { AnimatedUnderlineTabs, AnimatedTabPanel } from '../../components/AnimatedUnderlineTabs';
import { SettingsRow, SettingsToggleRow } from '../../components/settings/SettingsRow';
import { SettingsSection } from '../../components/settings/SettingsSection';

/** User profile, appearance studio, security PIN, notification capture, and account settings screen. */
export default function ProfileScreen() {
  const {
    autoUpdateConfig,
    c,
    canInstallPackages,
    checkingUpdate,
    closePinModal,
    contentPadding,
    currItem,
    currency,
    cursorOption,
    fingerprintResetEnabled,
    handleCancelEditNickname,
    handleCheckUpdate,
    handleClearAvatar,
    handleExecuteDeleteAccount,
    handleOpenAvatarModal,
    handleOpenNotificationAccess,
    handlePasteAndIngestSms,
    handlePickLocalAvatar,
    handleRetryProfile,
    handleSaveAvatar,
    handleSaveNickname,
    handleSavePin,
    handleSimulateDebit,
    handleToggleInstantDebit,
    handleToggleReminders,
    handleToggleSmartReminders,
    handleToggleTransactionAlerts,
    hasSecurityPin,
    insets,
    instantDebitEnabled,
    isAtLeastExpanded,
    isAtLeastLarge,
    isBiometricEnabled,
    isBiometricsAvailable,
    isDeletingAccount,
    isEditing,
    isLargeScreen,
    isLight,
    isOffline,
    isSavingAvatar,
    logout,
    nickname,
    openUnknownAppsSettings,
    profilePicture,
    remindersEnabled,
    retryingProfile,
    setAutoUpdateEnabled,
    setEnableFingerprintOnSave,
    setFingerprintResetEnabled,
    setIsEditing,
    setNickname,
    setSettingsTab,
    setShowAboutModal,
    setShowAlertSwitches,
    setShowAvatarModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowDeleteModal,
    setShowHelpModal,
    setShowPinModal,
    setShowReportModal,
    setShowSmsTools,
    setShowThemeStudioModal,
    settingsTab,
    showAboutModal,
    showAlert,
    showAlertSwitches,
    showAvatarModal,
    showCategoryModal,
    showCurrencyModal,
    showCursorModal,
    showDeleteModal,
    showHelpModal,
    showPinModal,
    showReportModal,
    showSmsTools,
    showThemeStudioModal,
    smartRemindersEnabled,
    toggleBiometrics,
    toggleTheme,
    transactionAlertsEnabled,
    updateCurrency,
    updateInfo,
    userName,
  } = useProfileController();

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

        {(() => {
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
          const captureSection = (settingsTab === 'all' || settingsTab === 'capture') && (() => {
          const alertsExpanded = settingsTab === 'capture' || showAlertSwitches;
          const smsExpanded = settingsTab === 'capture' || showSmsTools;

          const reminderRows = (
            <>
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="notifications-outline"
                title="Daily reminders"
                subtitle="Twice-daily check-ins (1:30 PM & 8:30 PM)"
                value={remindersEnabled}
                onValueChange={handleToggleReminders}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="sparkles-outline"
                title="Smart insights & schedule"
                subtitle="Morning plan, bills, weekend & monthly reviews"
                value={smartRemindersEnabled}
                onValueChange={handleToggleSmartReminders}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="checkmark-done-circle-outline"
                title="Transaction confirmations"
                subtitle="In-app notice after recording debits or credits"
                value={transactionAlertsEnabled}
                onValueChange={handleToggleTransactionAlerts}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="flash-outline"
                title="Instant bank debit detection"
                subtitle="Auto-capture expenses from SMS alerts"
                value={instantDebitEnabled}
                onValueChange={handleToggleInstantDebit}
                isLast={settingsTab === 'capture'}
              />
            </>
          );

          const smsToolRows = (
            <>
              <SettingsRow
                colors={c}
                icon="play-outline"
                iconTone="primary"
                title="Test debit simulation"
                subtitle="Simulate receiving a bank debit SMS"
                showChevron
                onPress={handleSimulateDebit}
              />
              <SettingsRow
                colors={c}
                icon="clipboard-outline"
                iconTone="primary"
                title="Ingest copied bank SMS"
                subtitle="Parse SMS text currently on clipboard"
                showChevron
                onPress={handlePasteAndIngestSms}
              />
              <SettingsRow
                colors={c}
                icon="options-outline"
                title="System notification settings"
                subtitle="Manage notification listener access"
                showChevron
                isLast
                onPress={handleOpenNotificationAccess}
              />
            </>
          );

          return (
            <StaggeredView key={`capture-${settingsTab}`} delay={settingsTab === 'all' ? 40 : 0} duration={240} direction="up">
              <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
                {settingsTab === 'capture' ? 'Reminders & notifications' : 'Auto-capture & alerts'}
              </Text>
              <NotificationCaptureCard colors={c} />
              <SettingsSection colors={c}>
                {settingsTab !== 'capture' && (
                  <SettingsRow
                    colors={c}
                    icon="notifications-outline"
                    iconTone="primary"
                    title="Reminders & alert toggles"
                    subtitle={alertsExpanded ? 'Hide daily check-ins, insights & debit alerts' : 'Daily check-ins, smart schedule & confirmations'}
                    showChevron
                    chevronIcon={alertsExpanded ? 'chevron-up' : 'chevron-down'}
                    accessibilityExpanded={alertsExpanded}
                    onPress={() => setShowAlertSwitches((prev) => !prev)}
                  />
                )}
                {alertsExpanded && reminderRows}
                {settingsTab !== 'capture' && (
                  <SettingsRow
                    colors={c}
                    icon="construct-outline"
                    iconTone="primary"
                    title="SMS tools & diagnostics"
                    subtitle={smsExpanded ? 'Hide clipboard ingest, test alert & system settings' : 'Clipboard ingest, test alert & system settings'}
                    showChevron
                    chevronIcon={smsExpanded ? 'chevron-up' : 'chevron-down'}
                    isLast={!smsExpanded}
                    accessibilityExpanded={smsExpanded}
                    onPress={() => setShowSmsTools((prev) => !prev)}
                  />
                )}
                {settingsTab !== 'capture' && smsExpanded && smsToolRows}
              </SettingsSection>

              {settingsTab === 'capture' && (
                <>
                  <SettingsSection colors={c} title="SMS tools & diagnostics">
                    {smsToolRows}
                  </SettingsSection>
                  <View style={[styles.infoCallout, { backgroundColor: c.cardTotalBg }]}>
                    <Text style={[styles.infoCalloutText, { color: c.text }]}>
                      <Text style={{ fontWeight: '700' }}>How bank SMS capture works: </Text>
                      {Platform.OS === 'ios'
                        ? 'Copy a debit alert or set up Apple Shortcuts. ExpenseTracker parses the amount and merchant when you open the app or tap Paste SMS on Add.'
                        : 'Enable Notification Access and Bank SMS permission for automatic background capture, or tap Paste SMS on Add / Ingest copied bank SMS above.'}
                    </Text>
                  </View>
                </>
              )}
            </StaggeredView>
          );
        })();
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
          <StaggeredView key={`security-${settingsTab}`} delay={settingsTab === 'all' ? 120 : 0} duration={240} direction="up">
            <SettingsSection colors={c} title="Security">
              {isBiometricsAvailable && (
                <SettingsToggleRow
                  colors={c}
                  isLight={isLight}
                  icon="finger-print-outline"
                  title="Biometric unlock"
                  subtitle={
                    isBiometricEnabled
                      ? 'Face ID or fingerprint enabled'
                      : 'Off · Use face or fingerprint to unlock'
                  }
                  value={isBiometricEnabled}
                  onValueChange={async (val) => {
                    const ok = await toggleBiometrics(val);
                    if (!ok) showAlert('Biometrics', 'Biometric authentication failed or was cancelled.');
                  }}
                />
              )}
              {isBiometricsAvailable && hasSecurityPin && (
                <SettingsToggleRow
                  colors={c}
                  isLight={isLight}
                  icon="key-outline"
                  iconTone="muted"
                  title="Fingerprint PIN fill"
                  subtitle="Fill your recovery PIN with fingerprint"
                  value={fingerprintResetEnabled}
                  onValueChange={async (on) => {
                    if (on) {
                      setEnableFingerprintOnSave(true);
                      setShowPinModal(true);
                    } else {
                      await clearSavedPin();
                      setFingerprintResetEnabled(false);
                    }
                  }}
                />
              )}
              <SettingsRow
                colors={c}
                icon="shield-checkmark-outline"
                iconTone="primary"
                title="6-digit security PIN"
                subtitle={hasSecurityPin ? 'Recovery without email enabled' : 'Set up for account recovery'}
                value={hasSecurityPin ? 'Active' : 'Off'}
                valueTone={hasSecurityPin ? 'success' : 'muted'}
                showChevron
                isLast
                onPress={() => setShowPinModal(true)}
              />
            </SettingsSection>

            <SettingsSection colors={c} title="Account">
              <SettingsRow
                colors={c}
                icon="log-out-outline"
                title="Sign out"
                onPress={() => {
                  showAlert(
                    'Sign out',
                    'Are you sure you want to sign out of your account?',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Sign out', style: 'default', onPress: () => logout() },
                    ],
                    'info'
                  );
                }}
              />
              <SettingsRow
                colors={c}
                icon="trash-outline"
                title="Delete account"
                destructive
                isLast
                onPress={() => setShowDeleteModal(true)}
              />
            </SettingsSection>
          </StaggeredView>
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
        })()}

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

