package com.example.expensetracker.domain.ai.service.receipt;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Package-private extractor for exact {@link BigDecimal} receipt amounts, itemized taxes,
 * discounts, charges, and grand-total reconciliation used by {@link ReceiptTextParser}.
 */
final class ReceiptAmountExtractor {

    private static final String CURRENCY_SYMBOLS = "[\\s:₹$€£]*+(?:(?:rs\\.?|inr)\\s*+)?";
    // Western (12,345.00), Indian lakh/crore (1,23,456.00), European (1.234,50), space-grouped and plain numbers.
    private static final String AMOUNT_PATTERN =
            "((?:[0-9]{1,3}(?:[,\\s.][0-9]{3})++|[0-9]{1,2}(?:,[0-9]{2}(?=,))++,[0-9]{3}|[0-9]++)(?:[.,][0-9]{1,2})?)";
    // Tax lines often print only the rate ("CGST 9%"); the amount must never be that rate or part of a longer number.
    private static final String TAX_AMOUNT_PATTERN = AMOUNT_PATTERN + "(?![0-9]|[.,][0-9]|\\s*%)";
    private static final String TAX_RATE_PATTERN = "(?:\\s*+(?:@\\s*+)?\\d+(?:\\.\\d+)?%?)?";

    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");
    private static final Pattern SUBTOTAL_REGEX = Pattern.compile(
            "(?:sub\\s*+total|item\\s*+total|sub-total|items?\\s*+value|base\\s*+(?:amount|total)|taxable\\s*+value|gross\\s*+(?:amount|total))" + CURRENCY_SYMBOLS + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern CGST_REGEX = Pattern.compile(
            "(?:cgst|central\\s*+gst)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern SGST_REGEX = Pattern.compile(
            "(?:sgst|state\\s*+gst|utgst)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern IGST_REGEX = Pattern.compile(
            "(?:igst|integrated\\s*+gst)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern VAT_REGEX = Pattern.compile(
            "(?:vat|value\\s*+added\\s*+tax)" + TAX_RATE_PATTERN + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern GEN_TAX_REGEX = Pattern.compile(
            "(?:service\\s*+tax|cess|total\\s*+tax|tax\\s*+amount|\\btax(?:es)?" + TAX_RATE_PATTERN + "|\\bgst" + TAX_RATE_PATTERN + ")" + CURRENCY_SYMBOLS + TAX_AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern DISCOUNT_REGEX = Pattern.compile(
            "(?:discount|coupon|promo|instant\\s*+savings?|less)(?:\\s*+\\([^)]*+\\))?[\\s:₹$€£\\-]*+(?:(?:rs\\.?|inr)\\s*+)?" + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern CHARGES_REGEX = Pattern.compile(
            "(?:delivery(?:\\s*+fee|\\s*+charge)?|packing(?:\\s*+charge)?|service\\s*+charge|tip|gratuity|convenience\\s*+fee)(?:\\s*+\\([^)]*+\\))?[\\s:₹$€£+]*+(?:(?:rs\\.?|inr)\\s*+)?" + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern GRAND_TOTAL_REGEX = Pattern.compile(
            "(?:grand\\s*+total|net\\s*+(?:amount\\s*+)?payable|total\\s*+payable|amount\\s*+payable|invoice\\s*+total|final\\s*+(?:amount|total)|bill\\s*+total|total\\s*+amount|amount\\s*+due|total\\s*+due|total\\s*+paid|paid\\s*+amount)" + CURRENCY_SYMBOLS + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern GENERIC_TOTAL_REGEX = Pattern.compile(
            "(?:^|\\s)total" + CURRENCY_SYMBOLS + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);
    private static final Pattern CURRENCY_PREFIX_REGEX = Pattern.compile(
            "(?:[₹$€£]|\\brs\\.?|\\binr)\\s*+" + AMOUNT_PATTERN, Pattern.CASE_INSENSITIVE);

    private ReceiptAmountExtractor() {}

    record AmountBreakdown(
            BigDecimal subtotal,
            BigDecimal cgst,
            BigDecimal sgst,
            BigDecimal igst,
            BigDecimal vat,
            BigDecimal totalTax,
            BigDecimal discount,
            BigDecimal charges,
            BigDecimal grandTotal,
            BigDecimal amount) {}

    static AmountBreakdown extractAmounts(String[] lines, String fullText) {
        BigDecimal subtotal = null;
        BigDecimal cgst = null;
        BigDecimal sgst = null;
        BigDecimal igst = null;
        BigDecimal vat = null;
        BigDecimal totalTax = null;
        BigDecimal discount = null;
        BigDecimal charges = null;
        BigDecimal grandTotal = null;

        for (String rawLine : lines) {
            String line = rawLine.trim();
            if (line.isEmpty()) continue;
            if (grandTotal == null) grandTotal = extractVal(line, GRAND_TOTAL_REGEX);
            if (subtotal == null) subtotal = extractVal(line, SUBTOTAL_REGEX);
            if (cgst == null) cgst = extractVal(line, CGST_REGEX);
            if (sgst == null) sgst = extractVal(line, SGST_REGEX);
            if (igst == null) igst = extractVal(line, IGST_REGEX);
            if (vat == null) vat = extractVal(line, VAT_REGEX);
            if (totalTax == null) totalTax = extractVal(line, GEN_TAX_REGEX);
            if (discount == null) discount = extractVal(line, DISCOUNT_REGEX);
            if (charges == null) charges = extractVal(line, CHARGES_REGEX);
        }

        BigDecimal itemizedTaxes = zeroIfNull(cgst)
                .add(zeroIfNull(sgst))
                .add(zeroIfNull(igst))
                .add(zeroIfNull(vat));
        if (itemizedTaxes.signum() > 0) {
            totalTax = itemizedTaxes.setScale(2, RoundingMode.HALF_UP);
        }

        if (grandTotal == null) {
            for (int i = lines.length - 1; i >= 0; i--) {
                if (SUBTOTAL_REGEX.matcher(lines[i]).find()) continue;
                BigDecimal val = extractVal(lines[i], GENERIC_TOTAL_REGEX);
                if (val != null) {
                    grandTotal = val;
                    break;
                }
            }
        }

        if (grandTotal == null && subtotal != null && totalTax != null) {
            BigDecimal calc = subtotal.add(totalTax)
                    .add(zeroIfNull(charges))
                    .subtract(zeroIfNull(discount))
                    .setScale(2, RoundingMode.HALF_UP);
            grandTotal = calc.signum() < 0 ? BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP) : calc;
        }

        BigDecimal amount = grandTotal != null ? grandTotal : subtotal;
        if (amount == null) {
            Matcher curMatcher = CURRENCY_PREFIX_REGEX.matcher(fullText);
            BigDecimal maxVal = BigDecimal.ZERO;
            while (curMatcher.find()) {
                BigDecimal val = parseReceiptNumber(curMatcher.group(1));
                if (val != null && val.compareTo(maxVal) > 0) {
                    maxVal = val;
                }
            }
            if (maxVal.signum() > 0) {
                amount = maxVal;
                grandTotal = amount;
            }
        }

        return new AmountBreakdown(subtotal, cgst, sgst, igst, vat, totalTax, discount, charges, grandTotal, amount);
    }

    static BigDecimal parseReceiptNumber(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String compact = WHITESPACE_PATTERN.matcher(raw.trim()).replaceAll("");
        if (compact.isEmpty()) return null;

        int lastComma = compact.lastIndexOf(',');
        int lastDot = compact.lastIndexOf('.');
        String normalized;
        if (lastComma > lastDot) {
            int digitsAfterComma = compact.length() - lastComma - 1;
            if (digitsAfterComma == 1 || digitsAfterComma == 2) {
                String intPart = compact.substring(0, lastComma).replace(".", "").replace(",", "");
                String fracPart = compact.substring(lastComma + 1);
                normalized = intPart + "." + fracPart;
            } else {
                normalized = compact.replace(",", "");
            }
        } else {
            normalized = compact.replace(",", "");
        }
        try {
            BigDecimal value = new BigDecimal(normalized);
            return value.signum() >= 0 ? value : null;
        } catch (NumberFormatException _) {
            return null;
        }
    }

    private static BigDecimal extractVal(String line, Pattern pattern) {
        Matcher m = pattern.matcher(line);
        return m.find() ? parseReceiptNumber(m.group(1)) : null;
    }

    private static BigDecimal zeroIfNull(BigDecimal value) {
        return value != null ? value : BigDecimal.ZERO;
    }
}
