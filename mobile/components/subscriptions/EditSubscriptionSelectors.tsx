/** Category and billing-frequency selectors for EditSubscriptionModal (SRP). */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ThemeColors, getCategoryIconName } from '../../constants/theme';
import { editSubscriptionModalStyles as styles } from './editSubscriptionModalStyles';

const BILLING_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'] as const;

interface CategoryOption {
  id: number;
  name: string;
}

interface EditSubscriptionSelectorsProps {
  colors: ThemeColors;
  categories: CategoryOption[];
  categoryId: number | null;
  frequency: string;
  onSelectCategory: (id: number) => void;
  onSelectFrequency: (freq: string) => void;
}

export const EditSubscriptionSelectors: React.FC<EditSubscriptionSelectorsProps> = ({
  colors: c,
  categories,
  categoryId,
  frequency,
  onSelectCategory,
  onSelectFrequency,
}) => (
  <>
    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textMuted }]}>Category</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChips}>
        {categories.map((cat) => {
          const isSelected = categoryId === cat.id;
          return (
            <PressScale
              key={cat.id}
              haptic="selection"
              scaleTo={0.94}
              onPress={() => onSelectCategory(cat.id)}
              style={[
                styles.catChip,
                { backgroundColor: isSelected ? c.primary : c.inputBg },
              ]}
              accessibilityState={{ selected: isSelected }}
            >
              <Ionicons
                name={getCategoryIconName(cat.name)}
                size={14}
                color={isSelected ? c.onPrimary : c.primary}
              />
              <Text
                style={[
                  styles.catChipText,
                  {
                    color: isSelected ? c.onPrimary : c.text,
                    fontWeight: isSelected ? '700' : '600',
                  },
                ]}
              >
                {cat.name}
              </Text>
            </PressScale>
          );
        })}
      </ScrollView>
    </View>

    <View style={styles.field}>
      <Text style={[styles.label, { color: c.textMuted }]}>Billing frequency</Text>
      <View style={styles.freqRow}>
        {BILLING_FREQUENCIES.map((f) => {
          const isSelected = frequency === f;
          return (
            <PressScale
              key={f}
              haptic="selection"
              scaleTo={0.94}
              onPress={() => onSelectFrequency(f)}
              style={[
                styles.freqBtn,
                { backgroundColor: isSelected ? c.primary : c.inputBg },
              ]}
              accessibilityState={{ selected: isSelected }}
            >
              <Text
                style={[
                  styles.freqBtnText,
                  {
                    color: isSelected ? c.onPrimary : c.textMuted,
                    fontWeight: isSelected ? '700' : '600',
                  },
                ]}
              >
                {f.charAt(0) + f.slice(1).toLowerCase()}
              </Text>
            </PressScale>
          );
        })}
      </View>
    </View>
  </>
);
