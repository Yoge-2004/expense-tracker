/**
 * @file ProfileModalsHost.tsx
 * @description Renders the modal sheets managed by the Profile screen.
 */

import React, { useState } from 'react';
import { ApiError } from '../../../services/api';
import type { useProfileController } from '../../../hooks/profile/useProfileController';
import { ManageCategoriesModal } from '../../categories/ManageCategoriesModal';
import { MonthlyReportModal } from '../../reports/MonthlyReportModal';
import { HelpGuideModal } from '../../help/HelpGuideModal';
import { AppTourModal } from '../../onboarding/AppTourModal';
import { AboutModal } from '../../about/AboutModal';
import { ThemeStudioModal } from '../../theme-studio/ThemeStudioModal';
import { CurrencySelectorModal } from './CurrencySelectorModal';
import { CursorStyleModal } from './CursorStyleModal';
import { SecurityPinModal } from './SecurityPinModal';
import { AvatarEditModal } from './AvatarEditModal';
import { DeleteAccountModal } from './DeleteAccountModal';

interface ProfileModalsHostProps {
  controller: ReturnType<typeof useProfileController>;
}

export const ProfileModalsHost: React.FC<ProfileModalsHostProps> = ({ controller }) => {
  const [showTourModal, setShowTourModal] = useState(false);

  const {
    c,
    closePinModal,
    currency,
    handleClearAvatar,
    handleExecuteDeleteAccount,
    handlePickLocalAvatar,
    handleSaveAvatar,
    handleSavePin,
    hasSecurityPin,
    isDeletingAccount,
    isLight,
    isSavingAvatar,
    profilePicture,
    setShowAboutModal,
    setShowAvatarModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowDeleteModal,
    setShowHelpModal,
    setShowReportModal,
    setShowThemeStudioModal,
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
    <>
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

      <SecurityPinModal
        visible={showPinModal}
        colors={c}
        hasExistingPin={hasSecurityPin}
        onClose={closePinModal}
        onSavePin={handleSavePin}
        showAlert={showAlert}
      />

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
      <HelpGuideModal
        visible={showHelpModal}
        onClose={() => setShowHelpModal(false)}
        onStartTour={() => {
          setShowHelpModal(false);
          setShowTourModal(true);
        }}
      />
      <AppTourModal visible={showTourModal} onClose={() => setShowTourModal(false)} />
      <AboutModal visible={showAboutModal} onClose={() => setShowAboutModal(false)} />
      <ThemeStudioModal visible={showThemeStudioModal} onClose={() => setShowThemeStudioModal(false)} />
      <CursorStyleModal
        visible={showCursorModal}
        onClose={() => setShowCursorModal(false)}
        colors={c}
        isLight={isLight}
      />
    </>
  );
};
