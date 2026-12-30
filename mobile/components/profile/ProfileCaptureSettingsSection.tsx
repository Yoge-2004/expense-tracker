/**
 * @file ProfileCaptureSettingsSection.tsx
 * @description Auto-capture, reminders, and SMS diagnostics section extracted from
 * {@link ./ProfileSettingsSections} for SRP.
 */
import React from 'react';
import { Platform, View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { useProfileController } from '../../hooks/profile/useProfileController';
import { StaggeredView } from '../primitives/StaggeredView';
import { SettingsRow, SettingsToggleRow } from '../settings/SettingsRow';
import { SettingsSection } from '../settings/SettingsSection';
import { NotificationCaptureCard } from './NotificationCaptureCard';
import { EmailAlertsCard } from './EmailAlertsCard';
import { profileStyles as styles } from './profileStyles';

type ProfileController = ReturnType<typeof useProfileController>;

export interface ProfileCaptureSettingsSectionProps {
  controller: ProfileController;
}

export function ProfileCaptureSettingsSection({ controller }: ProfileCaptureSettingsSectionProps) {
  const {
    c,
    handleOpenNotificationAccess,
    handlePasteAndIngestSms,
    handleSimulateDebit,
    handleToggleInstantDebit,
    handleToggleReminders,
    handleToggleSmartReminders,
    handleToggleTransactionAlerts,
    instantDebitEnabled,
    isLight,
    remindersEnabled,
    setShowAlertSwitches,
    setShowSmsTools,
    settingsTab,
    showAlertSwitches,
    showSmsTools,
    smartRemindersEnabled,
    transactionAlertsEnabled,
  } = controller;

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
      <EmailAlertsCard colors={c} />
      <SettingsSection colors={c}>
        {settingsTab !== 'capture' && (
          <SettingsRow
            colors={c}
            icon="notifications-outline"
            iconTone="primary"
            title="Reminders & alert toggles"
            subtitle={
              alertsExpanded
                ? 'Hide daily check-ins, insights & debit alerts'
                : 'Daily check-ins, smart schedule & confirmations'
            }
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
            subtitle={
              smsExpanded
                ? 'Hide clipboard ingest, test alert & system settings'
                : 'Clipboard ingest, test alert & system settings'
            }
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
}
