/**
 * @file SampleReceiptsPicker.tsx
 * @description Memoized quick selector for testing receipt OCR with pre-configured sample receipts.
 */

import React from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { SAMPLE_RECEIPTS } from '../../services/receipts/receiptOcr';

interface SampleReceiptsPickerProps {
  visible: boolean;
  onSelect: (index: number) => void;
  colors: {
    border: string;
    textMuted: string;
    inputBg: string;
    primary: string;
    text: string;
  };
}

export const SampleReceiptsPicker: React.FC<SampleReceiptsPickerProps> = React.memo(
  ({ visible, onSelect, colors }) => {
    if (!visible) return null;

    return (
      <View style={[styles.container, { borderTopColor: colors.border }]}>
        <Text style={[styles.heading, { color: colors.textMuted }]}>
          Try a sample receipt
        </Text>
        <View style={styles.listRow}>
          {SAMPLE_RECEIPTS.map((s, idx) => (
            <TouchableOpacity
              key={s.name}
              activeOpacity={0.75}
              onPress={() => onSelect(idx)}
              style={[
                styles.chip,
                {
                  backgroundColor: colors.inputBg,
                },
              ]}
            >
              <Ionicons name={s.icon} size={13} color={colors.primary} />
              <Text style={[styles.chipText, { color: colors.text }]}>{s.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }
);

SampleReceiptsPicker.displayName = 'SampleReceiptsPicker';

const styles = StyleSheet.create({
  container: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  heading: {
    fontSize: 12,
    fontWeight: '600',
  },
  listRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
});
