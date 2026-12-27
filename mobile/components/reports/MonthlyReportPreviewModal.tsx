/**
 * @file MonthlyReportPreviewModal.tsx
 * @description Visual monthly financial statement preview sheet displaying summary KPIs,
 * executive insights, category breakdown, peak outflow transactions, and HTML share action.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemedScrollView } from '../primitives/ThemedScrollbar';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import { Colors } from '../../constants/theme';
import {
  CategoryBreakdownItem,
  MonthlyReportData,
  TopExpenseItem,
} from '../../hooks/exportImport/useMonthlyReportController';
import { styles } from './monthlyReportStyles';

type ThemeColors = typeof Colors.dark;

interface MonthlyReportPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  colors: ThemeColors;
  isLargeScreen: boolean;
  title: string;
  currSym: string;
  reportData: MonthlyReportData | null;
  onShareHtml: () => void;
}

export const MonthlyReportPreviewModal: React.FC<MonthlyReportPreviewModalProps> = ({
  visible,
  onClose,
  colors: c,
  isLargeScreen,
  title,
  currSym,
  reportData,
  onShareHtml,
}) => (
  <AnimatedSheetModal
    visible={visible}
    onClose={onClose}
    handleColor={c.textMuted + '40'}
    sheetStyle={[
      styles.previewCard,
      {
        backgroundColor: c.surface,
        borderBottomLeftRadius: isLargeScreen ? 28 : 0,
        borderBottomRightRadius: isLargeScreen ? 28 : 0,
        maxWidth: 620,
        width: '100%',
        alignSelf: 'center',
        borderWidth: 0,
      },
    ]}
  >
    <View style={{ paddingHorizontal: 20, paddingTop: 6 }}>
      <ModalHeader
        colors={c}
        title={title}
        subtitle="Consolidated monthly ledger & analysis"
        icon="reader-outline"
        onClose={onClose}
        closeLabel="Close statement preview"
      />
    </View>

    <ThemedScrollView
      style={styles.previewScroll}
      contentContainerStyle={styles.previewScrollContent}
      showsVerticalScrollIndicator={true}
    >
      {reportData && (
        <>
          <View style={styles.reportHighlightGrid}>
            <View style={[styles.reportHighlightCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Text style={[styles.rhLabel, { color: c.textMuted }]}>TOTAL OUTFLOW</Text>
              <Text style={[styles.rhVal, { color: c.text }]}>
                {currSym}{Number(reportData.totalOutflow || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={[styles.reportHighlightCard, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <Text style={[styles.rhLabel, { color: c.textMuted }]}>DAILY AVERAGE</Text>
              <Text style={[styles.rhVal, { color: c.teal }]}>
                {currSym}{Number(reportData.dailyAverage || 0).toLocaleString('en-IN')}/d
              </Text>
            </View>
          </View>

          {Array.isArray(reportData.insights) && reportData.insights.length > 0 && (
            <View style={[styles.reportSectionBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Ionicons name="bulb-outline" size={15} color={c.primary} />
                <Text style={[styles.reportSectionTitle, { color: c.primary, marginBottom: 0 }]}>
                  Executive Insights
                </Text>
              </View>
              {reportData.insights.map((ins: string, idx: number) => {
                const cleanIns = ins.replace(/<[^>]*>?/gm, '');
                return (
                  <Text key={idx} style={[styles.insightItemText, { color: c.text }]}>
                    • {cleanIns}
                  </Text>
                );
              })}
            </View>
          )}

          {Array.isArray(reportData.categoryBreakdown) && reportData.categoryBreakdown.length > 0 && (
            <View style={[styles.reportSectionBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Ionicons name="pie-chart-outline" size={15} color={c.text} />
                <Text style={[styles.reportSectionTitle, { color: c.text, marginBottom: 0 }]}>
                  Category Breakdown
                </Text>
              </View>
              {reportData.categoryBreakdown.map((cat: CategoryBreakdownItem, idx: number) => (
                <View key={idx} style={[styles.catRow, { borderBottomColor: c.border }]}>
                  <Text style={[styles.catRowName, { color: c.text }]}>{cat.categoryName}</Text>
                  <View style={styles.catRowRight}>
                    <Text style={[styles.catRowAmt, { color: c.text }]}>
                      {currSym}{Number(cat.totalAmount || 0).toLocaleString('en-IN')}
                    </Text>
                    <Text style={[styles.catRowPct, { color: c.textMuted }]}>
                      ({cat.percentage}%)
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {Array.isArray(reportData.topExpenses) && reportData.topExpenses.length > 0 && (
            <View style={[styles.reportSectionBox, { backgroundColor: c.inputBg, borderColor: c.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                <Ionicons name="trending-down-outline" size={15} color={c.text} />
                <Text style={[styles.reportSectionTitle, { color: c.text, marginBottom: 0 }]}>
                  Peak Outflow Transactions
                </Text>
              </View>
              {reportData.topExpenses.map((exp: TopExpenseItem, idx: number) => (
                <View key={idx} style={[styles.topExpRow, { borderBottomColor: c.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.topExpDesc, { color: c.text }]} numberOfLines={1}>
                      {exp.description}
                    </Text>
                    <Text style={[styles.topExpDate, { color: c.textMuted }]}>
                      {exp.expenseDate} · {exp.categoryName || 'General'}
                    </Text>
                  </View>
                  <Text style={[styles.topExpAmt, { color: c.text }]}>
                    -{currSym}{Number(exp.amount || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </ThemedScrollView>

    <View style={styles.previewActions}>
      <AppButton
        colors={c}
        label="Share / export HTML statement"
        icon="share-social-outline"
        variant="primary"
        size="lg"
        onPress={onShareHtml}
      />
    </View>
  </AnimatedSheetModal>
);
