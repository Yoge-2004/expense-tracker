package com.example.expensetracker.common.importing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedReader;
import java.io.StringReader;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("ImportParsingSupport")
class ImportParsingSupportTest {

    @Test
    @DisplayName("parseAmountString handles US commas, European decimal commas, and accounting parentheses")
    void parsesLocaleAwareAndAccountingAmounts() {
        assertEquals(new BigDecimal("1234.56"), ImportParsingSupport.parseAmountString("$1,234.56"));
        assertEquals(new BigDecimal("12.50"), ImportParsingSupport.parseAmountString("€12,50"));
        assertEquals(new BigDecimal("1234.50"), ImportParsingSupport.parseAmountString("1.234,50"));
        assertEquals(new BigDecimal("-45.00"), ImportParsingSupport.parseAmountString("(45.00)"));
        assertEquals(new BigDecimal("1250"), ImportParsingSupport.parseAmountString("1,250"));
        assertNull(ImportParsingSupport.parseAmountString("   "));
        assertThrows(IllegalArgumentException.class, () -> ImportParsingSupport.parseAmountString("12--34"));
    }

    @Test
    @DisplayName("parseDateString rejects blank/null and parses English month abbreviations deterministically")
    void parsesDatesDeterministically() {
        assertThrows(IllegalArgumentException.class, () -> ImportParsingSupport.parseDateString(null));
        assertThrows(IllegalArgumentException.class, () -> ImportParsingSupport.parseDateString("  "));
        assertEquals(LocalDate.of(2026, 1, 15), ImportParsingSupport.parseDateString("15-Jan-2026"));
        assertEquals(LocalDate.of(2026, 12, 21), ImportParsingSupport.parseDateString("2026-12-21"));
    }

    @Test
    @DisplayName("readCsvRecord bounds unclosed multiline quotes to prevent memory exhaustion")
    void boundsUnclosedQuotedCsvRecords() {
        String hugeLine = "\"" + "A".repeat(40_000) + "\n" + "B".repeat(40_000);
        BufferedReader reader = new BufferedReader(new StringReader(hugeLine));
        assertThrows(IllegalArgumentException.class, () -> ImportParsingSupport.readCsvRecord(reader));
    }

    @Test
    @DisplayName("isRowEmpty and findColumn handle null inputs safely")
    void handlesNullHelpersSafely() {
        assertTrue(ImportParsingSupport.isRowEmpty(null));
        assertNull(ImportParsingSupport.findColumn(null, "date"));
    }
}
