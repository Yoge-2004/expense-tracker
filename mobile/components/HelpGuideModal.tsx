/**
 * @file HelpGuideModal.tsx
 * @description In-app interactive user guide and feature walkthrough bottom sheet.
 */

import React, { useState } from 'react';
import { StyleSheet, View, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from './ThemedText';
import { useAuth } from '../context/AuthContext';
import { Colors, ensureColorContrast } from '../constants/theme';
import { AnimatedSheetModal, AppButton, ModalHeader } from './ui';

interface HelpGuideModalProps {
  visible: boolean;
  onClose: () => void;
}

interface GuideSection {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  badge: string;
  summary: string;
  bullets: string[];
}

const SECTIONS: GuideSection[] = [
  {
    id: 'dashboard',
    icon: 'speedometer-outline',
    title: '1. Dashboard & cash flow hero',
    badge: 'Basics',
    summary: 'An instant pulse of your monthly and all-time financial position.',
    bullets: [
      'Total inflow: sum of salaries, freelance payouts, and earned income.',
      'Total outflow: sum of expenses, bills, and recurring subscriptions.',
      'Net cash flow: surplus or deficit with live sparkline trajectory and split bar.',
      'Interactive tiles: tap Safe / day or Daily burn for Analytics, or Top spend to filter Activity.'
    ]
  },
  {
    id: 'transactions',
    icon: 'swap-horizontal-outline',
    title: '2. Logging inflows & expenses',
    badge: 'Transactions',
    summary: 'Track every entry with multi-color categories and instant actions.',
    bullets: [
      'Add tab: record expenses, incomes, savings goals, or budgets cleanly.',
      'Swipe actions: swipe rows right to edit or left to delete with haptic feedback.',
      'Stream tabs: switch between All, Outflows, and Inflows right above Activity.',
      'Recurring bills: flag repeating expenses to track upcoming renewals.'
    ]
  },
  {
    id: 'gestures',
    icon: 'hand-left-outline',
    title: '3. Touch gestures & shortcuts',
    badge: 'Gestures',
    summary: 'Move through your ledger quickly with tactile gestures.',
    bullets: [
      'Swipe row right: quick edit any transaction.',
      'Swipe row left: delete confirmation with warning haptic.',
      'Tap a row: convert/link to loan, edit, or delete.',
      'Swipe Activity tabs: slide horizontally across All / Outflows / Inflows.',
      'Stealth privacy mode: tap the eye icon in the header to mask balances.',
      'Pull to refresh: pull down on Home or Subscriptions to trigger the live sync ribbon.'
    ]
  },
  {
    id: 'notifications',
    icon: 'notifications-outline',
    title: '4. Alerts & auto-capture',
    badge: 'Automation',
    summary: 'Record bank SMS and UPI payments automatically on Android APK builds.',
    bullets: [
      'Guided setup: Profile -> Alerts walks through Restricted Settings, SMS, Notification Access, and Battery.',
      'Background sync: Android JobScheduler retries queued alerts automatically once online.',
      'Privacy first: OTPs and personal chats are ignored on device.'
    ]
  },
  {
    id: 'envelopes',
    icon: 'wallet-outline',
    title: '5. Budgets & savings goals',
    badge: 'Planning',
    summary: 'Set spending guardrails and track savings milestones.',
    bullets: [
      'Category budgets: assign monthly or custom interval limits.',
      'Visual warnings: bars shift smoothly toward amber and rose as limits approach.',
      'Savings goals: record quick deposits directly from Subscriptions or Goals.'
    ]
  },
  {
    id: 'exports',
    icon: 'document-text-outline',
    title: '6. Spreadsheets & backups',
    badge: 'Reporting',
    summary: 'Export audit-ready financial reports and restore safely anytime.',
    bullets: [
      'Excel workbook: multi-sheet export with native formulas and AutoFilters.',
      'PDF statement: clean printable monthly performance report.',
      'Two-way CSV/Excel backup: export and re-import with fuzzy header matching.'
    ]
  },
  {
    id: 'security',
    icon: 'shield-checkmark-outline',
    title: '7. Biometrics & recovery PIN',
    badge: 'Security',
    summary: 'Keep your financial ledger protected with hardware-backed controls.',
    bullets: [
      'Biometric unlock: protect access with Face ID or Fingerprint.',
      '6-digit recovery PIN: zero-email password reset when email OTP is unavailable.'
    ]
  },
  {
    id: 'calculator',
    icon: 'calculator-outline',
    title: '8. Calculator & bill splitter',
    badge: 'Tools',
    summary: 'Split group expenses and convert currencies without leaving the app.',
    bullets: [
      'Quick launch: tap the calculator icon in the Home header anytime.',
      'Bill splitter: tap 1x through ÷5 to divide shared bills cleanly.',
      'Live FX converter: expand FX to convert currencies using cached daily rates.',
      'One-tap insert: send the calculated amount straight into Add expense.'
    ]
  }
];

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({ visible, onClose }) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [expandedId, setExpandedId] = useState<string>('gestures');
  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);

  const toggleSection = (id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setExpandedId((prev) => (prev === id ? '' : id));
  };

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.surface,
          maxHeight: height * 0.9,
          paddingBottom: Math.max(16, insets.bottom),
        },
      ]}
    >
      <View style={styles.headerWrap}>
        <ModalHeader
          colors={c}
          title="Help guide"
          subtitle="Shortcuts, gestures, and core workflows"
          icon="book-outline"
          onClose={onClose}
          closeLabel="Close help guide"
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {SECTIONS.map((sec) => {
          const isExpanded = expandedId === sec.id;
          return (
            <View
              key={sec.id}
              style={[
                styles.card,
                { backgroundColor: isExpanded ? c.cardTotalBg : c.inputBg },
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => toggleSection(sec.id)}
                style={styles.cardHeader}
              >
                <View style={styles.cardHeaderLeft}>
                  <View
                    style={[
                      styles.secIconBox,
                      { backgroundColor: isExpanded ? c.primary + '22' : c.surface },
                    ]}
                  >
                    <Ionicons
                      name={sec.icon}
                      size={18}
                      color={isExpanded ? primaryInk : c.textMuted}
                    />
                  </View>
                  <View style={styles.titleCol}>
                    <Text style={[styles.cardTitle, { color: c.text }]}>{sec.title}</Text>
                    <Text style={[styles.cardBadge, { color: primaryInk }]}>{sec.badge}</Text>
                  </View>
                </View>
                <Ionicons
                  name={isExpanded ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={c.textMuted}
                />
              </TouchableOpacity>

              {isExpanded && (
                <View style={[styles.cardBody, { borderTopColor: c.border }]}>
                  <Text style={[styles.summaryText, { color: c.text }]}>{sec.summary}</Text>
                  <View style={styles.bulletsList}>
                    {sec.bullets.map((b, idx) => (
                      <View key={idx} style={styles.bulletRow}>
                        <Text style={[styles.bulletDot, { color: primaryInk }]}>•</Text>
                        <Text style={[styles.bulletText, { color: c.textMuted }]}>{b}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: c.border }]}>
        <AppButton
          colors={c}
          label="Got it"
          variant="primary"
          size="lg"
          onPress={onClose}
        />
      </View>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxWidth: 560,
    overflow: 'hidden',
  },
  headerWrap: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 18,
    gap: 10,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  secIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  cardBadge: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  cardBody: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  bulletsList: {
    gap: 6,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '700',
  },
  bulletText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
