/**
 * @file CalendarPickerModal.tsx
 * @description Standardized in-app interactive monthly calendar sheet using
 * AnimatedSheetModal, ModalHeader, AppButton, and extracted calendar pickers/grid.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedSheetModal, AppButton, ModalHeader } from './ui';
import { Colors, ensureColorContrast, radius } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { parseLocalDate, toLocalDateString } from '../utils/date';
import {
  MONTH_NAMES,
  CalendarNavigator,
  CalendarYearPicker,
  CalendarMonthPicker,
} from './calendar/CalendarMonthYearPickers';
import { CalendarDayGrid } from './calendar/CalendarDayGrid';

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

      <CalendarNavigator
        colors={c}
        primaryInk={primaryInk}
        viewMonth={viewMonth}
        viewYear={viewYear}
        pickerMode={pickerMode}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onToggleMonthPicker={() => setPickerMode(pickerMode === 'month' ? 'none' : 'month')}
        onPrevYear={() => setViewYear((y) => y - 1)}
        onNextYear={() => setViewYear((y) => y + 1)}
        onToggleYearPicker={() => {
          setDecadeBase(Math.floor(viewYear / 12) * 12);
          setPickerMode(pickerMode === 'year' ? 'none' : 'year');
        }}
      />

      {pickerMode === 'year' && (
        <CalendarYearPicker
          colors={c}
          decadeBase={decadeBase}
          viewYear={viewYear}
          onPrevDecade={() => setDecadeBase((d) => d - 12)}
          onNextDecade={() => setDecadeBase((d) => d + 12)}
          onSelectYear={handleSelectYear}
          onBack={() => setPickerMode('none')}
        />
      )}

      {pickerMode === 'month' && (
        <CalendarMonthPicker
          colors={c}
          viewMonth={viewMonth}
          onSelectMonth={handleSelectMonth}
          onBack={() => setPickerMode('none')}
        />
      )}

      {pickerMode === 'none' && (
        <CalendarDayGrid
          colors={c}
          primaryInk={primaryInk}
          viewYear={viewYear}
          viewMonth={viewMonth}
          selectedDateStr={selectedDateStr}
          todayStr={todayStr}
          onSelectDay={handleSelectDay}
        />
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
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
});
