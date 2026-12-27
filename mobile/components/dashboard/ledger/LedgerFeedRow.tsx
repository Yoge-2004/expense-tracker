/**
 * @file LedgerFeedRow.tsx
 * @description Renders either a calendar-day section heading or a rounded transaction row shell
 * inside DashboardLedger's FlatList.
 */

import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { TransactionRow } from './TransactionRow';
import { UnifiedTxItem } from '../dashboardTypes';
import { FeedEntry } from './ledgerFeedUtils';
import { dashboardLedgerStyles as styles } from './dashboardLedgerStyles';

export interface LedgerFeedRowProps {
  item: FeedEntry;
  colors: ThemeColors;
  currSymbol: string;
  isStealthMode: boolean;
  groupByDate: boolean;
  onRowPress: (tx: UnifiedTxItem) => void;
  onRowEdit: (tx: UnifiedTxItem) => void;
  onRowDelete: (tx: UnifiedTxItem) => void;
}

export const LedgerFeedRow = memo(function LedgerFeedRow({
  item,
  colors: c,
  currSymbol,
  isStealthMode,
  groupByDate,
  onRowPress,
  onRowEdit,
  onRowDelete,
}: LedgerFeedRowProps) {
  if (item.kind === 'header') {
    return (
      <View style={styles.dayHeader}>
        <Text style={[styles.dayHeaderText, { color: c.textMuted }]}>{item.label}</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.rowShell,
        {
          backgroundColor: c.card,
          borderBottomWidth: item.isLast ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: c.border,
          borderTopLeftRadius: item.isFirst ? 20 : 0,
          borderTopRightRadius: item.isFirst ? 20 : 0,
          borderBottomLeftRadius: item.isLast ? 20 : 0,
          borderBottomRightRadius: item.isLast ? 20 : 0,
        },
      ]}
    >
      <TransactionRow
        tx={item.tx}
        colors={c}
        currSymbol={currSymbol}
        isStealth={isStealthMode}
        hideDate={groupByDate}
        onPress={onRowPress}
        onEdit={onRowEdit}
        onDelete={onRowDelete}
      />
    </View>
  );
});
