package com.example.expensetracker.common.export;

import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ExcelExportSupportTest {

    @Test
    void safeExcelTextEscapesFormulasIncludingLeadingWhitespace() {
        assertEquals("", ExcelExportSupport.safeExcelText(null));
        assertEquals("", ExcelExportSupport.safeExcelText(""));
        assertEquals("'=SUM(A1:A5)", ExcelExportSupport.safeExcelText("=SUM(A1:A5)"));
        assertEquals("'  =HYPERLINK(\"http://evil\")", ExcelExportSupport.safeExcelText("  =HYPERLINK(\"http://evil\")"));
        assertEquals("'+cmd", ExcelExportSupport.safeExcelText("+cmd"));
        assertEquals("'-1+1", ExcelExportSupport.safeExcelText("-1+1"));
        assertEquals("'@SUM(A1)", ExcelExportSupport.safeExcelText("@SUM(A1)"));
    }

    @Test
    void safeExcelTextStripsBidiAndControlCharactersAndCapsLength() {
        String dirty = "Coffee\u202E\u0007\nShop\tReceipt";
        assertEquals("Coffee Shop Receipt", ExcelExportSupport.safeExcelText(dirty));

        String huge = "a".repeat(ExcelExportSupport.MAX_CELL_TEXT_LENGTH + 500);
        String capped = ExcelExportSupport.safeExcelText(huge);
        assertEquals(ExcelExportSupport.MAX_CELL_TEXT_LENGTH + 3, capped.length());
        assertTrue(capped.endsWith("..."));
    }

    @Test
    void configureLandscapePrintSetsFitAndLandscape() throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook()) {
            XSSFSheet sheet = wb.createSheet("Summary");
            ExcelExportSupport.configureLandscapePrint(sheet, true);
            assertTrue(sheet.getFitToPage());
            assertTrue(sheet.getPrintSetup().getLandscape());
            assertEquals((short) 1, sheet.getPrintSetup().getFitWidth());
            assertEquals((short) 1, sheet.getPrintSetup().getFitHeight());
        }
    }
}
