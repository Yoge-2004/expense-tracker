/**
 * @file MonthlyReportModal.tsx
 * @description Monthly Financial Report period-selector modal shell.
 * Delegates state, inception calculation, and export/email dispatch to
 * `useMonthlyReportController`, transfer progress UI to `MonthlyReportTransferCard`,
 * and statement preview rendering to `MonthlyReportPreviewModal`.
 */

import React from 'react';
import { TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import { styles } from './monthlyReportStyles';
import { MonthlyReportPreviewModal } from './MonthlyReportPreviewModal';
import { MonthlyReportTransferCard } from './MonthlyReportTransferCard';
import {
  ALL_MONTHS,
  useMonthlyReportController,
} from '../../hooks/exportImport/useMonthlyReportController';

interface MonthlyReportModalProps {
  visible: boolean;
  onClose: () => void;
}

export const MonthlyReportModal: React.FC<MonthlyReportModalProps> = ({ visible, onClose }) => {
  const { width } = useWindowDimensions();
  const isLargeScreen = width >= 600;
  const modalEffectiveWidth = Math.min(width - 40, 560);
  const monthChipWidth = Math.floor((modalEffectiveWidth - 48) / 4);

  const {
    c,
    currSym,
    startYear,
    startMonth,
    availableYears,
    selectedYear,
    selectedMonth,
    selectedMonthObj,
    loading,
    transferProgress,
    reportData,
    showPreviewModal,
    setShowPreviewModal,
    isMonthValid,
    selectYear,
    selectMonth,
    handleFetchReport,
    handleSendEmail,
    handleExportPdf,
    handleExportExcel,
    handleShareHtml,
  } = useMonthlyReportController(visible, onClose);

  return (
    <>
      <AnimatedSheetModal
        visible={visible}
        onClose={onClose}
        handleColor={c.textMuted + '40'}
        sheetStyle={[
          styles.card,
          {
            backgroundColor: c.surface,
            borderBottomLeftRadius: isLargeScreen ? 28 : 0,
            borderBottomRightRadius: isLargeScreen ? 28 : 0,
            maxWidth: 580,
            width: '100%',
            alignSelf: 'center',
            borderWidth: 0,
          },
        ]}
      >
        <ModalHeader
          colors={c}
          title="Financial summary"
          subtitle={`Account inception: ${ALL_MONTHS[startMonth - 1]?.full} ${startYear}`}
          icon="document-text-outline"
          onClose={onClose}
          closeLabel="Close financial summary"
        />

        {transferProgress && transferProgress.active && (
          <MonthlyReportTransferCard colors={c} progress={transferProgress} />
        )}

        <Text style={[styles.sectionLabel, { color: c.textMuted }]}>ACTIVE YEARS</Text>
        <View style={styles.yearRow}>
          {availableYears.map((y) => {
            const isSelected = selectedYear === y;
            return (
              <TouchableOpacity
                key={y}
                activeOpacity={0.8}
                onPress={() => selectYear(y)}
                style={[
                  styles.yearChip,
                  {
                    backgroundColor: isSelected ? c.primary : c.inputBg,
                    borderColor: isSelected ? c.primary : c.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.yearChipText,
                    {
                      color: isSelected ? c.onPrimary : c.text,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}
                >
                  {y}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={[styles.sectionLabel, { color: c.textMuted }]}>SELECT MONTH</Text>
        <View style={styles.monthsGrid}>
          {ALL_MONTHS.map((m) => {
            const isSelected = selectedMonth === m.num;
            const isValid = isMonthValid(m.num);
            return (
              <TouchableOpacity
                key={m.num}
                activeOpacity={0.8}
                disabled={!isValid}
                onPress={() => selectMonth(m.num)}
                style={[
                  styles.monthChip,
                  {
                    width: monthChipWidth,
                    backgroundColor: isSelected ? c.primary : isValid ? c.inputBg : 'transparent',
                    borderColor: isSelected ? c.primary : isValid ? c.border : 'rgba(150,150,150,0.15)',
                    opacity: isValid ? 1 : 0.3,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.monthChipText,
                    {
                      color: isSelected ? c.onPrimary : isValid ? c.text : c.textMuted,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}
                >
                  {m.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View
          style={[
            styles.summaryBanner,
            { backgroundColor: c.primary + '14', borderColor: c.primary + '30' },
          ]}
        >
          <Ionicons name="calendar" size={16} color={c.primary} />
          <Text style={[styles.summaryBannerText, { color: c.text }]}>
            Report Period:{' '}
            <Text style={{ fontWeight: '800', color: c.primary }}>
              {selectedMonthObj?.full} {selectedYear}
            </Text>
          </Text>
        </View>

        <View style={styles.actionsCol}>
          <AppButton
            colors={c}
            label="View financial statement"
            icon="document-text-outline"
            variant="primary"
            size="lg"
            loading={loading}
            onPress={handleFetchReport}
          />

          <AppButton
            colors={c}
            label="Email statement"
            icon="mail-outline"
            variant="tonal"
            size="md"
            disabled={loading}
            onPress={handleSendEmail}
          />

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
            <AppButton
              colors={c}
              label="Export PDF"
              icon="document-text-outline"
              variant="ghost"
              size="md"
              disabled={loading}
              onPress={handleExportPdf}
              style={{ flex: 1 }}
            />

            <AppButton
              colors={c}
              label="Export Excel"
              icon="grid-outline"
              variant="ghost"
              size="md"
              disabled={loading}
              onPress={handleExportExcel}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </AnimatedSheetModal>

      <MonthlyReportPreviewModal
        visible={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        colors={c}
        isLargeScreen={isLargeScreen}
        title={`${selectedMonthObj?.full} ${selectedYear}`}
        currSym={currSym}
        reportData={reportData}
        onShareHtml={handleShareHtml}
      />
    </>
  );
};
