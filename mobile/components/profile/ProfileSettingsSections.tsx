/**
 * @file ProfileSettingsSections.tsx
 * @description Renders the four profile settings groups (Appearance & ledger,
 * Auto-capture & alerts, App & updates, and Security & account) in either a
 * responsive two-column expanded layout or a stacked single-column layout.
 */

import React from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import type { useProfileController } from '../../hooks/useProfileController';
import { clearSavedPin } from '../../utils/pinVault';
import { DISPLAY_VERSION } from '../../services/appUpdate';
import { StaggeredView } from '../StaggeredView';
import { SettingsRow, SettingsToggleRow } from '../settings/SettingsRow';
import { SettingsSection } from '../settings/SettingsSection';
import { NotificationCaptureCard } from './NotificationCaptureCard';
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
    fingerprintResetEnabled,
    handleCheckUpdate,
    handleOpenNotificationAccess,
    handlePasteAndIngestSms,
    handleSimulateDebit,
    handleToggleInstantDebit,
    handleToggleReminders,
    handleToggleSmartReminders,
    handleToggleTransactionAlerts,
    hasSecurityPin,
    instantDebitEnabled,
    isAtLeastExpanded,
    isBiometricEnabled,
    isBiometricsAvailable,
    isLight,
    logout,
    openUnknownAppsSettings,
    remindersEnabled,
    setAutoUpdateEnabled,
    setEnableFingerprintOnSave,
    setFingerprintResetEnabled,
    setShowAboutModal,
    setShowAlertSwitches,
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
    showAlert,
    showAlertSwitches,
    showSmsTools,
    smartRemindersEnabled,
    toggleBiometrics,
    toggleTheme,
    transactionAlertsEnabled,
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
}
