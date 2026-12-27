/**
 * @file ExportPeriodSelector.tsx
 * @description Report period tabs (Month & Year, Custom Range, All Time) and date inputs
 * extracted from {@link ../ExportImportModal} for SRP.
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AppInput } from '../ui';
import { styles } from './exportImportStyles';
import type { ThemeColors } from '../../constants/theme';
import { MONTHS, RangeMode } from '../../hooks/exportImport/useExportImportController';

export interface ExportPeriodSelectorProps {
  colors: ThemeColors;
  mode: RangeMode;
  setMode: (mode: RangeMode) => void;
  month: number;
  setMonth: (month: number) => void;
  year: number;
  setYear: React.Dispatch<React.SetStateAction<number>>;
  from: string;
  setFrom: (val: string) => void;
  to: string;
  setTo: (val: string) => void;
  rangeLabel: string;
}

export const ExportPeriodSelector: React.FC<ExportPeriodSelectorProps> = ({
  colors: c,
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
  rangeLabel,
}) => (
  <>
    <Text style={[styles.label, { color: c.textMuted, marginTop: 22 }]}>1. SELECT REPORT PERIOD</Text>
    <View style={styles.tabs}>
      {(['month', 'custom', 'all'] as RangeMode[]).map((x) => (
        <TouchableOpacity
          key={x}
          onPress={() => setMode(x)}
          style={[
            styles.tab,
            { backgroundColor: mode === x ? c.primary : c.inputBg, borderColor: c.border },
          ]}
        >
          <Text style={{ color: mode === x ? c.onPrimary : c.text, fontWeight: '800', fontSize: 12 }}>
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
                { backgroundColor: month === i ? c.primary : c.surface, borderColor: c.border },
              ]}
            >
              <Text style={{ color: month === i ? c.onPrimary : c.text, fontSize: 12, fontWeight: '700' }}>
                {m.slice(0, 3)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    )}
    {mode === 'custom' && (
      <View style={[styles.periodCard, { backgroundColor: c.cardTotalBg, borderColor: 'transparent' }]}>
        <Text style={[styles.helper, { color: c.textMuted }]}>Enter dates in YYYY-MM-DD format</Text>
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
      <Text style={[styles.selectedValue, { color: c.text }]}>{rangeLabel}</Text>
    </View>
  </>
);
