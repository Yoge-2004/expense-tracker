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

export interface ExpenseCategoryOption {
  id: number;
  name: string;
}

export interface AiCategorySuggestion {
  category: string;
  confidence: number;
  matchedCatId?: number;
  matchedCatName?: string;
}

export interface MerchantSuggestion {
  merchant: string;
  similarity: number;
}

export interface DuplicateSuggestion {
  text: string;
  similarity: number;
}

interface MerchantMatchCandidate {
  merchant?: string;
  similarity?: number;
}

interface CachedExpenseCandidate {
  amount?: string | number;
  description?: string;
  [key: string]: unknown;
}

const CATEGORY_ALIAS_MAP: Record<string, string[]> = {
  'food dining': ['food & dining', 'food', 'groceries'],
  transportation: ['transportation', 'transport', 'travel'],
  'shopping retail': ['shopping & retail', 'shopping'],
  'entertainment recreation': ['entertainment & recreation', 'entertainment'],
  'healthcare medical': ['healthcare & medical', 'health', 'personal care'],
  'utilities services': ['utilities & services', 'utilities', 'bills', 'housing'],
  'financial services': ['financial services', 'finance', 'insurance', 'loan', 'savings', 'investments'],
  'government legal': ['government & legal', 'general'],
  'charity donations': ['charity & donations', 'general'],
};

function normalizeLabel(val: string): string {
  return val.trim().toLowerCase().replace(/[_&-]+/g, ' ').replace(/\s+/g, ' ');
}

/** Maps a human-readable category name to the ML service's canonical snake_case key. */
export function toCanonicalCategory(raw: string): string {
  const norm = (raw || '').toLowerCase().trim().replace(/[\s&-]+/g, '_');
  if (norm.includes('food') || norm.includes('dining') || norm.includes('restaurant') || norm.includes('grocer')) return 'food_dining';
  if (norm.includes('transport') || norm.includes('travel') || norm.includes('fuel') || norm.includes('cab')) return 'transportation';
  if (norm.includes('shop') || norm.includes('retail') || norm.includes('cloth') || norm.includes('store')) return 'shopping_retail';
  if (norm.includes('entertain') || norm.includes('movie') || norm.includes('recreat') || norm.includes('game')) return 'entertainment_recreation';
  if (norm.includes('health') || norm.includes('medic') || norm.includes('doctor') || norm.includes('pharm')) return 'healthcare_medical';
  if (norm.includes('util') || norm.includes('bill') || norm.includes('electric') || norm.includes('water')) return 'utilities_services';
  if (norm.includes('financ') || norm.includes('bank') || norm.includes('invest') || norm.includes('fee')) return 'financial_services';
  if (norm.includes('gov') || norm.includes('legal') || norm.includes('tax') || norm.includes('fine')) return 'government_legal';
  if (norm.includes('charity') || norm.includes('donat')) return 'charity_donations';
  if (norm.includes('income') || norm.includes('salary')) return 'income';
  return 'shopping_retail';
}

