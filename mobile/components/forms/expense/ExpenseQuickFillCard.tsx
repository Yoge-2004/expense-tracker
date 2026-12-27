/**
 * @file ExpenseQuickFillCard.tsx
 * @description Quick-fill card inside ExpenseFormTab providing Receipt OCR scanning,
 * bank SMS paste ingestion, sample receipt selection, and parsed receipt breakdown chips.
 */

import React, { memo } from 'react';
import { View, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { SampleReceiptsPicker } from '../../capture/SampleReceiptsPicker';
import { ParsedReceipt } from '../../../services/receipts/receiptOcr';
import { ThemeColors, ensureColorContrast, radius } from '../../../constants/theme';

export interface ExpenseQuickFillCardProps {
  colors: ThemeColors;
  currSymbol: string;
  amount: string;
  setAmount: (val: string) => void;
  isScanningOcr: boolean;
  ocrSuccessData: ParsedReceipt | null;
  setOcrSuccessData: (data: ParsedReceipt | null) => void;
  showSampleReceipts: boolean;
  setShowSampleReceipts: (show: boolean) => void;
  handlePickReceipt: () => void;
  handlePasteBankSms: () => void;
  handleTestSampleReceipt: (index: number) => void;
}

/** Quick-fill card for receipt OCR scan, bank SMS paste, and parsed breakdown selection. */
export const ExpenseQuickFillCard = memo(function ExpenseQuickFillCard({
  colors: c,
  currSymbol,
  amount,
  setAmount,
  isScanningOcr,
  ocrSuccessData,
  setOcrSuccessData,
  showSampleReceipts,
  setShowSampleReceipts,
  handlePickReceipt,
  handlePasteBankSms,
  handleTestSampleReceipt,
}: ExpenseQuickFillCardProps) {
  const primaryOnCard = ensureColorContrast(c.primary, c.card, 4.5);
  const successOnCard = ensureColorContrast(c.success, c.card, 4.5);

  return (
    <View
      style={{
        backgroundColor: c.cardTotalBg,
        borderRadius: 18,
        padding: 14,
        gap: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="scan-outline" size={20} color={ensureColorContrast(c.primary, c.cardTotalBg, 4.5)} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: c.text }}>
            Quick fill from bill or SMS
          </Text>
          <Text style={{ fontSize: 12, color: c.textMuted, marginTop: 1 }}>
            Scan a receipt, paste a bank alert, or try a sample.
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handlePickReceipt}
          disabled={isScanningOcr}
          style={{
            flex: 1.15,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 10,
            minHeight: 40,
            borderRadius: radius.pill,
            backgroundColor: c.primary,
            opacity: isScanningOcr ? 0.7 : 1,
          }}
        >
          {isScanningOcr ? (
            <ActivityIndicator size="small" color={c.onPrimary} />
          ) : (
            <>
              <Ionicons name="camera-outline" size={15} color={c.onPrimary} />
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: c.onPrimary }}>
                Scan bill
              </Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handlePasteBankSms}
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 10,
            minHeight: 40,
            borderRadius: radius.pill,
            backgroundColor: c.card,
          }}
        >
          <Ionicons name="clipboard-outline" size={14} color={primaryOnCard} />
          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: primaryOnCard }}>
            Paste SMS
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setShowSampleReceipts(!showSampleReceipts)}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 14,
            paddingVertical: 10,
            minHeight: 40,
            borderRadius: radius.pill,
            backgroundColor: c.card,
          }}
        >
          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text }}>
            Sample
          </Text>
        </TouchableOpacity>
      </View>

      <SampleReceiptsPicker visible={showSampleReceipts} onSelect={handleTestSampleReceipt} colors={c} />

      {ocrSuccessData && (
        <View
          style={{
            marginTop: 2,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: c.border,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 }}>
              <Ionicons name="sparkles" size={13} color={ensureColorContrast(c.success, c.cardTotalBg, 4.5)} />
              <Text numeric numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: ensureColorContrast(c.success, c.cardTotalBg, 4.5), flexShrink: 1 }}>
                {ocrSuccessData.merchant} · {currSymbol}{ocrSuccessData.amount} ({ocrSuccessData.confidence}%)
              </Text>
            </View>
            <TouchableOpacity onPress={() => setOcrSuccessData(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={16} color={c.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {ocrSuccessData.breakdown.grandTotal ? (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setAmount(String(ocrSuccessData.breakdown.grandTotal))}
                style={{
                  backgroundColor: amount === String(ocrSuccessData.breakdown.grandTotal) ? c.primary : c.card,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: radius.pill,
                }}
              >
                <Text
                  numeric
                  style={{
                    fontSize: 11.5,
                    fontWeight: '600',
                    color: amount === String(ocrSuccessData.breakdown.grandTotal) ? c.onPrimary : c.text,
                  }}
                >
                  Total {currSymbol}{ocrSuccessData.breakdown.grandTotal}
                </Text>
              </TouchableOpacity>
            ) : null}

            {ocrSuccessData.breakdown.subtotal ? (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setAmount(String(ocrSuccessData.breakdown.subtotal))}
                style={{
                  backgroundColor: amount === String(ocrSuccessData.breakdown.subtotal) ? c.primary : c.card,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: radius.pill,
                }}
              >
                <Text
                  numeric
                  style={{
                    fontSize: 11.5,
                    fontWeight: '600',
                    color: amount === String(ocrSuccessData.breakdown.subtotal) ? c.onPrimary : c.text,
                  }}
                >
                  Subtotal {currSymbol}{ocrSuccessData.breakdown.subtotal}
                </Text>
              </TouchableOpacity>
            ) : null}

            {ocrSuccessData.breakdown.totalTax ? (
              <View style={{ backgroundColor: c.card, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill }}>
                <Text numeric style={{ fontSize: 11.5, color: c.textMuted }}>
                  Tax {currSymbol}{ocrSuccessData.breakdown.totalTax}
                </Text>
              </View>
            ) : null}

            {ocrSuccessData.breakdown.discount ? (
              <View style={{ backgroundColor: c.card, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill }}>
                <Text numeric style={{ fontSize: 11.5, fontWeight: '600', color: successOnCard }}>
                  Discount -{currSymbol}{ocrSuccessData.breakdown.discount}
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      )}
    </View>
  );
});
