package com.example.expensetracker.domain.ai.service.receipt;


import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ReceiptTextParser")
class ReceiptTextParserTest {

    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-12-21T00:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("parses European decimal comma amounts without 100x inflation")
    void parsesEuropeanDecimalComma() {
        assertEquals(new BigDecimal("12.50"), ReceiptTextParser.parseReceiptNumber("12,50"));
        assertEquals(new BigDecimal("1234.50"), ReceiptTextParser.parseReceiptNumber("1.234,50"));
        assertEquals(new BigDecimal("1234.50"), ReceiptTextParser.parseReceiptNumber("1,234.50"));
        assertEquals(new BigDecimal("1250"), ReceiptTextParser.parseReceiptNumber("1,250"));
        assertNull(ReceiptTextParser.parseReceiptNumber("   "));

        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        Map<String, Object> parsed = parser.parseReceiptText("""
                CAFE PARIS
                Grand Total: €12,50
                """);
        assertEquals(12.50, (Double) parsed.get("amount"), 0.001);
        assertEquals("2026-12-21", parsed.get("date"));
    }

    @Test
    @DisplayName("rejects calendar-invalid dates and falls back to injected Clock")
    void rejectsCalendarInvalidDates() {
        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        Map<String, Object> parsed = parser.parseReceiptText("""
                LOCAL BAKERY
                Date: 31 Feb 2026
                Invalid: 2026-04-31
                Grand Total: $10.00
                """);
        assertEquals("2026-12-21", parsed.get("date"));
    }

    @Test
    @DisplayName("reconciles subtotal, itemized GST, charges, and discount using exact BigDecimal clamped >= 0")
    void reconcilesWithBigDecimalClampedNonNegative() {
        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        Map<String, Object> parsed = parser.parseReceiptText("""
                SPICE KITCHEN
                Date: 15 Mar 2026
                Sub Total: Rs. 100.00
                CGST @ 2.5%: Rs. 2.50
                SGST @ 2.5%: Rs. 2.50
                Delivery Fee: Rs. 20.00
                Discount: Rs. 15.00
                """);
        assertEquals(110.00, (Double) parsed.get("amount"), 0.001);
        assertEquals("2026-03-15", parsed.get("date"));

        @SuppressWarnings("unchecked")
        Map<String, Object> breakdown = (Map<String, Object>) parsed.get("breakdown");
        assertEquals(5.00, (Double) breakdown.get("totalTax"), 0.001);

        Map<String, Object> overDiscounted = parser.parseReceiptText("""
                PROMO STORE
                Sub Total: $10.00
                Tax: $1.00
                Discount: $50.00
                """);
        assertEquals(0.0, (Double) overDiscounted.get("amount"), 0.001);
    }

    @Test
    @DisplayName("handles blank input and caps extracted line items")
    void handlesBlankAndCapsLineItems() {
        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        assertTrue(parser.parseReceiptText("   ").isEmpty());

        StringBuilder huge = new StringBuilder("MEGA MART\n");
        for (int i = 0; i < 250; i++) {
            huge.append("Item Number ").append(i).append("   $1.50\n");
        }
        Map<String, Object> parsed = parser.parseReceiptText(huge.toString());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = (List<Map<String, Object>>) parsed.get("items");
        assertNotNull(items);
        assertEquals(200, items.size());
    }

    @Test
    @DisplayName("reads Indian lakh/crore and European grouped totals in full")
    void readsGroupedTotalsInFull() {
        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        assertEquals(123456.00, (Double) parser.parseReceiptText("""
                APOLLO HOSPITAL
                Grand Total Rs. 1,23,456.00
                """).get("amount"), 0.001);
        assertEquals(12345678.00, (Double) parser.parseReceiptText("""
                BUILDER
                Grand Total Rs 1,23,45,678.00
                """).get("amount"), 0.001);
        assertEquals(100000.00, (Double) parser.parseReceiptText("""
                SHOWROOM
                Total: 1,00,000
                """).get("amount"), 0.001);
        assertEquals(1234567.89, (Double) parser.parseReceiptText("""
                SHOP
                Total 1.234.567,89
                """).get("amount"), 0.001);
        assertEquals(12345.00, (Double) parser.parseReceiptText("""
                SHOP
                Grand Total Rs. 12,345.00
                """).get("amount"), 0.001);
    }

    @Test
    @DisplayName("never mistakes a printed tax rate for a tax amount")
    void ignoresTaxRatesWithoutAmounts() {
        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        Map<String, Object> ratesOnly = parser.parseReceiptText("""
                FOO TRADERS
                Sub Total 100.00
                CGST 9%
                SGST 9.5%
                """);
        assertEquals(100.00, (Double) ratesOnly.get("amount"), 0.001);
        @SuppressWarnings("unchecked")
        Map<String, Object> breakdown = (Map<String, Object>) ratesOnly.get("breakdown");
        assertTrue(breakdown == null || breakdown.get("totalTax") == null);

        Map<String, Object> withAmounts = parser.parseReceiptText("""
                FOO TRADERS
                Sub Total 200.00
                CGST 9.5% 19.00
                SGST 9.5% 19.00
                Grand Total 238.00
                """);
        assertEquals(238.00, (Double) withAmounts.get("amount"), 0.001);
        @SuppressWarnings("unchecked")
        Map<String, Object> amountBreakdown = (Map<String, Object>) withAmounts.get("breakdown");
        assertEquals(38.00, (Double) amountBreakdown.get("totalTax"), 0.001);
    }

    @Test
    @DisplayName("equal keyword matches resolve to the first listed category")
    void categoryTiesAreDeterministic() {
        ReceiptTextParser parser = new ReceiptTextParser(null, FIXED_CLOCK);
        Map<String, Object> parsed = parser.parseReceiptText("""
                JOE'S PIZZA STORE NO 12
                Coca-Cola 2 x 40.00
                Total 120.00
                """);
        assertEquals("Food & Dining", parsed.get("category"));
    }
}
