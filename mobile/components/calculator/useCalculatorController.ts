/**
 * @module components/calculator/useCalculatorController
 * @description State, arithmetic, split, FX conversion, and event subscription hook for `FloatingCalculator`.
 */

import { useCallback, useEffect, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { getCurrencySymbol, getExchangeRate } from '../../services/currency';
import { OPEN_CALCULATOR_EVENT } from '../../utils/calculatorEvents';
import { formatReadout, safeMath } from './calculatorEngine';

/** Encapsulates calculator state, arithmetic operations, live FX conversion, and Add Expense handoff. */
export function useCalculatorController(currency: string, pulseReadout: () => void) {
  const router = useRouter();

  const [isOpen, setIsOpen] = useState(false);
  const [currentVal, setCurrentVal] = useState('0');
  const [prevVal, setPrevVal] = useState<string | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [exprStr, setExprStr] = useState('');
  const [isNewNum, setIsNewNum] = useState(true);
  const [splitCount, setSplitCount] = useState(1);
  const [showFx, setShowFx] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [fxFrom, setFxFrom] = useState<string>('USD');
  const [fxTo, setFxTo] = useState<string>(currency || 'INR');

  const handleDigit = useCallback((d: string) => {
    if (splitCount > 1) setSplitCount(1);
    if (isNewNum || currentVal === '0' || currentVal === 'Error') {
      setCurrentVal(d);
      setIsNewNum(false);
    } else if (currentVal.length < 13) {
      setCurrentVal((prev) => prev + d);
    }
  }, [currentVal, isNewNum, splitCount]);

  const handleDecimal = useCallback(() => {
    if (splitCount > 1) setSplitCount(1);
    if (isNewNum || currentVal === 'Error') {
      setCurrentVal('0.');
      setIsNewNum(false);
    } else if (!currentVal.includes('.')) {
      setCurrentVal((prev) => prev + '.');
    }
  }, [currentVal, isNewNum, splitCount]);

  const handleOperator = useCallback((op: string) => {
    if (splitCount > 1) setSplitCount(1);
    if (operator && !isNewNum) {
      const res = safeMath(prevVal || '0', currentVal, operator);
      setCurrentVal(res);
      setPrevVal(res);
      setExprStr(`${formatReadout(res)} ${op}`);
    } else {
      setPrevVal(currentVal);
      setExprStr(`${formatReadout(currentVal)} ${op}`);
    }
    setOperator(op);
    setIsNewNum(true);
  }, [currentVal, prevVal, operator, isNewNum, splitCount]);

  const handleEquals = useCallback(() => {
    if (splitCount > 1) return;
    if (operator && prevVal !== null) {
      const res = safeMath(prevVal, currentVal, operator);
      setExprStr(`${formatReadout(prevVal)} ${operator} ${formatReadout(currentVal)} =`);
      setCurrentVal(res);
      setPrevVal(null);
      setOperator(null);
      setIsNewNum(true);
      pulseReadout();
    }
  }, [operator, prevVal, currentVal, splitCount, pulseReadout]);

  const handleClear = useCallback(() => {
    setCurrentVal('0');
    setPrevVal(null);
    setOperator(null);
    setExprStr('');
    setIsNewNum(true);
    setSplitCount(1);
  }, []);

  const handleBackspace = useCallback(() => {
    if (splitCount > 1) { setSplitCount(1); return; }
    if (isNewNum || currentVal === 'Error') { setCurrentVal('0'); return; }
    setCurrentVal((prev) => (prev.length > 1 ? prev.slice(0, -1) : '0'));
  }, [currentVal, isNewNum, splitCount]);

  const handleNegate = useCallback(() => {
    if (currentVal !== '0' && currentVal !== 'Error') {
      setCurrentVal((prev) => (prev.startsWith('-') ? prev.slice(1) : '-' + prev));
    }
  }, [currentVal]);

  const handlePercent = useCallback(() => {
    const num = Number.parseFloat(currentVal);
    if (!Number.isNaN(num)) {
      setCurrentVal(String(Number((num / 100).toPrecision(12))));
      setIsNewNum(true);
      pulseReadout();
    }
  }, [currentVal, pulseReadout]);

  const handleConvertCurrency = useCallback(async (fromCode: string, toCode?: string) => {
    const num = Number.parseFloat(currentVal);
    if (Number.isNaN(num) || num === 0) return;
    const targetCurr = toCode || fxTo || currency || 'INR';
    setIsConverting(true);
    try {
      const rate = await getExchangeRate(fromCode, targetCurr);
      const converted = Math.round((num * rate + Number.EPSILON) * 100) / 100;
      const targetSymbol = getCurrencySymbol(targetCurr);
      const rateStr = rate < 0.01 ? rate.toFixed(4) : (rate < 1 ? rate.toFixed(3) : rate.toFixed(2));
      setExprStr(`${formatReadout(String(num))} ${fromCode} · 1 = ${targetSymbol}${rateStr}`);
      setCurrentVal(String(converted));
      setIsNewNum(true);
      pulseReadout();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      console.warn('Currency conversion failed:', e);
    } finally {
      setIsConverting(false);
    }
  }, [currentVal, fxTo, currency, pulseReadout]);

  const handleInsertAmount = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    let finalAmount = currentVal;
    if (splitCount > 1 && !Number.isNaN(Number.parseFloat(currentVal))) {
      finalAmount = String(Math.round(((Number.parseFloat(currentVal) / splitCount) + Number.EPSILON) * 100) / 100);
    }
    setIsOpen(false);
    router.push({ pathname: '/(tabs)/add-expense', params: { amount: finalAmount } });
  }, [currentVal, splitCount, router]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(OPEN_CALCULATOR_EVENT, () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setIsOpen(true);
    });
    return () => sub.remove();
  }, []);

  const displayRaw = splitCount > 1 && !Number.isNaN(Number.parseFloat(currentVal))
    ? String(Math.round(((Number.parseFloat(currentVal) / splitCount) + Number.EPSILON) * 100) / 100)
    : currentVal;
  const displayExpr = splitCount > 1
    ? `${formatReadout(currentVal)} ÷ ${splitCount} people`
    : operator && prevVal !== null
      ? `${formatReadout(prevVal)} ${operator} ${isNewNum ? '' : formatReadout(currentVal)}`
      : exprStr || ' ';

  return {
    isOpen, setIsOpen, splitCount, setSplitCount,
    showFx, setShowFx, isConverting, fxFrom, setFxFrom, fxTo, setFxTo,
    displayVal: formatReadout(displayRaw), displayExpr,
    opActive: (op: string) => operator === op && isNewNum,
    handleDigit, handleDecimal, handleOperator, handleEquals,
    handleClear, handleBackspace, handleNegate, handlePercent,
    handleConvertCurrency, handleInsertAmount,
  };
}
