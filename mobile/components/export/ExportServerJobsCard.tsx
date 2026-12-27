/**
 * @file ExportServerJobsCard.tsx
 * @description Displays background server transfer jobs and active client transfer progress
 * extracted from {@link ../ExportImportModal} for SRP.
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { styles } from './exportImportStyles';
import type { ThemeColors } from '../../constants/theme';
import type { TransferJob } from '../../services/transferJobs';
import type { TransferProgressInfo } from '../../hooks/exportImport/useExportImportController';

export interface ExportServerJobsCardProps {
  colors: ThemeColors;
  userId: string | null;
  token: string | null;
  serverJobs: TransferJob[];
  transferProgress: TransferProgressInfo | null;
  refreshServerJobs: () => Promise<void>;
  cancelTransferJob: (userId: string, jobId: string) => Promise<unknown>;
  downloadTransferJobToDevice: (userId: string, token: string, job: TransferJob) => Promise<unknown>;
  updateProgress: (info: TransferProgressInfo | null) => void;
  showAlert: (title: string, message: string) => void;
}

export const ExportServerJobsCard: React.FC<ExportServerJobsCardProps> = ({
  colors: c,
  userId,
  token,
  serverJobs,
  transferProgress,
  refreshServerJobs,
  cancelTransferJob,
  downloadTransferJobToDevice,
  updateProgress,
  showAlert,
}) => (
  <>
    {serverJobs.length > 0 && (
      <View
        style={[
          styles.transferCard,
          { backgroundColor: c.inputBg, borderColor: c.borderAccent, marginBottom: 12 },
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
          { backgroundColor: c.inputBg, borderColor: transferProgress.done ? c.success : c.primary },
        ]}
      >
        <View style={styles.transferHeader}>
          <View style={styles.transferIconCol}>
            <View
              style={[
                styles.transferIconBox,
                { backgroundColor: (transferProgress.done ? c.success : c.primary) + '25' },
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
                style={[styles.transferStage, { color: transferProgress.done ? c.success : c.textMuted }]}
                numberOfLines={1}
              >
                {transferProgress.stage}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.transferPct, { color: transferProgress.done ? c.success : c.primary }]}>
              {Math.round(transferProgress.percent)}%
            </Text>
            {transferProgress.done && (
              <TouchableOpacity onPress={() => updateProgress(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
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
  </>
);
