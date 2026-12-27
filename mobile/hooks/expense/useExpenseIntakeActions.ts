/**
 * @module hooks/expense/useExpenseIntakeActions
 * @description Receipt OCR scanning, sample receipt hydration, and Bank SMS clipboard/input
 * auto-detection extracted from {@link ../useExpenseForm} for SRP.
 */
import { useState, useCallback, MutableRefObject } from 'react';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import { parseFinancialMessage, formatNotificationAmount } from '../../services/notifications/alerts/notifications';
import { parseReceiptText, scanReceiptWithOcr, SAMPLE_RECEIPTS, ParsedReceipt } from '../../services/receipts/receiptOcr';
import { AlertButton, AlertType } from '../../context/alert/AlertContext';
import { toLocalDateString } from '../../utils/date';
import type { Category } from '../forms/useExpenseForm';

export interface UseExpenseIntakeActionsOptions {
  description: string;
  currSymbol: string;
  categories: Category[];
  errors: Record<string, string>;
  hasEditedDescriptionRef: MutableRefObject<boolean>;
  setDescription: (val: string) => void;
  setAmount: (val: string) => void;
  setCategoryId: (val: number | null) => void;
  setExpenseDate: (val: string) => void;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

export function useExpenseIntakeActions({
  description,
  currSymbol,
  categories,
  errors,
  hasEditedDescriptionRef,
  setDescription,
  setAmount,
  setCategoryId,
  setExpenseDate,
  setErrors,
  showAlert,
}: UseExpenseIntakeActionsOptions) {
  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrSuccessData, setOcrSuccessData] = useState<ParsedReceipt | null>(null);
  const [showSampleReceipts, setShowSampleReceipts] = useState(false);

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
    [description, categories, currSymbol, hasEditedDescriptionRef, setAmount, setCategoryId, setDescription, setExpenseDate, showAlert]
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
  }, [hasEditedDescriptionRef, setAmount, setDescription, showAlert]);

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
    [currSymbol, errors.description, hasEditedDescriptionRef, setAmount, setDescription, setErrors, setExpenseDate, showAlert]
  );

  return {
    isScanningOcr,
    ocrSuccessData,
    setOcrSuccessData,
    showSampleReceipts,
    setShowSampleReceipts,
    applyReceiptData,
    handlePickReceipt,
    handleTestSampleReceipt,
    handlePasteBankSms,
    handleSmsDetectionInDesc,
  };
}
