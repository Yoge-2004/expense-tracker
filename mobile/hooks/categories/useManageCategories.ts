/**
 * @file useManageCategories.ts
 * @description State, usage-protection checks, and CRUD actions for ManageCategoriesModal.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { apiRequest } from '../../services/api';
import { dedupeCategories } from '../../utils/categories';

export interface CategoryUsageRecord {
  categoryId?: number | string;
  [key: string]: unknown;
}

export interface Category {
  id: number;
  name: string;
  isCustom?: boolean;
}

type ShowAlertFn = (
  title: string,
  message?: string,
  buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

export interface UseManageCategoriesParams {
  visible: boolean;
  userId: string | null;
  showAlert: ShowAlertFn;
  onCategoriesUpdated: () => void;
}

/** Hook managing custom category listing, dependency protection, creation, and deletion. */
export function useManageCategories({
  visible,
  userId,
  showAlert,
  onCategoriesUpdated,
}: UseManageCategoriesParams) {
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

      setCategories(dedupeCategories(Array.isArray(allCats) ? (allCats as Category[]) : []));
      const safeExp = Array.isArray(expenses) ? expenses : [];
      const safeRec = Array.isArray(recurring) ? recurring : [];
      const safeBud = Array.isArray(budgets) ? budgets : [];

      setActiveExpenses(safeExp);
      setActiveRecurring(safeRec);
      setActiveBudgets(safeBud);

      setUsedIds(
        new Set<number>([
          ...safeExp.map((e: CategoryUsageRecord) => Number(e.categoryId)),
          ...safeRec.map((r: CategoryUsageRecord) => Number(r.categoryId)),
          ...safeBud.map((b: CategoryUsageRecord) => Number(b.categoryId)),
        ])
      );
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
              setCategories((prev) => prev.filter((item) => item.id !== cat.id));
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

  return {
    categories,
    usedIds,
    loading,
    newCatName,
    setNewCatName,
    creating,
    formError,
    setFormError,
    loadError,
    fetchCategoriesAndUsage,
    handleCreateCategory,
    handleDeleteCategory,
  };
}
