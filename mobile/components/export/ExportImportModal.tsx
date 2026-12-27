/**
 * @module components/ExportImportModal
 * @description Presentation modal sheet for exporting and importing ledgers (SRP).
 * All transfer/download/import state and side effects live in {@link ../hooks/useExportImportController}.
 */
import { styles } from './exportImportStyles';
import React from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, ModalHeader, SignaturePulseMark } from '../ui';
import { Ionicons } from '@expo/vector-icons';
import { ExportExpenseItem, useExportImportController } from '../../hooks/exportImport/useExportImportController';
import { ExportServerJobsCard } from './ExportServerJobsCard';
import { ExportPeriodSelector } from './ExportPeriodSelector';

export type { ExportExpenseItem };

interface Props {
  visible: boolean;
  expenses: ExportExpenseItem[];
  onClose: () => void;
  onDataImported: () => void;
}

const DEVICE_ACTIONS = [
  ['export', 'Export device copy', 'Saves a file; works offline', 'download-outline'],
  ['check', 'Compare with server', 'Shows what is missing', 'git-compare-outline'],
  ['restore', 'Restore to server', 'Uploads only missing records', 'cloud-upload-outline'],
  ['import', 'Import device copy file', 'Load a saved copy file', 'document-attach-outline'],
] as const;

const EXECUTIVE_EXPORTS = [
  ['excel', 'Excel Dashboard', 'PowerBI-style workbook', 'grid-outline'],
  ['pdf', 'Executive PDF', 'Insights + KPI report', 'document-text-outline'],
  ['html', 'HTML Statement', 'Obsidian & Gold web report', 'globe-outline'],
  ['csv', 'CSV Ledger', 'Fresh filtered transactions', 'receipt-outline'],
  ['json', 'JSON Ledger', 'Fresh raw transaction data', 'code-slash-outline'],
  ['summary', 'Summary', 'Compact management brief', 'analytics-outline'],
] as const;

const IMPORT_ACTIONS = [
  ['excel', 'Import Excel'],
  ['csv', 'Import CSV'],
  ['json', 'Import JSON'],
] as const;

export const ExportImportModal: React.FC<Props> = ({ visible, onClose, onDataImported }) => {
  const {
    c,
    userId,
    token,
    showAlert,
    updateProgress,
    width,
    mode,
    setMode,
    month,
    setMonth,
    year,
    setYear,
    from,
    setFrom,
    to,
    setTo,
    busy,
    json,
    setJson,
    showJson,
    setShowJson,
    transferProgress,
    serverJobs,
    range,
    refreshServerJobs,
    downloadReport,
    downloadHtmlReport,
    exportDataFile,
    importFile,
    runDeviceAction,
    importJson,
    cancelTransferJob,
    downloadTransferJobToDevice,
  } = useExportImportController(visible, onClose, onDataImported);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.card,
        {
          backgroundColor: c.surface,
          maxHeight: '94%',
          width: width >= 700 ? 680 : '100%',
          borderWidth: 0,
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title="Export center"
        subtitle="Live data, precise periods, executive reports"
        icon="download-outline"
        onClose={onClose}
        closeLabel="Close export center"
      />
      <ScrollView showsVerticalScrollIndicator={false}>
        <ExportServerJobsCard
          colors={c}
          userId={userId}
          token={token}
          serverJobs={serverJobs}
          transferProgress={transferProgress}
          refreshServerJobs={refreshServerJobs}
          cancelTransferJob={cancelTransferJob}
          downloadTransferJobToDevice={downloadTransferJobToDevice}
          updateProgress={updateProgress}
          showAlert={showAlert}
        />

        <Text style={[styles.label, { color: c.textMuted }]}>SAFETY COPY ON THIS PHONE</Text>
        <View style={styles.grid}>
          {DEVICE_ACTIONS.map(([key, title, sub, icon]) => (
            <TouchableOpacity
              key={key}
              disabled={busy !== null}
              onPress={() => runDeviceAction(key)}
              style={[styles.action, { backgroundColor: c.inputBg, borderColor: c.border }]}
            >
              <View style={[styles.icon, { backgroundColor: c.primary + '20' }]}>
                <Ionicons name={icon} size={20} color={c.primary} />
              </View>
              <Text style={[styles.actionTitle, { color: c.text }]}>{title}</Text>
              <Text style={[styles.actionSub, { color: c.textMuted }]}>{sub}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <ExportPeriodSelector
          colors={c}
          mode={mode}
          setMode={setMode}
          month={month}
          setMonth={setMonth}
          year={year}
          setYear={setYear}
          from={from}
          setFrom={setFrom}
          to={to}
          setTo={setTo}
          rangeLabel={range.label}
        />

        <Text style={[styles.label, { color: c.textMuted }]}>2. EXECUTIVE EXPORTS</Text>
        <View style={styles.grid}>
          {EXECUTIVE_EXPORTS.map(([key, title, sub, icon]) => (
            <TouchableOpacity
              key={key}
              disabled={busy !== null}
              onPress={() => {
                if (key === 'excel' || key === 'pdf') void downloadReport(key);
                else if (key === 'html') void downloadHtmlReport();
                else void exportDataFile(key);
              }}
              style={[styles.action, { backgroundColor: c.inputBg, borderColor: c.border }]}
            >
              <View style={[styles.icon, { backgroundColor: c.primary + '20' }]}>
                {busy === key ? (
                  <SignaturePulseMark color={c.primary} accentColor={c.accent} size="sm" />
                ) : (
                  <Ionicons name={icon} size={20} color={c.primary} />
                )}
              </View>
              <Text style={[styles.actionTitle, { color: c.text }]}>{title}</Text>
              <Text style={[styles.actionSub, { color: c.textMuted }]}>{sub}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.label, { color: c.textMuted, marginTop: 22 }]}>3. IMPORT</Text>
        <View style={styles.grid}>
          {IMPORT_ACTIONS.map(([key, title]) => (
            <TouchableOpacity
              key={key}
              disabled={busy !== null}
              onPress={() => void importFile(key)}
              style={[styles.action, { backgroundColor: c.inputBg, borderColor: c.border }]}
            >
              <View style={[styles.icon, { backgroundColor: c.primary + '20' }]}>
                <Ionicons name="cloud-upload-outline" size={20} color={c.primary} />
              </View>
              <Text style={[styles.actionTitle, { color: c.text }]}>{title}</Text>
              <Text style={[styles.actionSub, { color: c.textMuted }]}>
                Refreshes dashboard after import
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          onPress={() => setShowJson((v) => !v)}
          style={[styles.paste, { borderColor: c.border, backgroundColor: c.inputBg }]}
        >
          <Text style={[styles.actionTitle, { color: c.text }]}>Paste JSON manually</Text>
          <Ionicons name={showJson ? 'chevron-up' : 'chevron-down'} size={18} color={c.text} />
        </TouchableOpacity>
        {showJson && (
          <View style={[styles.jsonBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
            <TextInput
              value={json}
              onChangeText={setJson}
              multiline
              numberOfLines={6}
              placeholder='[{"description":"Groceries","amount":450,"expenseDate":"2026-09-09","categoryId":1}]'
              placeholderTextColor={c.textMuted}
              style={[styles.jsonInput, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
            <AppButton
              colors={c}
              label="Ingest & refresh"
              icon="cloud-upload-outline"
              variant="primary"
              size="md"
              onPress={importJson}
            />
          </View>
        )}
      </ScrollView>
    </AnimatedSheetModal>
  );
};
