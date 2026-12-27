/**
 * @file CalendarDayGrid.tsx
 * @description Seven-column monthly calendar grid with weekday headings and tactile day cells.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ThemeColors, radius } from '../../constants/theme';
import { MONTH_NAMES } from './CalendarMonthYearPickers';

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export interface CalendarDayGridProps {
  colors: ThemeColors;
  primaryInk: string;
  viewYear: number;
  viewMonth: number;
  selectedDateStr: string;
  todayStr: string;
  onSelectDay: (day: number) => void;
}

export const CalendarDayGrid: React.FC<CalendarDayGridProps> = ({
  colors: c,
  primaryInk,
  viewYear,
  viewMonth,
  selectedDateStr,
  todayStr,
  onSelectDay,
}) => {
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);
  const remainder = calendarCells.length % 7;
  if (remainder > 0) {
    for (let p = 0; p < 7 - remainder; p++) calendarCells.push(null);
  }

  return (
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
                onPress={() => onSelectDay(day)}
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
  );
};

const styles = StyleSheet.create({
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
});
