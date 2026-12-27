package com.example.expensetracker.domain.report.service.reconciliation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.expensetracker.infrastructure.exception.ImportException;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

/**
 * Adversarial unit tests for {@link BankStatementFileParser} covering CSV/Excel layouts,
 * amount classification, row limits, skipped rows, and malformed inputs.
 */
class BankStatementFileParserTest {

    @Test
    void parseCsvStatementParsesDebitCreditSkipsInvalidRowsAndIgnoresMetadataLines() {
        String csv = "\nAccount Summary\n"
                + "Date,Narration,Debit,Credit,RefNo\n"
                + "2026-12-01,\"Coffee Shop\",250.50,,UTR001\n"
                + "2026-12-02,Monthly Salary,,50000.00,SAL002\n"
                + "2026-12-03,Zero Amount,0,0,ZERO\n"
                + "2026-12-04,Negative Debit,-10,,NEG\n"
                + "2026-12-05,,100,,NODESC\n"
                + "2026-12-06\n"
                + "bad-date,Broken Row,100,,BAD\n";
        var file = new MockMultipartFile("file", "stmt.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));

        var parsed = BankStatementFileParser.parseCsvStatement(file, 10);

        assertEquals(2, parsed.rows().size());
        assertEquals(5, parsed.skippedRows());
        var first = parsed.rows().get(0);
        assertEquals(LocalDate.of(2026, 12, 1), first.date());
        assertEquals("Coffee Shop", first.narration());
        assertEquals(0, new BigDecimal("250.50").compareTo(first.debit()));
        assertNull(first.credit());
        assertEquals("UTR001", first.reference());
        var second = parsed.rows().get(1);
        assertNull(second.debit());
        assertEquals(0, new BigDecimal("50000.00").compareTo(second.credit()));
        assertEquals("SAL002", second.reference());
    }

    @Test
    void parseCsvStatementClassifiesSingleAmountAndTypeVariants() {
        String csv = "TxnDate,Description,Amount,DrCr\n"
                + "2026-12-01,Bonus,1000,CR\n"
                + "2026-12-02,Cashback,200,DEPOSIT\n"
                + "2026-12-03,Dividend,300,INCOME\n"
                + "2026-12-04,Fuel,450,DR\n"
                + "2026-12-05,Rent,-15000,\n"
                + "2026-12-06,Groceries,750,\n"
                + "2026-12-07,Zero,0,CR\n";
        var file = new MockMultipartFile("file", "single.csv", "text/csv", csv.getBytes(StandardCharsets.UTF_8));

        var parsed = BankStatementFileParser.parseCsvStatement(file, 20);

        assertEquals(6, parsed.rows().size());
        assertEquals(1, parsed.skippedRows());
        assertEquals(0, new BigDecimal("1000").compareTo(parsed.rows().get(0).credit()));
        assertEquals(0, new BigDecimal("200").compareTo(parsed.rows().get(1).credit()));
        assertEquals(0, new BigDecimal("300").compareTo(parsed.rows().get(2).credit()));
        assertEquals(0, new BigDecimal("450").compareTo(parsed.rows().get(3).debit()));
        assertEquals(0, new BigDecimal("15000").compareTo(parsed.rows().get(4).debit()));
        assertEquals(0, new BigDecimal("750").compareTo(parsed.rows().get(5).debit()));
    }

    @Test
    void parseCsvStatementRejectsMissingHeadersMissingAmountsAndExceedingMaxRows() {
        var noHeaders = new MockMultipartFile("file", "a.csv", "text/csv", "Foo,Bar\n1,2\n".getBytes(StandardCharsets.UTF_8));
        assertThrows(IllegalArgumentException.class, () -> BankStatementFileParser.parseCsvStatement(noHeaders, 10));

        var noAmountCols = new MockMultipartFile("file", "b.csv", "text/csv",
                "Date,Narration\n2026-12-01,Test\n".getBytes(StandardCharsets.UTF_8));
        assertThrows(IllegalArgumentException.class, () -> BankStatementFileParser.parseCsvStatement(noAmountCols, 10));

        String overLimit = "Date,Narration,Debit\n2026-12-01,One,10\n2026-12-02,Two,20\n";
        var tooMany = new MockMultipartFile("file", "c.csv", "text/csv", overLimit.getBytes(StandardCharsets.UTF_8));
        IllegalArgumentException ex = assertThrows(
                IllegalArgumentException.class, () -> BankStatementFileParser.parseCsvStatement(tooMany, 1));
        assertTrue(ex.getMessage().contains("1 rows"));
    }

    @Test
    void parseExcelStatementParsesValidRowsAndSkipsZeroOrBlankEntries() throws Exception {
        byte[] bytes;
        try (var wb = new XSSFWorkbook(); var out = new ByteArrayOutputStream()) {
            var sheet = wb.createSheet("Stmt");
            sheet.createRow(0).createCell(0).setCellValue("Account Statement Header");
            var header = sheet.createRow(1);
            header.createCell(0).setCellValue("Date");
            header.createCell(1).setCellValue("Description");
            header.createCell(2).setCellValue("Debit");
            header.createCell(3).setCellValue("Credit");
            header.createCell(4).setCellValue("Reference");

            var r1 = sheet.createRow(2);
            r1.createCell(0).setCellValue("2026-12-10");
            r1.createCell(1).setCellValue("Metro Card");
            r1.createCell(2).setCellValue(150.0);
            r1.createCell(4).setCellValue("MTR123");

            var r2 = sheet.createRow(3);
            r2.createCell(0).setCellValue("2026-12-11");
            r2.createCell(1).setCellValue("Refund");
            r2.createCell(3).setCellValue(300.0);

            var r3 = sheet.createRow(4);
            r3.createCell(0).setCellValue("2026-12-12");
            r3.createCell(1).setCellValue("Zero");
            r3.createCell(2).setCellValue(0.0);

            wb.write(out);
            bytes = out.toByteArray();
        }
        var file = new MockMultipartFile("file", "stmt.xlsx",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes);

        var parsed = BankStatementFileParser.parseExcelStatement(file, 10);

        assertEquals(2, parsed.rows().size());
        assertEquals(1, parsed.skippedRows());
        assertEquals("Metro Card", parsed.rows().get(0).narration());
        assertEquals("MTR123", parsed.rows().get(0).reference());
        assertEquals(0, new BigDecimal("300.0").compareTo(parsed.rows().get(1).credit()));
    }

    @Test
    void parseExcelStatementRejectsEmptySheetMissingHeadersAndCorruptFile() throws Exception {
        byte[] emptyBytes;
        try (var wb = new XSSFWorkbook(); var out = new ByteArrayOutputStream()) {
            wb.createSheet("Empty");
            wb.write(out);
            emptyBytes = out.toByteArray();
        }
        var emptyFile = new MockMultipartFile("file", "empty.xlsx", "application/octet-stream", emptyBytes);
        assertThrows(IllegalArgumentException.class, () -> BankStatementFileParser.parseExcelStatement(emptyFile, 10));

        byte[] noHdrBytes;
        try (var wb = new XSSFWorkbook(); var out = new ByteArrayOutputStream()) {
            var r = wb.createSheet("Bad").createRow(0);
            r.createCell(0).setCellValue("Alpha");
            r.createCell(1).setCellValue("Beta");
            wb.write(out);
            noHdrBytes = out.toByteArray();
        }
        var noHdrFile = new MockMultipartFile("file", "bad.xlsx", "application/octet-stream", noHdrBytes);
        assertThrows(IllegalArgumentException.class, () -> BankStatementFileParser.parseExcelStatement(noHdrFile, 10));

        var corrupt = new MockMultipartFile("file", "corrupt.xlsx", "application/octet-stream", "not-a-zip".getBytes(StandardCharsets.UTF_8));
        assertThrows(ImportException.class, () -> BankStatementFileParser.parseExcelStatement(corrupt, 10));
    }
}
