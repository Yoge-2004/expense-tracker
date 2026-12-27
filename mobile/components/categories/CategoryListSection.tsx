/**
 * @file CategoryListSection.tsx
 * @description Renders the loading, error/retry, empty, or scrollable category list inside ManageCategoriesModal.
 */

import React from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemedScrollView } from '../primitives/ThemedScrollbar';
import { CategoryIcon } from '../ui';
import { ThemeColors } from '../../constants/theme';
import { Category } from '../../hooks/categories/useManageCategories';

export interface CategoryListSectionProps {
  colors: ThemeColors;
  categories: Category[];
  usedIds: Set<number>;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  onDeleteCategory: (cat: Category) => void;
}

export const CategoryListSection: React.FC<CategoryListSectionProps> = ({
  colors: c,
  categories,
  usedIds,
  loading,
  loadError,
  onRetry,
  onDeleteCategory,
}) => {
  if (loading) {
    return (
      <View style={styles.loadingBox}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  if (loadError) {
    return (
      <View style={styles.loadingBox}>
        <Text style={[styles.emptyText, { color: c.danger, padding: 12 }]}>{loadError}</Text>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onRetry}
          style={[styles.retryBtn, { backgroundColor: c.primary }]}
        >
          <Text style={[styles.retryBtnText, { color: c.onPrimary }]}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ThemedScrollView style={styles.listWrap}>
      {categories.length === 0 ? (
        <Text style={[styles.emptyText, { color: c.textMuted }]}>
          No custom categories yet. Create one above!
        </Text>
      ) : (
        categories.map((cat) => {
          const inUse = usedIds.has(cat.id);
          return (
            <View
              key={cat.id}
              style={[
                styles.catRow,
                { backgroundColor: c.inputBg, borderWidth: 0, borderRadius: 16 },
              ]}
            >
              <View style={styles.catInfo}>
                <CategoryIcon
                  colors={c}
                  name={cat.name}
                  size="sm"
                  surface={c.inputBg}
                  style={{ marginRight: 10 }}
                />
                <Text style={[styles.catName, { color: c.text }]}>{cat.name}</Text>
                {inUse && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => onDeleteCategory(cat)}
                    style={[styles.inUseBadge, { backgroundColor: c.surface }]}
                  >
                    <Ionicons name="lock-closed" size={10} color={c.textMuted} style={{ marginRight: 4 }} />
                    <Text style={[styles.inUseText, { color: c.textMuted }]}>In use</Text>
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                onPress={() => onDeleteCategory(cat)}
                style={[styles.deleteBtn, { opacity: inUse ? 0.5 : 1 }]}
              >
                <Ionicons
                  name={inUse ? 'lock-closed-outline' : 'trash-outline'}
                  size={18}
                  color={inUse ? c.textMuted : c.danger}
                />
              </TouchableOpacity>
            </View>
          );
        })
      )}
    </ThemedScrollView>
  );
};

const styles = StyleSheet.create({
  loadingBox: { padding: 40, alignItems: 'center' },
  retryBtn: {
    paddingHorizontal: 20,
    height: 40,
    marginTop: 6,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: { fontWeight: '800', fontSize: 14 },
  listWrap: { maxHeight: 320 },
  emptyText: { textAlign: 'center', padding: 30, fontSize: 13 },
  catRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  catInfo: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  catName: { fontSize: 15, fontWeight: '600' },
  inUseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  inUseText: { fontSize: 10, fontWeight: '600' },
  deleteBtn: { padding: 6 },
});
