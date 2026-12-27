/**
 * @file CalendarMonthYearPickers.tsx
 * @description Month/year navigation pills and selectable 12-month / 12-year grids
 * for CalendarPickerModal.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AppButton, PressScale } from '../ui';
import { ThemeColors, radius } from '../../constants/theme';

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface CalendarNavigatorProps {
  colors: ThemeColors;
  primaryInk: string;
  viewMonth: number;
  viewYear: number;
  pickerMode: 'none' | 'month' | 'year';
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToggleMonthPicker: () => void;
  onPrevYear: () => void;
  onNextYear: () => void;
  onToggleYearPicker: () => void;
}

export const CalendarNavigator: React.FC<CalendarNavigatorProps> = ({
  colors: c,
  primaryInk,
  viewMonth,
  viewYear,
  pickerMode,
  onPrevMonth,
  onNextMonth,
  onToggleMonthPicker,
  onPrevYear,
  onNextYear,
  onToggleYearPicker,
}) => (
  <View style={styles.navControlsRow}>
    <View style={[styles.controlPill, { backgroundColor: c.inputBg }]}>
      <PressScale onPress={onPrevMonth} style={styles.navArrowBtn} accessibilityLabel="Previous month">
        <Ionicons name="chevron-back" size={16} color={c.text} />
      </PressScale>
      <PressScale
        haptic="selection"
        onPress={onToggleMonthPicker}
        style={styles.pillCenter}
        accessibilityLabel="Choose month"
      >
        <Text style={[styles.pillText, { color: c.text }]}>
          {MONTH_NAMES[viewMonth].slice(0, 3)}
        </Text>
        <Ionicons
          name={pickerMode === 'month' ? 'caret-up' : 'caret-down'}
          size={11}
          color={primaryInk}
        />
      </PressScale>
      <PressScale onPress={onNextMonth} style={styles.navArrowBtn} accessibilityLabel="Next month">
        <Ionicons name="chevron-forward" size={16} color={c.text} />
      </PressScale>
    </View>

    <View style={[styles.controlPill, { backgroundColor: c.inputBg }]}>
      <PressScale onPress={onPrevYear} style={styles.navArrowBtn} accessibilityLabel="Previous year">
        <Ionicons name="chevron-back" size={16} color={c.text} />
      </PressScale>
      <PressScale
        haptic="selection"
        onPress={onToggleYearPicker}
        style={styles.pillCenter}
        accessibilityLabel="Choose year"
      >
        <Text style={[styles.pillText, { color: c.text }]} numeric>{viewYear}</Text>
        <Ionicons
          name={pickerMode === 'year' ? 'caret-up' : 'caret-down'}
          size={11}
          color={primaryInk}
        />
      </PressScale>
      <PressScale onPress={onNextYear} style={styles.navArrowBtn} accessibilityLabel="Next year">
        <Ionicons name="chevron-forward" size={16} color={c.text} />
      </PressScale>
    </View>
  </View>
);

export interface CalendarYearPickerProps {
  colors: ThemeColors;
  decadeBase: number;
  viewYear: number;
  onPrevDecade: () => void;
  onNextDecade: () => void;
  onSelectYear: (yr: number) => void;
  onBack: () => void;
}

export const CalendarYearPicker: React.FC<CalendarYearPickerProps> = ({
  colors: c,
  decadeBase,
  viewYear,
  onPrevDecade,
  onNextDecade,
  onSelectYear,
  onBack,
}) => (
  <View style={styles.pickerContainer}>
    <View style={styles.pickerHeaderRow}>
      <PressScale onPress={onPrevDecade} style={styles.navArrowBtn} accessibilityLabel="Previous decade">
        <Ionicons name="chevron-back" size={18} color={c.text} />
      </PressScale>
      <Text style={[styles.pickerHeaderTitle, { color: c.text }]} numeric>
        {decadeBase} – {decadeBase + 11}
      </Text>
      <PressScale onPress={onNextDecade} style={styles.navArrowBtn} accessibilityLabel="Next decade">
        <Ionicons name="chevron-forward" size={18} color={c.text} />
      </PressScale>
    </View>
    <View style={styles.gridSelectorWrap}>
      {Array.from({ length: 12 }, (_, i) => decadeBase + i).map((yr) => {
        const isCurrent = yr === viewYear;
        return (
          <PressScale
            key={yr}
            haptic="selection"
            onPress={() => onSelectYear(yr)}
            style={[styles.selectorChip, { backgroundColor: isCurrent ? c.primary : c.inputBg }]}
            accessibilityState={{ selected: isCurrent }}
          >
            <Text
              numeric
              style={[
                styles.selectorChipText,
                { color: isCurrent ? c.onPrimary : c.text, fontWeight: isCurrent ? '700' : '600' },
              ]}
            >
              {yr}
            </Text>
          </PressScale>
        );
      })}
    </View>
    <AppButton colors={c} label="Back to calendar" icon="arrow-back" variant="tonal" size="sm" onPress={onBack} />
  </View>
);

export interface CalendarMonthPickerProps {
  colors: ThemeColors;
  viewMonth: number;
  onSelectMonth: (m: number) => void;
  onBack: () => void;
}

export const CalendarMonthPicker: React.FC<CalendarMonthPickerProps> = ({
  colors: c,
  viewMonth,
  onSelectMonth,
  onBack,
}) => (
  <View style={styles.pickerContainer}>
    <View style={styles.gridSelectorWrap}>
      {MONTH_NAMES.map((name, idx) => {
        const isCurrent = idx === viewMonth;
        return (
          <PressScale
            key={idx}
            haptic="selection"
            onPress={() => onSelectMonth(idx)}
            style={[styles.selectorChip, { backgroundColor: isCurrent ? c.primary : c.inputBg }]}
            accessibilityState={{ selected: isCurrent }}
          >
            <Text
              style={[
                styles.selectorChipText,
                { color: isCurrent ? c.onPrimary : c.text, fontWeight: isCurrent ? '700' : '600' },
              ]}
            >
              {name.slice(0, 3)}
            </Text>
          </PressScale>
        );
      })}
    </View>
    <AppButton colors={c} label="Back to calendar" icon="arrow-back" variant="tonal" size="sm" onPress={onBack} />
  </View>
);

const styles = StyleSheet.create({
  navControlsRow: { flexDirection: 'row', gap: 10 },
  controlPill: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 6,
    minWidth: 0,
  },
  navArrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillCenter: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  pillText: { fontSize: 13.5, fontWeight: '700' },
  pickerContainer: { gap: 12, paddingVertical: 4 },
  pickerHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pickerHeaderTitle: { fontSize: 14, fontWeight: '700' },
  gridSelectorWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' },
  selectorChip: {
    width: '31%',
    height: 44,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectorChipText: { fontSize: 13.5 },
});
