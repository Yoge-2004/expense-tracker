/**
 * @file CalendarPickerModal.tsx
 * @description Standardized in-app interactive monthly calendar sheet using
 * AnimatedSheetModal, ModalHeader, AppButton, and PressScale controls.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from './ThemedText';
import { AnimatedSheetModal, AppButton, ModalHeader, PressScale } from './ui';
import { Colors, ensureColorContrast, radius } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { parseLocalDate, toLocalDateString } from '../utils/date';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

interface CalendarPickerModalProps {
  visible: boolean;
  title?: string;
  initialDate?: string;
  allowClear?: boolean;
  onClose: () => void;
  onSelectDate: (date: string) => void;
}

export const CalendarPickerModal: React.FC<CalendarPickerModalProps> = ({
  visible,
  title = 'Select date',
  initialDate,
  allowClear = true,
  onClose,
  onSelectDate,
}) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme || 'dark'];
  const insets = useSafeAreaInsets();
  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);

  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDateStr, setSelectedDateStr] = useState(initialDate || '');
  const [pickerMode, setPickerMode] = useState<'none' | 'month' | 'year'>('none');
  const [decadeBase, setDecadeBase] = useState(Math.floor(today.getFullYear() / 12) * 12);

  const [prevTrigger, setPrevTrigger] = useState({ initialDate, visible });
  if (prevTrigger.initialDate !== initialDate || prevTrigger.visible !== visible) {
    setPrevTrigger({ initialDate, visible });
    const parsedInitial = initialDate ? parseLocalDate(initialDate) : null;
    if (parsedInitial) {
      const y = parsedInitial.getFullYear();
      const m = parsedInitial.getMonth();
      setViewYear(y);
      setViewMonth(m);
      setDecadeBase(Math.floor(y / 12) * 12);
      setSelectedDateStr(toLocalDateString(parsedInitial));
    } else {
      const now = new Date();
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
      setDecadeBase(Math.floor(now.getFullYear() / 12) * 12);
      setSelectedDateStr('');
    }
    setPickerMode('none');
  }

  const handlePrevMonth = () => {
    Haptics.selectionAsync().catch(() => {});
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    Haptics.selectionAsync().catch(() => {});
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectYear = (yr: number) => {
    Haptics.selectionAsync().catch(() => {});
    setViewYear(yr);
    setPickerMode('none');
  };

  const handleSelectMonth = (m: number) => {
    Haptics.selectionAsync().catch(() => {});
    setViewMonth(m);
    setPickerMode('none');
  };

  const handleSelectDay = (day: number) => {
    Haptics.selectionAsync().catch(() => {});
    const dateStr = toLocalDateString(new Date(viewYear, viewMonth, day));
    setSelectedDateStr(dateStr);
    onSelectDate(dateStr);
    onClose();
  };

  const handleQuickSelectToday = () => {
    Haptics.selectionAsync().catch(() => {});
    const dateStr = toLocalDateString(new Date());
    setSelectedDateStr(dateStr);
    onSelectDate(dateStr);
    onClose();
  };

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);
  const remainder = calendarCells.length % 7;
  if (remainder > 0) {
    for (let p = 0; p < 7 - remainder; p++) calendarCells.push(null);
  }

  const todayStr = toLocalDateString(today);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          paddingBottom: Math.max(20, insets.bottom + 14),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title={title}
        subtitle={`${MONTH_NAMES[viewMonth]} ${viewYear}`}
        icon="calendar-outline"
        onClose={onClose}
      />

      {/* Month & Year Navigator */}
      <View style={styles.navControlsRow}>
        <View style={[styles.controlPill, { backgroundColor: c.inputBg }]}>
          <PressScale onPress={handlePrevMonth} style={styles.navArrowBtn} accessibilityLabel="Previous month">
            <Ionicons name="chevron-back" size={16} color={c.text} />
          </PressScale>
          <PressScale
            haptic="selection"
            onPress={() => setPickerMode(pickerMode === 'month' ? 'none' : 'month')}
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
          <PressScale onPress={handleNextMonth} style={styles.navArrowBtn} accessibilityLabel="Next month">
            <Ionicons name="chevron-forward" size={16} color={c.text} />
          </PressScale>
        </View>

        <View style={[styles.controlPill, { backgroundColor: c.inputBg }]}>
          <PressScale onPress={() => setViewYear((y) => y - 1)} style={styles.navArrowBtn} accessibilityLabel="Previous year">
            <Ionicons name="chevron-back" size={16} color={c.text} />
          </PressScale>
          <PressScale
            haptic="selection"
            onPress={() => {
              setDecadeBase(Math.floor(viewYear / 12) * 12);
              setPickerMode(pickerMode === 'year' ? 'none' : 'year');
            }}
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
          <PressScale onPress={() => setViewYear((y) => y + 1)} style={styles.navArrowBtn} accessibilityLabel="Next year">
            <Ionicons name="chevron-forward" size={16} color={c.text} />
          </PressScale>
        </View>
      </View>

      {pickerMode === 'year' && (
        <View style={styles.pickerContainer}>
          <View style={styles.pickerHeaderRow}>
            <PressScale onPress={() => setDecadeBase((d) => d - 12)} style={styles.navArrowBtn} accessibilityLabel="Previous decade">
              <Ionicons name="chevron-back" size={18} color={c.text} />
            </PressScale>
            <Text style={[styles.pickerHeaderTitle, { color: c.text }]} numeric>
              {decadeBase} – {decadeBase + 11}
            </Text>
            <PressScale onPress={() => setDecadeBase((d) => d + 12)} style={styles.navArrowBtn} accessibilityLabel="Next decade">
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
                  onPress={() => handleSelectYear(yr)}
                  style={[
                    styles.selectorChip,
                    { backgroundColor: isCurrent ? c.primary : c.inputBg },
                  ]}
                  accessibilityState={{ selected: isCurrent }}
                >
                  <Text
                    numeric
                    style={[
                      styles.selectorChipText,
                      {
                        color: isCurrent ? c.onPrimary : c.text,
                        fontWeight: isCurrent ? '700' : '600',
                      },
                    ]}
                  >
                    {yr}
                  </Text>
                </PressScale>
              );
            })}
          </View>
          <AppButton
            colors={c}
            label="Back to calendar"
            icon="arrow-back"
            variant="tonal"
            size="sm"
            onPress={() => setPickerMode('none')}
          />
        </View>
      )}

      {pickerMode === 'month' && (
        <View style={styles.pickerContainer}>
          <View style={styles.gridSelectorWrap}>
            {MONTH_NAMES.map((name, idx) => {
              const isCurrent = idx === viewMonth;
              return (
                <PressScale
                  key={idx}
                  haptic="selection"
                  onPress={() => handleSelectMonth(idx)}
                  style={[
                    styles.selectorChip,
                    { backgroundColor: isCurrent ? c.primary : c.inputBg },
                  ]}
                  accessibilityState={{ selected: isCurrent }}
                >
                  <Text
                    style={[
                      styles.selectorChipText,
                      {
                        color: isCurrent ? c.onPrimary : c.text,
                        fontWeight: isCurrent ? '700' : '600',
                      },
                    ]}
                  >
                    {name.slice(0, 3)}
                  </Text>
                </PressScale>
              );
            })}
          </View>
          <AppButton
            colors={c}
            label="Back to calendar"
            icon="arrow-back"
            variant="tonal"
            size="sm"
            onPress={() => setPickerMode('none')}
          />
        </View>
      )}

      {pickerMode === 'none' && (
        <View style={[styles.calendarWell, { backgroundColor: c.inputBg }]}>
          <View style={styles.dayLabelsRow}>
            {DAY_LABELS.map((d, idx) => (
              <View key={idx} style={styles.colContainer}>
                <Text style={[styles.dayLabel, { color: c.textMuted }]}>{d}</Text>
              </View>
            ))}
          </View>

          <View style={styles.grid}>
            {calendarCells.map((day, idx) => {
              if (day === null) return <View key={idx} style={styles.colContainer} />;
              const cellDateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isSelected = selectedDateStr === cellDateStr;
              const isToday = todayStr === cellDateStr;

              return (
                <View key={idx} style={styles.colContainer}>
                  <PressScale
                    haptic="selection"
                    scaleTo={0.88}
                    onPress={() => handleSelectDay(day)}
                    style={[
                      styles.dayCell,
                      isSelected && { backgroundColor: c.primary },
                      !isSelected && isToday && { backgroundColor: c.cardTotalBg },
                    ]}
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${day} ${MONTH_NAMES[viewMonth]} ${viewYear}`}
                  >
                    <Text
                      numeric
                      style={[
                        styles.dayText,
                        {
                          color: isSelected
                            ? c.onPrimary
                            : isToday
                              ? primaryInk
                              : c.text,
                          fontWeight: isSelected || isToday ? '700' : '500',
                        },
                      ]}
                    >
                      {day}
                    </Text>
                  </PressScale>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.footerRow}>
        <AppButton
          colors={c}
          label="Today"
          icon="today-outline"
          variant="tonal"
          size="md"
          onPress={handleQuickSelectToday}
          style={styles.flexOne}
        />
        {allowClear && (
          <AppButton
            colors={c}
            label="Clear filter"
            variant="ghost"
            size="md"
            onPress={() => {
              onSelectDate('');
              onClose();
            }}
            style={styles.flexOne}
          />
        )}
      </View>
    </AnimatedSheetModal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 18,
    paddingTop: 6,
    gap: 12,
  },
  flexOne: {
    flex: 1,
  },
  navControlsRow: {
    flexDirection: 'row',
    gap: 10,
  },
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
  pillCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  pillText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  pickerContainer: {
    gap: 12,
    paddingVertical: 4,
  },
  pickerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pickerHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  gridSelectorWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
  },
  selectorChip: {
    width: '31%',
    height: 44,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectorChipText: {
    fontSize: 13.5,
  },
  calendarWell: {
    borderRadius: radius.lg,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  dayLabelsRow: {
    flexDirection: 'row',
    marginBottom: 4,
    width: '100%',
  },
  colContainer: {
    width: '14.285714%',
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: 1,
    maxHeight: 44,
  },
  dayLabel: {
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
  },
  dayCell: {
    width: '86%',
    aspectRatio: 1,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayText: {
    fontSize: 13.5,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
});
