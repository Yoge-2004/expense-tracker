/**
 * @module components/ExportImportModal
 * @description Presentation modal sheet for exporting and importing ledgers (SRP).
 * All transfer/download/import state and side effects live in {@link ../hooks/useExportImportController}.
 */
import { styles } from './exportImportStyles';
import React from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from './ThemedText';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader, SignaturePulseMark } from './ui';
import { Ionicons } from '@expo/vector-icons';
import {
  ExportExpenseItem,
  MONTHS,
  RangeMode,
  useExportImportController,
} from '../hooks/useExportImportController';

export type { ExportExpenseItem };

interface Props {
  visible: boolean;
  expenses: ExportExpenseItem[];
  onClose: () => void;
  onDataImported: () => void;
}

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
            {serverJobs.length > 0 && (
              <View
                style={[
                  styles.transferCard,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: c.borderAccent,
                    marginBottom: 12,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: c.text }}>
                      Background Server Transfers
                    </Text>
                    <Text style={{ fontSize: 11, color: c.textMuted }}>
                      Safe to close app. Completed exports stay ready for 2 hours.
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => void refreshServerJobs()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name="refresh" size={16} color={c.primary} />
                  </TouchableOpacity>
                </View>
                {serverJobs.map((job) => {
                  const active = job.status === 'QUEUED' || job.status === 'RUNNING';
                  return (
                    <View
                      key={job.jobId}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        backgroundColor: c.surface,
                        borderWidth: 1,
                        borderColor: c.border,
                        marginTop: 6,
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: c.text }} numberOfLines={1}>
                            {job.filename || `${job.type} · ${job.scope} (${job.format})`}
                          </Text>
                          <Text style={{ fontSize: 11, color: job.status === 'FAILED' ? c.danger : c.textMuted }} numberOfLines={1}>
                            {job.status} · {job.error || job.stage}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          {job.downloadReady && token && userId && (
                            <TouchableOpacity
                              onPress={async () => {
                                try {
                                  await downloadTransferJobToDevice(userId, token, job);
                                  showAlert('Download Ready', `${job.filename || 'Export'} saved to your device.`);
                                } catch (err: unknown) {
                                  showAlert('Download Failed', err instanceof Error ? err.message : 'Please try again.');
                                }
                              }}
                              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: c.primary }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '800', color: c.onPrimary }}>Save</Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            onPress={async () => {
                              if (!userId) return;
                              try {
                                await cancelTransferJob(userId, job.jobId);
                                void refreshServerJobs();
                              } catch {
                                // ignore
                              }
                            }}
                            style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: c.fillSubtle }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: c.textMuted }}>
                              {active ? 'Cancel' : 'Clear'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
            {transferProgress && transferProgress.active && (
              <View
                style={[
                  styles.transferCard,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: transferProgress.done ? c.success : c.primary,
                  },
                ]}
              >
                <View style={styles.transferHeader}>
                  <View style={styles.transferIconCol}>
                    <View
                      style={[
                        styles.transferIconBox,
                        {
                          backgroundColor:
                            (transferProgress.done ? c.success : c.primary) + '25',
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          transferProgress.done
                            ? 'checkmark-circle'
                            : transferProgress.type === 'export'
                            ? 'cloud-download-outline'
                            : 'cloud-upload-outline'
                        }
                        size={22}
                        color={transferProgress.done ? c.success : c.primary}
                      />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.transferFilename, { color: c.text }]} numberOfLines={1}>
                        {transferProgress.filename}
                      </Text>
                      <Text
                        style={[
                          styles.transferStage,
                          { color: transferProgress.done ? c.success : c.textMuted },
                        ]}
                        numberOfLines={1}
                      >
                        {transferProgress.stage}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                      style={[
                        styles.transferPct,
                        { color: transferProgress.done ? c.success : c.primary },
                      ]}
                    >
                      {Math.round(transferProgress.percent)}%
                    </Text>
                    {transferProgress.done && (
                      <TouchableOpacity
                        onPress={() => updateProgress(null)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="close-circle" size={18} color={c.textMuted} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
                <View style={[styles.transferTrack, { backgroundColor: c.surface }]}>
                  <View
                    style={[
                      styles.transferFill,
                      {
                        width: `${Math.min(100, Math.max(5, transferProgress.percent))}%`,
                        backgroundColor: transferProgress.done ? c.success : c.primary,
                      },
                    ]}
                  />
                </View>
                {transferProgress.detail && (
                  <Text style={[styles.transferDetail, { color: c.textMuted }]}>
                    {transferProgress.detail}
                  </Text>
                )}
              </View>
            )}
            <Text style={[styles.label, { color: c.textMuted }]}>SAFETY COPY ON THIS PHONE</Text>
            <View style={styles.grid}>
              {([
                ['export', 'Export device copy', 'Saves a file; works offline', 'download-outline'],
                ['check', 'Compare with server', 'Shows what is missing', 'git-compare-outline'],
                ['restore', 'Restore to server', 'Uploads only missing records', 'cloud-upload-outline'],
                ['import', 'Import device copy file', 'Load a saved copy file', 'document-attach-outline'],
              ] as const).map(([key, title, sub, icon]) => (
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

            <Text style={[styles.label, { color: c.textMuted, marginTop: 22 }]}>1. SELECT REPORT PERIOD</Text>
            <View style={styles.tabs}>
              {(['month', 'custom', 'all'] as RangeMode[]).map((x) => (
                <TouchableOpacity
                  key={x}
                  onPress={() => setMode(x)}
                  style={[
                    styles.tab,
                    {
                      backgroundColor: mode === x ? c.primary : c.inputBg,
                      borderColor: c.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: mode === x ? c.onPrimary : c.text,
                      fontWeight: '800',
                      fontSize: 12,
                    }}
                  >
                    {x === 'month' ? 'Month & Year' : x === 'custom' ? 'Custom Range' : 'All Time'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {mode === 'month' && (
              <View style={[styles.periodCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
                <View style={styles.yearRow}>
                  <TouchableOpacity onPress={() => setYear((y) => y - 1)}>
                    <Ionicons name="chevron-back" size={20} color={c.text} />
                  </TouchableOpacity>
                  <Text style={[styles.year, { color: c.text }]}>{year}</Text>
                  <TouchableOpacity onPress={() => setYear((y) => y + 1)}>
                    <Ionicons name="chevron-forward" size={20} color={c.text} />
                  </TouchableOpacity>
                </View>
                <View style={styles.monthGrid}>
                  {MONTHS.map((m, i) => (
                    <TouchableOpacity
                      key={m}
                      onPress={() => setMonth(i)}
                      style={[
                        styles.month,
                        {
                          backgroundColor: month === i ? c.primary : c.surface,
                          borderColor: c.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: month === i ? c.onPrimary : c.text,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {m.slice(0, 3)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            {mode === 'custom' && (
              <View style={[styles.periodCard, { backgroundColor: c.cardTotalBg, borderColor: 'transparent' }]}>
                <Text style={[styles.helper, { color: c.textMuted }]}>
                  Enter dates in YYYY-MM-DD format
                </Text>
                <View style={styles.dateRow}>
                  <AppInput
                    colors={c}
                    numeric
                    value={from}
                    onChangeText={setFrom}
                    placeholder="Start date"
                    containerStyle={{ flex: 1 }}
                  />
                  <Text style={{ color: c.textMuted }}>to</Text>
                  <AppInput
                    colors={c}
                    numeric
                    value={to}
                    onChangeText={setTo}
                    placeholder="End date"
                    containerStyle={{ flex: 1 }}
                  />
                </View>
              </View>
            )}
            <View style={[styles.selected, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Text style={[styles.selectedLabel, { color: c.textMuted }]}>SELECTED PERIOD</Text>
              <Text style={[styles.selectedValue, { color: c.text }]}>{range.label}</Text>
            </View>
            <Text style={[styles.label, { color: c.textMuted }]}>2. EXECUTIVE EXPORTS</Text>
            <View style={styles.grid}>
              {(
                [
                  ['excel', 'Excel Dashboard', 'PowerBI-style workbook'],
                  ['pdf', 'Executive PDF', 'Insights + KPI report'],
                  ['html', 'HTML Statement', 'Obsidian & Gold web report'],
                  ['csv', 'CSV Ledger', 'Fresh filtered transactions'],
                  ['json', 'JSON Ledger', 'Fresh raw transaction data'],
                  ['summary', 'Summary', 'Compact management brief'],
                ] as const
              ).map(([key, title, sub]) => (
                <TouchableOpacity
                  key={key}
                  disabled={busy !== null}
                  onPress={() => {
                    if (key === 'excel' || key === 'pdf') {
                      void downloadReport(key);
                    } else if (key === 'html') {
                      void downloadHtmlReport();
                    } else {
                      void exportDataFile(key);
                    }
                  }}
                  style={[styles.action, { backgroundColor: c.inputBg, borderColor: c.border }]}
                >
                  <View style={[styles.icon, { backgroundColor: c.primary + '20' }]}>
                    {busy === key ? (
                      <SignaturePulseMark color={c.primary} accentColor={c.accent} size="sm" />
                    ) : (
                      <Ionicons
                        name={
                          key === 'excel'
                            ? 'grid-outline'
                            : key === 'pdf'
                            ? 'document-text-outline'
                            : key === 'html'
                            ? 'globe-outline'
                            : key === 'csv'
                            ? 'receipt-outline'
                            : key === 'json'
                            ? 'code-slash-outline'
                            : 'analytics-outline'
                        }
                        size={20}
                        color={c.primary}
                      />
                    )}
                  </View>
                  <Text style={[styles.actionTitle, { color: c.text }]}>{title}</Text>
                  <Text style={[styles.actionSub, { color: c.textMuted }]}>{sub}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[styles.label, { color: c.textMuted, marginTop: 22 }]}>3. IMPORT</Text>
            <View style={styles.grid}>
              {(
                [
                  ['excel', 'Import Excel'],
                  ['csv', 'Import CSV'],
                  ['json', 'Import JSON'],
                ] as const
              ).map(([key, title]) => (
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
                  style={[
                    styles.jsonInput,
                    { color: c.text, borderColor: c.border, backgroundColor: c.surface },
                  ]}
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
