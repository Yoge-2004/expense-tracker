package com.example.expensetracker.domain.report.service.executive.excel;


import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Threshold-coloring, currency-format, font-caching, and tab-styling tests for {@link ExecutiveExcelWorkbookStyles}.
 */
class ExecutiveExcelWorkbookStylesTest {

    @Test
    void positiveNetAndHighSavingsRateUseEmeraldPaletteAndCacheFonts() throws IOException {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            ExecutiveExcelWorkbookStyles styles =
                    new ExecutiveExcelWorkbookStyles(wb, "₹", new BigDecimal("2500.00"), 0.25);

            assertEquals("ECFDF5", styles.kpiNetVal.getFillForegroundXSSFColor().getARGBHex().substring(2));
            assertEquals("ECFDF5", styles.kpiSavingsVal.getFillForegroundXSSFColor().getARGBHex().substring(2));
            assertEquals(BorderStyle.DOUBLE, styles.totalMoney.getBorderBottom());
            assertTrue(styles.dataMoney.getDataFormatString().contains("₹"));

            // Font cache must deduplicate shared (fg, bold, size) combinations across 22 cell styles
            assertTrue(wb.getNumberOfFonts() < 15,
                    "Expected cached fonts to stay compact, got " + wb.getNumberOfFonts());
        }
    }

    @Test
    void negativeNetAndMidOrZeroSavingsRateSwitchToAlertPalettes() throws IOException {
        try (XSSFWorkbook wbMid = new XSSFWorkbook(); XSSFWorkbook wbLow = new XSSFWorkbook()) {
            ExecutiveExcelWorkbookStyles midStyles =
                    new ExecutiveExcelWorkbookStyles(wbMid, "$", new BigDecimal("-100.00"), 0.12);
            assertEquals("FEF2F2", midStyles.kpiNetVal.getFillForegroundXSSFColor().getARGBHex().substring(2));
            assertEquals("FFFBEB", midStyles.kpiSavingsVal.getFillForegroundXSSFColor().getARGBHex().substring(2));

            ExecutiveExcelWorkbookStyles lowStyles =
                    new ExecutiveExcelWorkbookStyles(wbLow, "€", BigDecimal.ZERO, 0.0);
            assertEquals("ECFDF5", lowStyles.kpiNetVal.getFillForegroundXSSFColor().getARGBHex().substring(2));
            assertEquals("FEF2F2", lowStyles.kpiSavingsVal.getFillForegroundXSSFColor().getARGBHex().substring(2));

            XSSFSheet sheet = wbLow.createSheet("Summary");
            lowStyles.setTab(sheet, "0F1E36");
            assertNotNull(sheet.getTabColor());
            assertEquals("0F1E36", sheet.getTabColor().getARGBHex().substring(2));
        }
    }
}
