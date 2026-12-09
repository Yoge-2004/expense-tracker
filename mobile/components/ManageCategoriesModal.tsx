/**
 * @file ManageCategoriesModal.tsx
 * @description Bottom-sheet modal for custom category creation and safe deletion.
 * Protects against accidental deletion of categories currently tied to existing
 * transactions or recurring subscriptions.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { ThemedTextInput as TextInput , ThemedText as Text } from './ThemedText';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { Colors, getCategoryIconName } from '../constants/theme';
import { ThemedScrollView } from './ThemedScrollbar';
import { apiRequest } from '../services/api';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

interface CategoryUsageRecord {
  categoryId?: number | string;
  [key: string]: unknown;
}

interface Category {
  id: number;
  name: string;
  isCustom?: boolean;
}

interface ManageCategoriesModalProps {
  /** Controls modal visibility. */
  visible: boolean;
  /** Invoked when dismissing the modal. */
  onClose: () => void;
  /** Callback fired after adding or deleting a category to refresh parent state. */
  onCategoriesUpdated: () => void;
}

/**
 * Interactive category management modal.
 */
export const ManageCategoriesModal: React.FC<ManageCategoriesModalProps> = ({
  visible,
  onClose,
  onCategoriesUpdated,
}) => {
  const {userId, theme, themeColors} = useAuth();
  const { showAlert } = useAlert();
  const c = themeColors || Colors[theme];

  const { width } = useWindowDimensions();
  const isLargeScreen = width >= 600;

  const [categories, setCategories] = useState<Category[]>([]);
  const [usedIds, setUsedIds] = useState<Set<number>>(new Set());
  const [activeExpenses, setActiveExpenses] = useState<CategoryUsageRecord[]>([]);
  const [activeRecurring, setActiveRecurring] = useState<CategoryUsageRecord[]>([]);
  const [activeBudgets, setActiveBudgets] = useState<CategoryUsageRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * Fetches user custom categories and computes active usage across expenses, recurring items & budgets.
   */
  const fetchCategoriesAndUsage = useCallback(async (isCancelled?: () => boolean) => {
    if (!userId || !visible) return;
    await Promise.resolve();
    if (!isMountedRef.current || isCancelled?.()) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [allCatsRes, expensesRes, recurringRes, budgetsRes] = await Promise.allSettled([
        apiRequest(`/categories/user/${userId}`, { skipCache: true }),
        apiRequest(`/expenses/user/${userId}`, { skipCache: true }),
        apiRequest(`/expenses/recurring/user/${userId}`, { skipCache: true }),
        apiRequest(`/expenses/budget/status/user/${userId}`, { skipCache: true }),
      ]);
      if (!isMountedRef.current || isCancelled?.()) return;

      if (allCatsRes.status === 'rejected') {
        const msg = allCatsRes.reason instanceof Error ? allCatsRes.reason.message : 'Could not load categories.';
        setLoadError(msg);
        return;
      }

      const allCats = allCatsRes.value;
      const expenses = expensesRes.status === 'fulfilled' ? expensesRes.value : [];
      const recurring = recurringRes.status === 'fulfilled' ? recurringRes.value : [];
      const budgets = budgetsRes.status === 'fulfilled' ? budgetsRes.value : [];

      const seenCats = new Set<string>();
      const dedupedCats = (Array.isArray(allCats) ? allCats : []).filter((cat: Category) => {
        const trimmed = cat?.name?.trim().toLowerCase();
        if (!trimmed || seenCats.has(trimmed)) return false;
        seenCats.add(trimmed);
        return true;
      });
      setCategories(dedupedCats);
      const safeExp = Array.isArray(expenses) ? expenses : [];
      const safeRec = Array.isArray(recurring) ? recurring : [];
      const safeBud = Array.isArray(budgets) ? budgets : [];

      setActiveExpenses(safeExp);
      setActiveRecurring(safeRec);
      setActiveBudgets(safeBud);

      const used = new Set<number>([
        ...safeExp.map((e: CategoryUsageRecord) => Number(e.categoryId)),
        ...safeRec.map((r: CategoryUsageRecord) => Number(r.categoryId)),
        ...safeBud.map((b: CategoryUsageRecord) => Number(b.categoryId)),
      ]);
      setUsedIds(used);
    } catch (e: unknown) {
      if (!isMountedRef.current || isCancelled?.()) return;
      const msg = e instanceof Error ? e.message : 'Failed to load categories.';
      setLoadError(msg);
    } finally {
      if (isMountedRef.current && !isCancelled?.()) {
        setLoading(false);
      }
    }
  }, [visible, userId]);

  useEffect(() => {
    let cancelled = false;
    if (visible && userId) {
      setFormError(null);
      void Promise.resolve().then(() => {
        if (!cancelled) {
          void fetchCategoriesAndUsage(() => cancelled);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [visible, userId, fetchCategoriesAndUsage]);

  /**
   * Creates a new custom category for the user.
   */
  const handleCreateCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setFormError('Please enter a valid category name.');
      return;
    }
    if (trimmed.length > 50) {
      setFormError('Category name must be under 50 characters.');
      return;
    }
    setFormError(null);
    setCreating(true);
    try {
      await apiRequest(`/categories/user/${userId}`, {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setNewCatName('');
      await fetchCategoriesAndUsage();
      onCategoriesUpdated();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Could not create category.';
      setFormError(msg);
      showAlert('Creation Failed', msg);
    } finally {
      setCreating(false);
    }
  };

  /**
   * Confirms and deletes an unused category, or explains active dependencies if protected.
   */
  const handleDeleteCategory = async (cat: Category) => {
    if (usedIds.has(cat.id)) {
      const expCount = activeExpenses.filter((e) => Number(e.categoryId) === cat.id).length;
      const recCount = activeRecurring.filter((r) => Number(r.categoryId) === cat.id).length;
      const budCount = activeBudgets.filter((b) => Number(b.categoryId) === cat.id).length;

      const usageParts: string[] = [];
      if (expCount > 0) usageParts.push(`${expCount} expense${expCount > 1 ? 's' : ''}`);
      if (recCount > 0) usageParts.push(`${recCount} recurring subscription${recCount > 1 ? 's' : ''}`);
      if (budCount > 0) usageParts.push(`${budCount} active budget${budCount > 1 ? 's' : ''}`);

      const usageDesc = usageParts.length > 0 ? usageParts.join(', ') : 'active records';

      const protectedMsg = `"${cat.name}" cannot be deleted because it is currently used by ${usageDesc}. Reassign or delete those records first.`;
      setFormError(protectedMsg);
      showAlert('Category Protected', protectedMsg, undefined, 'info');
      return;
    }

    setFormError(null);
    showAlert(
      'Delete Category',
      `Delete "${cat.name}"? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiRequest(`/categories/${cat.id}/user/${userId}`, { method: 'DELETE' });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setCategories((prev) => prev.filter((c) => c.id !== cat.id));
              onCategoriesUpdated();
            } catch (e: unknown) {
              const msg = e instanceof Error ? e.message : 'Could not delete category.';
              setFormError(msg);
              showAlert('Delete Failed', msg);
            }
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={[styles.backdrop, { justifyContent: isLargeScreen ? 'center' : 'flex-end', padding: isLargeScreen ? 24 : 0 }]}>
        <View style={[styles.modalCard, {
          backgroundColor: c.surface,
          borderColor: c.border,
          borderBottomLeftRadius: isLargeScreen ? 28 : 0,
          borderBottomRightRadius: isLargeScreen ? 28 : 0,
          maxWidth: 580,
          width: '100%',
          alignSelf: 'center',
        }]}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: c.text }]}>Manage Categories</Text>
              <Text style={[styles.subtitle, { color: c.textMuted }]}>
                Add custom categories or delete unused ones
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: c.inputBg }]}>
              <Ionicons name="close" size={20} color={c.text} />
            </TouchableOpacity>
          </View>

          {/* Add Category Input */}
          <View style={styles.addInputRow}>
            <TextInput
              style={[
                styles.addInput,
                {
                  backgroundColor: c.inputBg,
                  borderColor: c.border,
                  color: c.text,
                },
              ]}
              placeholder="New category name..."
              placeholderTextColor={c.textMuted}
              value={newCatName}
              onChangeText={(text) => {
                setNewCatName(text);
                if (formError) setFormError(null);
              }}
            />
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleCreateCategory}
              disabled={creating}
              style={[styles.addBtn, { backgroundColor: c.primary }]}
            >
              {creating ? (
                <ActivityIndicator size="small" color={c.onPrimary} />
              ) : (
                <Text style={[styles.addBtnText, { color: c.onPrimary }]}>+ Add</Text>
              )}
            </TouchableOpacity>
          </View>

          {!!formError && (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: c.danger + '18', borderColor: c.danger + '55' },
              ]}
            >
              <Ionicons name="alert-circle" size={16} color={c.danger} />
              <Text style={[styles.errorBannerText, { color: c.danger }]}>{formError}</Text>
            </View>
          )}

          {/* Category List */}
          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={c.primary} />
            </View>
          ) : loadError ? (
            <View style={styles.loadingBox}>
              <Text style={[styles.emptyText, { color: c.danger, padding: 12 }]}>{loadError}</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => { void fetchCategoriesAndUsage(); }}
                style={[styles.addBtn, { backgroundColor: c.primary, height: 40, marginTop: 6 }]}
              >
                <Text style={[styles.addBtnText, { color: c.onPrimary }]}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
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
                        {
                          backgroundColor: c.inputBg,
                          borderColor: c.border,
                        },
                      ]}
                    >
                      <View style={styles.catInfo}>
                        <Ionicons name={getCategoryIconName(cat.name)} size={16} color={c.primary} style={{ marginRight: 6 }} />
                        <Text style={[styles.catName, { color: c.text }]}>{cat.name}</Text>
                        {inUse && (
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => handleDeleteCategory(cat)}
                            style={[styles.inUseBadge, { backgroundColor: c.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }]}
                          >
                            <Ionicons name="lock-closed" size={10} color={c.textMuted} style={{ marginRight: 4 }} />
                            <Text style={[styles.inUseText, { color: c.textMuted }]}>In use</Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      <TouchableOpacity
                        onPress={() => handleDeleteCategory(cat)}
                        style={[
                          styles.deleteBtn,
                          {
                            opacity: inUse ? 0.5 : 1,
                          },
                        ]}
                      >
                        <Ionicons
                          name={inUse ? "lock-closed-outline" : "trash-outline"}
                          size={18}
                          color={inUse ? c.textMuted : c.accent}
                        />
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </ThemedScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 24,
    maxHeight: '82%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addInputRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  addInput: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 15,
  },
  addBtn: {
    paddingHorizontal: 20,
    height: 48,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: {
    color: '#10120E',
    fontWeight: '800',
    fontSize: 14,
  },
  loadingBox: {
    padding: 40,
    alignItems: 'center',
  },
  listWrap: {
    maxHeight: 320,
  },
  emptyText: {
    textAlign: 'center',
    padding: 30,
    fontSize: 13,
  },
  catRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
  },
  catInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  catEmoji: {
    fontSize: 18,
  },
  catName: {
    fontSize: 15,
    fontWeight: '600',
  },
  inUseBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  inUseText: {
    fontSize: 10,
    fontWeight: '600',
  },
  deleteBtn: {
    padding: 6,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
});
