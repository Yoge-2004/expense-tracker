/**
 * @file MarkdownTable.tsx
 * @description Responsive GFM table layout computation and horizontal-scroll table view for release notes (SRP).
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors } from '../../constants/theme';
import { TableAlignment, plainTextFromMarkdown } from '../../utils/markdownParser';
import { InlineFormattedText } from './MarkdownInlineText';
import { styles } from './releaseNotesStyles';

interface TableLayoutPlan {
  shouldScroll: boolean;
  widths: number[];
  flexes: number[];
}

function computeTableLayout(headers: string[], rows: string[][]): TableLayoutPlan {
  const colCount = headers.length;
  const maxLineLens = new Array<number>(colCount).fill(6);
  const maxWordLens = new Array<number>(colCount).fill(0);

  const inspect = (rawCell: string, colIdx: number) => {
    const plain = plainTextFromMarkdown(rawCell);
    for (const line of plain.split('\n')) {
      if (line.length > maxLineLens[colIdx]) maxLineLens[colIdx] = line.length;
      for (const word of line.split(/\s+/)) {
        if (word.length > maxWordLens[colIdx]) maxWordLens[colIdx] = word.length;
      }
    }
  };

  for (let colIdx = 0; colIdx < headers.length; colIdx++) {
    inspect(headers[colIdx], colIdx);
  }
  for (const row of rows) {
    for (let colIdx = 0; colIdx < row.length; colIdx++) {
      inspect(row[colIdx], colIdx);
    }
  }

  const widths = maxLineLens.map((len, idx) => {
    const maxCap = colCount === 2 && idx === 0 ? 168 : 268;
    return Math.round(Math.max(92, Math.min(maxCap, len * 7.2 + 24)));
  });

  const totalWidth = widths.reduce((sum, w) => sum + w, 0);
  const hasLongToken = maxWordLens.some((len) => len > 20);
  const shouldScroll = colCount > 2 || hasLongToken || totalWidth > 268;

  const totalChars = maxLineLens.reduce((sum, len) => sum + Math.max(8, Math.min(32, len)), 0) || 1;
  const flexes = maxLineLens.map((len) => Math.max(0.32, Math.min(32, Math.max(8, len)) / totalChars));

  return { shouldScroll, widths, flexes };
}

export function MarkdownTable({
  headers,
  rows,
  alignments,
  colors: c,
}: {
  headers: string[];
  rows: string[][];
  alignments: TableAlignment[];
  colors: ThemeColors;
}) {
  const layout = useMemo(() => computeTableLayout(headers, rows), [headers, rows]);
  const borderColor = c.inputBorder || c.border;

  const colStyle = (colIdx: number): ViewStyle =>
    layout.shouldScroll
      ? { width: layout.widths[colIdx] }
      : { flex: layout.flexes[colIdx], minWidth: 0 };

  const tableContent = (
    <View style={[styles.tableBox, { backgroundColor: c.card }]}>
      <View
        style={[
          styles.tableRow,
          styles.tableHeaderRow,
          { backgroundColor: c.cardTotalBg, borderBottomColor: borderColor },
        ]}
      >
        {headers.map((header, colIdx) => (
          <View
            key={`th-${colIdx}`}
            style={[
              styles.tableCell,
              colStyle(colIdx),
              colIdx < headers.length - 1 && {
                borderRightWidth: StyleSheet.hairlineWidth,
                borderRightColor: borderColor,
              },
            ]}
          >
            <InlineFormattedText
              text={header}
              colors={c}
              boldDefault
              fontSize={11.5}
              align={alignments[colIdx] || 'left'}
              allowSoftWrap={!layout.shouldScroll}
              selectable
            />
          </View>
        ))}
      </View>

      {rows.map((row, rowIdx) => (
        <View
          key={`tr-${rowIdx}`}
          style={[
            styles.tableRow,
            rowIdx % 2 === 1 && { backgroundColor: c.fillSubtle },
            rowIdx < rows.length - 1 && {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: borderColor,
            },
          ]}
        >
          {row.map((cell, colIdx) => (
            <View
              key={`td-${rowIdx}-${colIdx}`}
              style={[
                styles.tableCell,
                colStyle(colIdx),
                colIdx < headers.length - 1 && {
                  borderRightWidth: StyleSheet.hairlineWidth,
                  borderRightColor: borderColor,
                },
              ]}
            >
              <InlineFormattedText
                text={cell}
                colors={c}
                fontSize={11.5}
                align={alignments[colIdx] || 'left'}
                allowSoftWrap={!layout.shouldScroll}
                selectable
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );

  if (layout.shouldScroll) {
    return (
      <View style={styles.tableScrollWrap}>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
          contentContainerStyle={styles.tableScrollContent}
        >
          {tableContent}
        </ScrollView>
        <View style={styles.scrollHintRow}>
          <Ionicons name="swap-horizontal-outline" size={11} color={c.textMuted} />
          <Text style={[styles.scrollHintText, { color: c.textMuted }]}>
            Swipe table to view full values
          </Text>
        </View>
      </View>
    );
  }

  return tableContent;
}
