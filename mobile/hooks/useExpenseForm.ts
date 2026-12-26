/**
 * @module hooks/useExpenseForm
 * @description Stateful form hook (`useExpenseForm`) handling expense creation/editing,
 * `isValidDateString` validation, ML category suggestion, and receipt OCR hydration.
 *
 * @example
 * ```ts
 * const expenseForm = useExpenseForm({ onSuccess: () => router.back() });
 * ```
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, ApiError } from '../services/api';
import { expenseRepository } from '../services/repositories';
import { ExpenseRequest } from '../types/domain';
import { notifyTransactionRecorded, parseFinancialMessage, formatNotificationAmount } from '../services/notifications';
import { parseReceiptText, scanReceiptWithOcr, SAMPLE_RECEIPTS, ParsedReceipt } from '../services/receiptOcr';
import { AlertButton, AlertType } from '../context/AlertContext';
import { isValidCalendarDate, toLocalDateString } from '../utils/date';
import { buildSaveCelebrationMessage, computeLoggingMomentum } from '../utils/loggingMomentum';

export interface Category {
  id: number;
  name: string;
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

function toCanonicalCategory(raw: string): string {
  const norm = (raw || "").toLowerCase().trim().replace(/[\s&-]+/g, "_");
  if (norm.includes("food") || norm.includes("dining") || norm.includes("restaurant") || norm.includes("grocer")) return "food_dining";
  if (norm.includes("transport") || norm.includes("travel") || norm.includes("fuel") || norm.includes("cab")) return "transportation";
  if (norm.includes("shop") || norm.includes("retail") || norm.includes("cloth") || norm.includes("store")) return "shopping_retail";
  if (norm.includes("entertain") || norm.includes("movie") || norm.includes("recreat") || norm.includes("game")) return "entertainment_recreation";
  if (norm.includes("health") || norm.includes("medic") || norm.includes("doctor") || norm.includes("pharm")) return "healthcare_medical";
  if (norm.includes("util") || norm.includes("bill") || norm.includes("electric") || norm.includes("water")) return "utilities_services";
  if (norm.includes("financ") || norm.includes("bank") || norm.includes("invest") || norm.includes("fee")) return "financial_services";
  if (norm.includes("gov") || norm.includes("legal") || norm.includes("tax") || norm.includes("fine")) return "government_legal";
  if (norm.includes("charity") || norm.includes("donat")) return "charity_donations";
  if (norm.includes("income") || norm.includes("salary")) return "income";
  return "shopping_retail";
}

export const isValidDateString = isValidCalendarDate;

export interface UseExpenseFormOptions {
  userId: string | number | null;
  currSymbol: string;
  categories: Category[];
  isEditMode: boolean;
  editId?: string;
  initialParams?: {
    description?: string;
    amount?: string;
    categoryId?: string;
    date?: string;
    isRecurring?: boolean;
  };
  onSuccess: () => void;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

/** Stateful form hook managing expense fields, receipt OCR hydration, ML categorization, and submission. */
export function useExpenseForm({
  userId,
  currSymbol,
  categories,
  isEditMode,
  editId,
  initialParams,
  onSuccess,
  showAlert,
}: UseExpenseFormOptions) {
  const [description, setDescription] = useState(initialParams?.description || '');
  const [amount, setAmount] = useState(initialParams?.amount || '');
  const [categoryId, setCategoryId] = useState<number | null>(
    initialParams?.categoryId ? Number(initialParams.categoryId) : null
  );
  const [expenseDate, setExpenseDate] = useState(
    initialParams?.date || toLocalDateString()
  );
  const [isRecurring, setIsRecurring] = useState(initialParams?.isRecurring ?? false);
  const [frequency, setFrequency] = useState('MONTHLY');
  const [intervalDays, setIntervalDays] = useState('30');

  // Model 1: Classifier State
  const [aiSuggestion, setAiSuggestion] = useState<{
    category: string;
    confidence: number;
    matchedCatId?: number;
    matchedCatName?: string;
  } | null>(null);
  const [isAiClassifying, setIsAiClassifying] = useState(false);
  const userOverrodeCategory = useRef(false);
  const hasEditedDescriptionRef = useRef(false);

  const updateDescription = useCallback((next: string) => {
    hasEditedDescriptionRef.current = true;
    setDescription(next);
  }, []);

  // Model 2: Merchant Matcher State
  const [merchantSuggestions, setMerchantSuggestions] = useState<{ merchant: string; similarity: number }[]>([]);
  const [isMatchingMerchant, setIsMatchingMerchant] = useState(false);

  // Model 3: Semantic Duplicate Detection State
  const [duplicateMatch, setDuplicateMatch] = useState<{ text: string; similarity: number } | null>(null);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);

  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrSuccessData, setOcrSuccessData] = useState<ParsedReceipt | null>(null);
  const [showSampleReceipts, setShowSampleReceipts] = useState(false);

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync default category if empty
  const [prevCategories, setPrevCategories] = useState(categories);
  if (prevCategories !== categories) {
    setPrevCategories(categories);
    if (!categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }

  // Sync initial params on edit or prefill change
  const [prevParams, setPrevParams] = useState(initialParams);
  if (prevParams !== initialParams) {
    setPrevParams(initialParams);
    if (initialParams) {
      if (initialParams.description !== undefined) setDescription(initialParams.description);
      if (initialParams.amount !== undefined) setAmount(initialParams.amount);
      if (initialParams.categoryId !== undefined) {
        setCategoryId(Number(initialParams.categoryId));
      }
      if (initialParams.date !== undefined) setExpenseDate(initialParams.date);
      if (initialParams.isRecurring !== undefined) setIsRecurring(initialParams.isRecurring);
    }
  }

  // Reset manual override and edit-tracking flags when route params change
  useEffect(() => {
    userOverrodeCategory.current = false;
    hasEditedDescriptionRef.current = false;
  }, [initialParams]);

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
          const normalizeLabel = (val: string) =>
            val.trim().toLowerCase().replace(/[_&-]+/g, ' ').replace(/\s+/g, ' ');
          const aliasMap: Record<string, string[]> = {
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
          const normCanonical = normalizeLabel(canonical);
          const candidates = [normCanonical, ...(aliasMap[normCanonical] || [])];

          let matched: Category | undefined;
          for (const candidate of candidates) {
            const normCandidate = normalizeLabel(candidate);
            matched = categories.find((cat) => normalizeLabel(cat.name || '') === normCandidate)
              || categories.find((cat) => {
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
            setCategoryId(matched.id);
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
  }, [description, categories, isEditMode]);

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
  }, [description, isEditMode]);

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

  const applyMerchantSuggestion = useCallback((chosen: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    hasEditedDescriptionRef.current = true;
    setDescription(chosen);
    setMerchantSuggestions([]);
  }, []);

  const toggleRecurring = useCallback((val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsRecurring(val);
  }, []);

  const applyReceiptData = useCallback(
    (parsed: ParsedReceipt) => {
      hasEditedDescriptionRef.current = true;
      if (parsed.merchant && parsed.merchant !== 'Receipt Purchase') {
        setDescription(parsed.merchant);
      } else if (!description) {
        setDescription('Receipt Expense');
      }
      if (parsed.amount > 0) {
        setAmount(String(parsed.amount));
      }
      if (parsed.date) {
        setExpenseDate(parsed.date);
      }
      if (parsed.category && categories.length > 0) {
        const matched = categories.find(
          (c) => c.name.toLowerCase() === parsed.category.toLowerCase()
        );
        if (matched) {
          setCategoryId(matched.id);
        }
      }
      setOcrSuccessData(parsed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        'Receipt Scanned!',
        `Extracted: ${parsed.merchant} · ${currSymbol}${parsed.amount} (${parsed.confidence}% OCR confidence)`,
        undefined,
        'success'
      );
    },
    [description, categories, currSymbol, showAlert]
  );

  const handlePickReceipt = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;

      const file = res.assets[0];
      setIsScanningOcr(true);
      const parsed = await scanReceiptWithOcr(file.uri, file.name, file.mimeType || 'image/png');
      applyReceiptData(parsed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to scan receipt document.';
      showAlert('OCR Scan Failed', msg);
    } finally {
      setIsScanningOcr(false);
    }
  }, [applyReceiptData, showAlert]);

  const handleTestSampleReceipt = useCallback(
    (idx: number) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setShowSampleReceipts(false);
      setIsScanningOcr(true);
      setTimeout(() => {
        const sample = SAMPLE_RECEIPTS[idx] || SAMPLE_RECEIPTS[0];
        const parsed = parseReceiptText(sample.text);
        applyReceiptData(parsed);
        setIsScanningOcr(false);
      }, 400);
    },
    [applyReceiptData]
  );

  const handlePasteBankSms = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const hasStr = await Clipboard.hasStringAsync();
      if (hasStr) {
        const text = await Clipboard.getStringAsync();
        if (text && text.trim().length > 0) {
          const parsed = parseFinancialMessage(text);
          if (parsed.isFinancial && parsed.amount && parsed.amount > 0) {
            if (parsed.direction === 'DEBIT') {
              setAmount(String(parsed.amount));
              const desc = parsed.merchant || 'Bank Debit';
              hasEditedDescriptionRef.current = true;
              setDescription(desc);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              const formattedParsedAmt = formatNotificationAmount(parsed.amount, parsed.currency, 2);
              showAlert(
                'Bank SMS Parsed!',
                `Pre-filled ${formattedParsedAmt} at ${parsed.merchant || 'Merchant'}.`,
                undefined,
                'success'
              );
              return;
            }
          }
        }
      }
      showAlert(
        'Paste Bank SMS',
        'Copy a bank SMS alert from your SMS app or notification drawer, then tap here to auto-fill amount, merchant, and details.',
        undefined,
        'info'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Please check clipboard permissions.';
      showAlert('Could Not Read SMS', msg);
    }
  }, [showAlert]);

  const handleSmsDetectionInDesc = useCallback(
    (v: string) => {
      if (
        v.length > 25 &&
        (v.toLowerCase().includes('debited') ||
          v.toLowerCase().includes('spent') ||
          v.toLowerCase().includes('paid') ||
          v.toLowerCase().includes('inr') ||
          v.toLowerCase().includes('rs'))
      ) {
        const parsed = parseFinancialMessage(v);
        if (parsed && parsed.amount != null && parsed.amount > 0) {
          hasEditedDescriptionRef.current = true;
          setDescription(parsed.merchant || 'Expense');
          setAmount(String(parsed.amount));
          if (parsed.timestamp) {
            setExpenseDate(toLocalDateString(new Date(parsed.timestamp)));
          }
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          showAlert(
            'SMS Auto-Detected!',
            `Extracted ${currSymbol}${parsed.amount} for ${parsed.merchant || 'Expense'}.`,
            undefined,
            'success'
          );
          return;
        }
      }
      hasEditedDescriptionRef.current = true;
      setDescription(v);
      if (errors.description) setErrors((prev) => ({ ...prev, description: '' }));
    },
    [currSymbol, errors.description, showAlert]
  );

  const [submitError, setSubmitError] = useState<string | null>(null);

  const resetForm = useCallback(() => {
    setDescription('');
    setAmount('');
    setExpenseDate(toLocalDateString());
    setIsRecurring(false);
    setAiSuggestion(null);
    setMerchantSuggestions([]);
    setDuplicateMatch(null);
    userOverrodeCategory.current = false;
    hasEditedDescriptionRef.current = false;
    setErrors({});
    setSubmitError(null);
  }, []);

  const handleSaveExpense = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const fieldErrors: Record<string, string> = {};

    const cleanDesc = description.trim();
    if (!cleanDesc) {
      fieldErrors.description = 'Description is required.';
    } else if (cleanDesc.length > 255) {
      fieldErrors.description = 'Description cannot exceed 255 characters.';
    }

    const cleanAmount = amount.trim();
    if (!cleanAmount) {
      fieldErrors.amount = 'Amount is required.';
    } else {
      const numAmount = Number.parseFloat(cleanAmount);
      if (Number.isNaN(numAmount) || numAmount <= 0) {
        fieldErrors.amount = 'Please enter a valid positive amount.';
      } else if (numAmount > 100000000) {
        fieldErrors.amount = 'Amount cannot exceed 100,000,000.';
      }
    }

    if (!categoryId) {
      fieldErrors.category = 'Please select a category.';
    }

    if (!expenseDate.trim() || !isValidDateString(expenseDate.trim())) {
      fieldErrors.date = 'Please enter a valid calendar date in YYYY-MM-DD format.';
    }

    if (isRecurring && frequency === 'CUSTOM') {
      const days = Number.parseInt(intervalDays.trim(), 10);
      if (Number.isNaN(days) || days < 1 || days > 365) {
        fieldErrors.intervalDays = 'Custom interval must be between 1 and 365 days.';
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      const firstError = Object.values(fieldErrors)[0];
      setSubmitError(firstError);
      showAlert('Validation Error', firstError);
      return;
    }

    setErrors({});
    setSubmitError(null);
    if (!userId) {
      setSubmitError('User session missing.');
      showAlert('Error', 'User session missing.');
      return;
    }
    setIsSubmitting(true);

    try {
      const numAmount = Number.parseFloat(cleanAmount);

      if (isEditMode && editId) {
        await expenseRepository.update(editId, userId, {
          description: cleanDesc,
          amount: numAmount,
          categoryId: categoryId || undefined,
          expenseDate: expenseDate.trim(),
          isRecurring,
        });

        if (aiSuggestion && aiSuggestion.category) {
          const selectedCatName = categories.find((cat) => cat.id === categoryId)?.name || "";
          const chosenCanonical = toCanonicalCategory(selectedCatName);
          apiRequest("/ml/feedback", {
            method: 'POST',
            body: JSON.stringify({
              transactionId: String(editId),
              text: cleanDesc,
              predictedCategory: aiSuggestion.category,
              correctedCategory: chosenCanonical,
              confidence: Math.min(1.0, Math.max(0.0, aiSuggestion.confidence || 0.95)),
              modelVersion: "production",
            }),
          }).catch(() => {});
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Updated', 'Expense updated successfully.', [
          {
            text: 'OK',
            onPress: () => {
              resetForm();
              onSuccess();
            },
          },
        ]);
      } else {
        const payload: {
          description: string;
          amount: number;
          categoryId: number | null;
          expenseDate: string;
          isRecurring: boolean;
          frequency?: string;
          intervalDays?: number;
        } = {
          description: cleanDesc,
          amount: numAmount,
          categoryId,
          expenseDate: expenseDate.trim(),
          isRecurring,
        };

        if (isRecurring) {
          payload.frequency = frequency;
          if (frequency === 'CUSTOM') {
            payload.intervalDays = Number.parseInt(intervalDays.trim(), 10);
          }
        }

        const savedExpense = isRecurring
          ? ((await expenseRepository.createRecurring(userId, payload as ExpenseRequest)) as { id?: number | string } | null)
          : ((await expenseRepository.create(userId, payload as ExpenseRequest)) as { id?: number | string } | null);

        if (aiSuggestion && aiSuggestion.category && savedExpense?.id) {
          const selectedCatName = categories.find((cat) => cat.id === categoryId)?.name || "";
          const chosenCanonical = toCanonicalCategory(selectedCatName);
          apiRequest("/ml/feedback", {
            method: 'POST',
            body: JSON.stringify({
              transactionId: String(savedExpense.id),
              text: cleanDesc,
              predictedCategory: aiSuggestion.category,
              correctedCategory: chosenCanonical,
              confidence: Math.min(1.0, Math.max(0.0, aiSuggestion.confidence || 0.95)),
              modelVersion: "production",
            }),
          }).catch(() => {});
        }

        notifyTransactionRecorded({
          kind: 'DEBIT',
          amount: numAmount,
          currency: currSymbol,
          label: categories.find((cat) => cat.id === categoryId)?.name ?? 'Expense',
          detail: cleanDesc,
        }).catch(() => {});

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        let saveMessage = 'Transaction recorded successfully.';
        try {
          const rawCached = await AsyncStorage.getItem(`expense_cache_v4_${userId}`);
          const parsed = rawCached
            ? (JSON.parse(rawCached) as { expenses?: { expenseDate?: string; date?: string }[] } | { expenseDate?: string; date?: string }[])
            : [];
          const cachedList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.expenses) ? parsed.expenses : [];
          const existingDates = cachedList.map((e) => e.expenseDate || e.date).filter(Boolean);
          const before = computeLoggingMomentum(existingDates);
          const after = computeLoggingMomentum([...existingDates, expenseDate.trim()]);
          saveMessage = buildSaveCelebrationMessage(after, before.entriesToday === 0 && after.entriesToday > 0);
        } catch {
          // Keep clean fallback message if cache read fails.
        }
        showAlert('Logged!', saveMessage, [
          { text: 'View Dashboard', onPress: onSuccess },
        ]);
        resetForm();
      }
    } catch (e: unknown) {
      const isApiErr = e instanceof ApiError;
      if (isApiErr && e.validationErrors) {
        const mapped: Record<string, string> = {};
        if (e.validationErrors.description) mapped.description = e.validationErrors.description;
        if (e.validationErrors.amount) mapped.amount = e.validationErrors.amount;
        if (e.validationErrors.categoryId || e.validationErrors.category) {
          mapped.category = e.validationErrors.categoryId || e.validationErrors.category;
        }
        if (e.validationErrors.expenseDate || e.validationErrors.date) {
          mapped.date = e.validationErrors.expenseDate || e.validationErrors.date;
        }
        if (e.validationErrors.intervalDays) mapped.intervalDays = e.validationErrors.intervalDays;
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      const msg = isApiErr ? e.message : (e instanceof Error ? e.message : 'Could not save expense transaction.');
      setSubmitError(msg);
      showAlert('Save Error', msg);
    } finally {
      setIsSubmitting(false);
    }
  }, [
    description,
    amount,
    categoryId,
    expenseDate,
    isRecurring,
    frequency,
    intervalDays,
    isEditMode,
    editId,
    userId,
    currSymbol,
    categories,
    aiSuggestion,
    resetForm,
    onSuccess,
    showAlert,
  ]);

  return {
    description,
    setDescription: updateDescription,
    amount,
    setAmount,
    categoryId,
    setCategoryId,
    expenseDate,
    setExpenseDate,
    isRecurring,
    toggleRecurring,
    frequency,
    setFrequency,
    intervalDays,
    setIntervalDays,
    aiSuggestion,
    isAiClassifying,
    merchantSuggestions,
    isMatchingMerchant,
    applyMerchantSuggestion,
    duplicateMatch,
    isCheckingDuplicates,
    userOverrodeCategory,
    isScanningOcr,
    ocrSuccessData,
    setOcrSuccessData,
    showSampleReceipts,
    setShowSampleReceipts,
    focusedField,
    setFocusedField,
    errors,
    setErrors,
    submitError,
    setSubmitError,
    isSubmitting,
    applyReceiptData,
    handlePickReceipt,
    handleTestSampleReceipt,
    handlePasteBankSms,
    handleSmsDetectionInDesc,
    handleSaveExpense,
    resetForm,
  };
}
