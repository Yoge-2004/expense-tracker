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
import { ApiError } from '../services/api';
import { expenseRepository } from '../services/repositories';
import { ExpenseRequest } from '../types/domain';
import { notifyTransactionRecorded, parseFinancialMessage, formatNotificationAmount } from '../services/notifications';
import { parseReceiptText, scanReceiptWithOcr, SAMPLE_RECEIPTS, ParsedReceipt } from '../services/receiptOcr';
import { AlertButton, AlertType } from '../context/AlertContext';
import { isValidCalendarDate, toLocalDateString } from '../utils/date';
import {
  submitCategoryMlFeedback,
  useExpenseMlAssist,
} from './expense/useExpenseMlAssist';
import {
  buildExpenseSaveMessage,
  mapExpenseValidationErrors,
  validateExpenseFormDraft,
} from './expense/expenseFormValidation';

export interface Category {
  id: number;
  name: string;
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

  const userOverrodeCategory = useRef(false);
  const hasEditedDescriptionRef = useRef(false);

  const updateDescription = useCallback((next: string) => {
    hasEditedDescriptionRef.current = true;
    setDescription(next);
  }, []);

  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrSuccessData, setOcrSuccessData] = useState<ParsedReceipt | null>(null);
  const [showSampleReceipts, setShowSampleReceipts] = useState(false);

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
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

  const {
    aiSuggestion,
    isAiClassifying,
    merchantSuggestions,
    setMerchantSuggestions,
    isMatchingMerchant,
    duplicateMatch,
    isCheckingDuplicates,
    resetMlState,
  } = useExpenseMlAssist({
    userId,
    description,
    amount,
    categories,
    isEditMode,
    userOverrodeCategory,
    hasEditedDescriptionRef,
    onAutoSelectCategory: setCategoryId,
  });

  const applyMerchantSuggestion = useCallback((chosen: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    hasEditedDescriptionRef.current = true;
    setDescription(chosen);
    setMerchantSuggestions([]);
  }, [setMerchantSuggestions]);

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
          if (parsed.isFinancial && parsed.amount && parsed.amount > 0 && parsed.direction === 'DEBIT') {
            setAmount(String(parsed.amount));
            hasEditedDescriptionRef.current = true;
            setDescription(parsed.merchant || 'Bank Debit');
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
      const lower = v.toLowerCase();
      if (
        v.length > 25 &&
        (lower.includes('debited') ||
          lower.includes('spent') ||
          lower.includes('paid') ||
          lower.includes('inr') ||
          lower.includes('rs'))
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

  const resetForm = useCallback(() => {
    setDescription('');
    setAmount('');
    setExpenseDate(toLocalDateString());
    setIsRecurring(false);
    resetMlState();
    userOverrodeCategory.current = false;
    hasEditedDescriptionRef.current = false;
    setErrors({});
    setSubmitError(null);
  }, [resetMlState]);

  const handleSaveExpense = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const fieldErrors = validateExpenseFormDraft({
      description,
      amount,
      categoryId,
      expenseDate,
      isRecurring,
      frequency,
      intervalDays,
    });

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
      const cleanDesc = description.trim();
      const numAmount = Number.parseFloat(amount.trim());

      if (isEditMode && editId) {
        await expenseRepository.update(editId, userId, {
          description: cleanDesc,
          amount: numAmount,
          categoryId: categoryId || undefined,
          expenseDate: expenseDate.trim(),
          isRecurring,
        });

        submitCategoryMlFeedback({
          transactionId: String(editId),
          description: cleanDesc,
          aiSuggestion,
          categories,
          categoryId,
        });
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

        if (savedExpense?.id) {
          submitCategoryMlFeedback({
            transactionId: String(savedExpense.id),
            description: cleanDesc,
            aiSuggestion,
            categories,
            categoryId,
          });
        }

        notifyTransactionRecorded({
          kind: 'DEBIT',
          amount: numAmount,
          currency: currSymbol,
          label: categories.find((cat) => cat.id === categoryId)?.name ?? 'Expense',
          detail: cleanDesc,
        }).catch(() => {});

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const saveMessage = await buildExpenseSaveMessage(userId, expenseDate);
        showAlert('Logged!', saveMessage, [{ text: 'View Dashboard', onPress: onSuccess }]);
        resetForm();
      }
    } catch (e: unknown) {
      const isApiErr = e instanceof ApiError;
      if (isApiErr && e.validationErrors) {
        const mapped = mapExpenseValidationErrors(e.validationErrors);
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
