/**
 * @file HelpGuideModal.tsx
 * @description In-app interactive user guide and feature walkthrough bottom sheet.
 */

import React, { useState } from 'react';
import { StyleSheet, View, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { AnimatedSheetModal, AppButton, ModalHeader } from '../ui';
import { HELP_GUIDE_SECTIONS } from './helpGuideSections';

interface HelpGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onStartTour?: () => void;
}

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({ visible, onClose, onStartTour }) => {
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
        {HELP_GUIDE_SECTIONS.map((sec) => {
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
        {onStartTour && (
          <AppButton
            colors={c}
            label="Replay app tour"
            icon="compass-outline"
            variant="tonal"
            size="lg"
            onPress={onStartTour}
            style={styles.footerBtn}
          />
        )}
        <AppButton
          colors={c}
          label="Got it"
          variant="primary"
          size="lg"
          onPress={onClose}
          style={onStartTour ? styles.footerBtn : undefined}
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
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtn: {
    flex: 1,
  },
});
