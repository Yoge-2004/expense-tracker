/**
 * @file MonthlyReportTransferCard.tsx
 * @description Active PDF/Excel export progress banner extracted from MonthlyReportModal (SRP).
 */
import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors } from '../../constants/theme';
import { styles } from './monthlyReportStyles';

export interface TransferProgressState {
  active: boolean;
  done?: boolean;
  filename: string;
  stage: string;
  percent: number;
  detail?: string;
}

interface MonthlyReportTransferCardProps {
  colors: ThemeColors;
  progress: TransferProgressState;
}

/** Displays live file-generation and download progress for MonthlyReportModal exports. */
export const MonthlyReportTransferCard: React.FC<MonthlyReportTransferCardProps> = ({
  colors: c,
  progress,
}) => {
  const accent = progress.done ? c.success : c.primary;
  return (
    <View style={[styles.transferCard, { backgroundColor: c.inputBg, borderColor: accent }]}>
      <View style={styles.transferHeader}>
        <View style={styles.transferIconCol}>
          <View style={[styles.transferIconBox, { backgroundColor: accent + '25' }]}>
            <Ionicons
              name={progress.done ? 'checkmark-circle' : 'cloud-download-outline'}
              size={22}
              color={accent}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.transferFilename, { color: c.text }]} numberOfLines={1}>
              {progress.filename}
            </Text>
            <Text
              style={[styles.transferStage, { color: progress.done ? c.success : c.textMuted }]}
              numberOfLines={1}
            >
              {progress.stage}
            </Text>
          </View>
        </View>
        <Text style={[styles.transferPct, { color: accent }]}>
          {Math.round(progress.percent)}%
        </Text>
      </View>
      <View style={[styles.transferTrack, { backgroundColor: c.card }]}>
        <View
          style={[
            styles.transferFill,
            {
              width: `${Math.min(100, Math.max(5, progress.percent))}%`,
              backgroundColor: accent,
            },
          ]}
        />
      </View>
      {progress.detail && (
        <Text style={[styles.transferDetail, { color: c.textMuted }]}>
          {progress.detail}
        </Text>
      )}
    </View>
  );
};
