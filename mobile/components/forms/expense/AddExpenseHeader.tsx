/**
 * @file AddExpenseHeader.tsx
 * @description Top header bar for AddExpenseScreen displaying dynamic title,
 * editing badge, reset-to-new action, and theme toggle.
 */

import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeToggleBtn } from '../../theme-studio/ThemeToggleBtn';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { AddRecordTab } from './AddExpenseSidePanel';
import { screenStyles as styles } from '../screenStyles';

interface AddExpenseHeaderProps {
  colors: ThemeColors;
  isEditMode: boolean;
  editType?: AddRecordTab;
  onResetToAddNew: () => void;
}

function resolveHeading(isEditMode: boolean, editType?: AddRecordTab): string {
  if (!isEditMode) return 'Add record';
  if (editType === 'income') return 'Edit income';
  if (editType === 'savings') return 'Edit goal';
  if (editType === 'budget') return 'Edit budget';
  return 'Edit expense';
}

export const AddExpenseHeader: React.FC<AddExpenseHeaderProps> = React.memo(({
  colors: c,
  isEditMode,
  editType,
  onResetToAddNew,
}) => (
  <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }]}>
    <View style={{ flex: 1, paddingRight: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text display style={[styles.pageTitle, { color: c.text }]}>
          {resolveHeading(isEditMode, editType)}
        </Text>
        {isEditMode && (
          <View style={[styles.editBadge, { backgroundColor: c.warning + '22' }]}>
            <Text style={{ color: ensureColorContrast(c.warning, c.bg, 4.5), fontSize: 11, fontWeight: '700' }}>
              Editing
            </Text>
          </View>
        )}
      </View>
      <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
        {isEditMode
          ? 'Update the details below and save your changes.'
          : 'Log a purchase, income, savings goal, or spending cap.'}
      </Text>
    </View>

    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {isEditMode && (
        <TouchableOpacity
          onPress={onResetToAddNew}
          activeOpacity={0.8}
          style={[styles.addNewBtn, { backgroundColor: c.cardHover }]}
        >
          <Ionicons name="add-circle-outline" size={16} color={c.primary} />
          <Text style={{ fontSize: 12.5, fontWeight: '600', color: ensureColorContrast(c.primary, c.cardHover, 4.5) }}>
            New
          </Text>
        </TouchableOpacity>
      )}
      <ThemeToggleBtn />
    </View>
  </View>
));

AddExpenseHeader.displayName = 'AddExpenseHeader';
