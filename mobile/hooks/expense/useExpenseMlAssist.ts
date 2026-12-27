/**
 * @module hooks/expense/useExpenseMlAssist
 * @description Debounced ML assistant hook for expense entry:
 * 1. Category auto-classification (`/ml/classify`) with canonical alias mapping.
 * 2. Merchant vector autocomplete (`/ml/merchants/match`).
 * 3. Semantic duplicate detection (`/ml/duplicates/check`) against cached expenses.
 */

import { MutableRefObject, useCallback, useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest } from '../../services/api';
import {
  AiCategorySuggestion,
  DuplicateSuggestion,
  ExpenseCategoryOption,
  findDuplicateCandidateDescriptions,
  matchCategoryFromCanonical,
  MerchantMatchCandidate,
  MerchantSuggestion,
  normalizeMerchantMatches,
  submitCategoryMlFeedback,
  toCanonicalCategory,
} from './expenseMlHelpers';

export type {
  AiCategorySuggestion,
  DuplicateSuggestion,
  ExpenseCategoryOption,
  MerchantSuggestion,
};
export { submitCategoryMlFeedback, toCanonicalCategory };

export interface UseExpenseMlAssistOptions {
  userId: string | number | null;
  description: string;
  amount: string;
  categories: ExpenseCategoryOption[];
  isEditMode: boolean;
  userOverrodeCategory: MutableRefObject<boolean>;
  hasEditedDescriptionRef: MutableRefObject<boolean>;
  onAutoSelectCategory: (categoryId: number) => void;
}

/** Runs debounced category classification, merchant matching, and duplicate checking for an expense draft. */
export function useExpenseMlAssist({
  userId,
  description,
  amount,
  categories,
  isEditMode,
  userOverrodeCategory,
  hasEditedDescriptionRef,
  onAutoSelectCategory,
}: UseExpenseMlAssistOptions) {
  const [aiSuggestion, setAiSuggestion] = useState<AiCategorySuggestion | null>(null);
  const [isAiClassifying, setIsAiClassifying] = useState(false);

  const [merchantSuggestions, setMerchantSuggestions] = useState<MerchantSuggestion[]>([]);
  const [isMatchingMerchant, setIsMatchingMerchant] = useState(false);

  const [duplicateMatch, setDuplicateMatch] = useState<DuplicateSuggestion | null>(null);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);

  useEffect(() => {
    const cleanDesc = description.trim();
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (cleanDesc.length < 3) {
        if (!cancelled) { setAiSuggestion(null); setIsAiClassifying(false); }
        return;
      }
      if (!cancelled) setIsAiClassifying(true);
      try {
        const res = await apiRequest<{ category?: string; confidence?: number }>('/ml/classify', {
          method: 'POST',
          body: JSON.stringify({ description: cleanDesc, top_n: 3 }),
          signal: controller.signal,
        });
        if (cancelled) return;
        if (res && res.category) {
          const canonical = String(res.category);
          const conf = Number(res.confidence) || 0;
          const matched = matchCategoryFromCanonical(canonical, categories);
          setAiSuggestion({
            category: canonical,
            confidence: conf,
            matchedCatId: matched?.id,
            matchedCatName: matched?.name,
          });
          if (!userOverrodeCategory.current && (!isEditMode || hasEditedDescriptionRef.current) && matched?.id && conf >= 0.65) {
            onAutoSelectCategory(matched.id);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          }
        } else {
          setAiSuggestion(null);
        }
      } catch {
        // Silently skip if network, cancelled, or ML unavailable
      } finally {
        if (!cancelled) setIsAiClassifying(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [description, categories, isEditMode, userOverrodeCategory, hasEditedDescriptionRef, onAutoSelectCategory]);

  useEffect(() => {
    if (isEditMode && !hasEditedDescriptionRef.current) return;
    const cleanDesc = description.trim();
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (cleanDesc.length < 2) {
        if (!cancelled) { setMerchantSuggestions([]); setIsMatchingMerchant(false); }
        return;
      }
      if (!cancelled) setIsMatchingMerchant(true);
      try {
        const res = await apiRequest('/ml/merchants/match', {
          method: 'POST',
          body: JSON.stringify({ query: cleanDesc, top_k: 4 }),
          signal: controller.signal,
        });
        if (cancelled) return;
        if (res && Array.isArray((res as { matches?: unknown }).matches)) {
          const matches = (res as { matches: MerchantMatchCandidate[] }).matches;
          setMerchantSuggestions(normalizeMerchantMatches(matches));
        } else {
          setMerchantSuggestions([]);
        }
      } catch {
        // Silently skip if network, cancelled, or ML unavailable
      } finally {
        if (!cancelled) setIsMatchingMerchant(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [description, isEditMode, hasEditedDescriptionRef]);

  useEffect(() => {
    if (isEditMode) return;
    const cleanDesc = description.trim();
    const numAmt = Number.parseFloat(amount);
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (cleanDesc.length < 3 || Number.isNaN(numAmt) || numAmt <= 0) {
        if (!cancelled) { setDuplicateMatch(null); setIsCheckingDuplicates(false); }
        return;
      }
      if (!cancelled) setIsCheckingDuplicates(true);
      try {
        const primaryKey = userId ? `expense_cache_v4_${userId}` : 'cached_expenses';
        let stored = await AsyncStorage.getItem(primaryKey);
        if (!stored && userId) stored = await AsyncStorage.getItem('cached_expenses');
        if (cancelled) return;

        if (stored) {
          const candidates = findDuplicateCandidateDescriptions(stored, numAmt);
          if (candidates.length > 0) {
            const res = (await apiRequest('/ml/duplicates/check', {
              method: 'POST',
              body: JSON.stringify({ query: cleanDesc, candidates, threshold: 0.65 }),
              signal: controller.signal,
            })) as { matches?: Array<{ text: string; similarity: number }> } | null;
            if (cancelled) return;
            if (res && Array.isArray(res.matches) && res.matches.length > 0) {
              const best = res.matches[0];
              setDuplicateMatch({ text: best.text, similarity: Number(best.similarity) || 0 });
              return;
            }
          }
        }
        if (!cancelled) setDuplicateMatch(null);
      } catch {
        if (!cancelled) setDuplicateMatch(null);
      } finally {
        if (!cancelled) setIsCheckingDuplicates(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [description, amount, isEditMode, userId]);

  const resetMlState = useCallback(() => {
    setAiSuggestion(null);
    setMerchantSuggestions([]);
    setDuplicateMatch(null);
  }, []);

  return {
    aiSuggestion,
    isAiClassifying,
    merchantSuggestions,
    setMerchantSuggestions,
    isMatchingMerchant,
    duplicateMatch,
    isCheckingDuplicates,
    resetMlState,
  };
}
