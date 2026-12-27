/**
 * @file ProfileSecurityAccountSection.tsx
 * @description Security (biometrics, recovery PIN) and Account (sign out, delete)
 * settings section extracted from {@link ./ProfileSettingsSections} for SRP.
 */
import React from 'react';
import type { useProfileController } from '../../hooks/profile/useProfileController';
import { clearSavedPin } from '../../utils/pinVault';
import { StaggeredView } from '../primitives/StaggeredView';
import { SettingsRow, SettingsToggleRow } from '../settings/SettingsRow';
import { SettingsSection } from '../settings/SettingsSection';

type ProfileController = ReturnType<typeof useProfileController>;

export interface ProfileSecurityAccountSectionProps {
  controller: ProfileController;
}

export function ProfileSecurityAccountSection({ controller }: ProfileSecurityAccountSectionProps) {
  const {
    c,
    fingerprintResetEnabled,
    hasSecurityPin,
    isBiometricEnabled,
    isBiometricsAvailable,
    isLight,
    logout,
    setEnableFingerprintOnSave,
    setFingerprintResetEnabled,
    setShowDeleteModal,
    setShowPinModal,
    settingsTab,
    showAlert,
    toggleBiometrics,
  } = controller;

  return (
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
}