/** Fire-and-forget ML feedback submission when a user saves an expense after a prediction. */
export function submitCategoryMlFeedback(params: {
  transactionId: string;
  description: string;
  aiSuggestion: AiCategorySuggestion | null;
  categories: ExpenseCategoryOption[];
  categoryId: number | null;
}): void {
  const { transactionId, description, aiSuggestion, categories, categoryId } = params;
  if (!aiSuggestion || !aiSuggestion.category) return;
  const selectedCatName = categories.find((cat) => cat.id === categoryId)?.name || '';
  const chosenCanonical = toCanonicalCategory(selectedCatName);
  apiRequest('/ml/feedback', {
    method: 'POST',
    body: JSON.stringify({
      transactionId,
      text: description,
      predictedCategory: aiSuggestion.category,
      correctedCategory: chosenCanonical,
      confidence: Math.min(1.0, Math.max(0.0, aiSuggestion.confidence || 0.95)),
      modelVersion: 'production',
    }),
  }).catch(() => {});
}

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

  // Model 1: AI Classification Debounce
  useEffect(() => {
    const cleanDesc = description.trim();
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (cleanDesc.length < 3) {
        if (!cancelled) {
          setAiSuggestion(null);
          setIsAiClassifying(false);
        }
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
          const normCanonical = normalizeLabel(canonical);
          const candidates = [normCanonical, ...(CATEGORY_ALIAS_MAP[normCanonical] || [])];

          let matched: ExpenseCategoryOption | undefined;
          for (const candidate of candidates) {
            const normCandidate = normalizeLabel(candidate);
            matched =
              categories.find((cat) => normalizeLabel(cat.name || '') === normCandidate) ||
              categories.find((cat) => {
                const name = normalizeLabel(cat.name || '');
                return Boolean(name) && (name.includes(normCandidate) || normCandidate.includes(name));
              });
            if (matched) break;
          }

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

  // Model 2: Merchant Vector Matcher Debounce
  useEffect(() => {
    if (isEditMode && !hasEditedDescriptionRef.current) return;
    const cleanDesc = description.trim();
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (cleanDesc.length < 2) {
        if (!cancelled) {
          setMerchantSuggestions([]);
          setIsMatchingMerchant(false);
        }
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
          const valid = matches
            .filter((m: MerchantMatchCandidate) => (m.similarity || 0) >= 0.30)
            .map((m: MerchantMatchCandidate) => {
              let name = String(m.merchant || '').trim();
              name = name.replace(/^(?:parse this banking sms and extract entities|extract financial entities from this message|identify transaction details in this message)\s*/i, '');
              name = name.replace(/\b(?:hdfc|sbi|icici|axis|xx|rs|inr|vpa|upi|ref|ac|a\/c|ybl|okaxis)\b/gi, ' ');
              name = name.replace(/\s+/g, ' ').trim();
              const words = name.split(' ').filter((w: string) => w.length > 1).slice(0, 3);
              const clean = words.join(' ');
              const finalName = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : String(m.merchant || '').slice(0, 20);
              return { merchant: finalName, similarity: Number(m.similarity) || 0 };
            });
          setMerchantSuggestions(valid.slice(0, 4));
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

  // Model 3: Duplicate Transaction Semantic Vector Matcher
  useEffect(() => {
    if (isEditMode) return;
    const cleanDesc = description.trim();
    const numAmt = Number.parseFloat(amount);
    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      if (cleanDesc.length < 3 || Number.isNaN(numAmt) || numAmt <= 0) {
        if (!cancelled) {
          setDuplicateMatch(null);
          setIsCheckingDuplicates(false);
        }
        return;
      }
      if (!cancelled) setIsCheckingDuplicates(true);
      try {
        const primaryKey = userId ? `expense_cache_v4_${userId}` : 'cached_expenses';
        let stored = await AsyncStorage.getItem(primaryKey);
        if (!stored && userId) {
          stored = await AsyncStorage.getItem('cached_expenses');
        }
        if (cancelled) return;

        if (stored) {
          const parsed: unknown = JSON.parse(stored);
          const list: unknown = Array.isArray(parsed)
            ? parsed
            : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { expenses?: unknown }).expenses)
            ? (parsed as { expenses: unknown[] }).expenses
            : [];
          if (Array.isArray(list) && list.length > 0) {
            const candidateList = (list as CachedExpenseCandidate[])
              .filter((e: CachedExpenseCandidate) => {
                const a = Number.parseFloat(String(e.amount ?? ''));
                return !Number.isNaN(a) && (Math.abs(a - numAmt) <= 2.0 || Math.abs(a - numAmt) / numAmt <= 0.15);
              })
              .map((e: CachedExpenseCandidate) => e.description)
              .filter((desc): desc is string => Boolean(desc));

            if (candidateList.length > 0) {
              const res = (await apiRequest('/ml/duplicates/check', {
                method: 'POST',
                body: JSON.stringify({
                  query: cleanDesc,
                  candidates: candidateList.slice(0, 15),
                  threshold: 0.65,
                }),
                signal: controller.signal,
              })) as { matches?: Array<{ text: string; similarity: number }> } | null;
              if (cancelled) return;
              if (res && Array.isArray(res.matches) && res.matches.length > 0) {
                const best = res.matches[0];
                setDuplicateMatch({
                  text: best.text,
                  similarity: Number(best.similarity) || 0,
                });
                return;
              }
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
