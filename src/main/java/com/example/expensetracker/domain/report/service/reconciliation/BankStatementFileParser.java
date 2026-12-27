package com.example.expensetracker.domain.report.service.reconciliation;

import com.example.expensetracker.common.importing.ImportParsingSupport;
import com.example.expensetracker.infrastructure.exception.ImportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.openxml4j.util.ZipSecureFile;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.springframework.web.multipart.MultipartFile;

/**
 * Package-private parser for CSV and Excel bank statements used by
 * {@link BankStatementReconciliationServiceImpl}.
 */
@Slf4j
final class BankStatementFileParser {

    private static final String[] DATE_HEADERS = {"date", "txndate", "transactiondate", "valuedate", "trandate", "postingdate"};
    private static final String[] NARRATION_HEADERS = {"narration", "description", "remarks", "particulars", "transactiondetails", "details"};
    private static final String[] DEBIT_HEADERS = {"debit", "withdrawal", "withdrawalamt", "withdrawalamount", "dr", "debitamount"};
    private static final String[] CREDIT_HEADERS = {"credit", "deposit", "depositamt", "depositamount", "cr", "creditamount"};
    private static final String[] REF_HEADERS = {"refno", "chqrefno", "chequenumber", "reference", "utr", "txnid", "transactionid", "chequeno", "chqno"};
    private static final String[] AMOUNT_HEADERS = {"amount", "cost", "sum", "txnamount"};
    private static final String[] TYPE_HEADERS = {"type", "drcr", "crdr", "direction"};

    private BankStatementFileParser() {}

    record ParsedStatement(List<StatementRow> rows, int skippedRows) {}

    private record ColumnLayout(
            int dateIdx, int narrIdx, Integer debitIdx, Integer creditIdx,
            Integer refIdx, Integer amtIdx, Integer typeIdx) {}

    private record AmountPair(BigDecimal debit, BigDecimal credit) {}

    static ParsedStatement parseCsvStatement(MultipartFile file, int maxRows) {
        List<StatementRow> list = new ArrayList<>();
        int skippedRows = 0;
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            int lineNum = 0;
            Map<String, Integer> col = null;
            while ((line = ImportParsingSupport.readCsvRecord(reader)) != null) {
                lineNum++;
                if (line.isBlank()) continue;
                Map<String, Integer> candidate = ImportParsingSupport.parseHeader(line);
                if (ImportParsingSupport.findColumn(candidate, DATE_HEADERS) != null
                        && ImportParsingSupport.findColumn(candidate, NARRATION_HEADERS) != null) {
                    col = candidate;
                    break;
                }
            }
            if (col == null) {
                throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
            }
            ColumnLayout layout = resolveColumns(col, true);

            while ((line = ImportParsingSupport.readCsvRecord(reader)) != null) {
                lineNum++;
                if (line.isBlank()) continue;
                if (list.size() >= maxRows) {
                    throw new IllegalArgumentException("Bank statement exceeds maximum supported limit of " + maxRows + " rows");
                }
                try {
                    StatementRow parsed = parseCsvRow(line, layout, lineNum);
                    if (parsed != null) list.add(parsed); else skippedRows++;
                } catch (Exception ex) {
                    skippedRows++;
                    log.debug("Skipped unparseable CSV statement row {}: {}", lineNum, LoggingUtils.sanitize(ex.getMessage()));
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("Failed to parse CSV bank statement: {}", LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to parse CSV bank statement: " + LoggingUtils.sanitize(e.getMessage()), e);
        }
        return new ParsedStatement(list, skippedRows);
    }

    static ParsedStatement parseExcelStatement(MultipartFile file, int maxRows) {
        List<StatementRow> list = new ArrayList<>();
        int skippedRows = 0;
        ZipSecureFile.setMinInflateRatio(0.01d);
        ZipSecureFile.setMaxEntrySize(50L * 1024 * 1024);
        ZipSecureFile.setMaxTextSize(10L * 1024 * 1024);
        try (InputStream in = file.getInputStream();
             Workbook workbook = WorkbookFactory.create(in)) {
            Sheet sheet = workbook.getNumberOfSheets() > 0 ? workbook.getSheetAt(0) : null;
            if (sheet == null || sheet.getPhysicalNumberOfRows() == 0) {
                throw new IllegalArgumentException("The Excel statement sheet is empty");
            }

            int headerRowIdx = -1;
            Map<String, Integer> colMap = new HashMap<>();
            for (int r = 0; r <= Math.min(sheet.getLastRowNum(), 20); r++) {
                Row row = sheet.getRow(r);
                if (row == null || ImportParsingSupport.isRowEmpty(row)) continue;
                Map<String, Integer> candidate = new HashMap<>();
                for (Cell cell : row) {
                    String val = ImportParsingSupport.getCellValueAsString(cell).trim().toLowerCase(Locale.ROOT);
                    if (!val.isBlank()) candidate.put(val, cell.getColumnIndex());
                }
                if (ImportParsingSupport.findColumn(candidate, DATE_HEADERS) != null
                        && ImportParsingSupport.findColumn(candidate, NARRATION_HEADERS) != null) {
                    headerRowIdx = r;
                    colMap = candidate;
                    break;
                }
            }
            if (headerRowIdx == -1) {
                throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
            }
            ColumnLayout layout = resolveColumns(colMap, false);

            for (int r = headerRowIdx + 1; r <= sheet.getLastRowNum(); r++) {
                Row row = sheet.getRow(r);
                if (row == null || ImportParsingSupport.isRowEmpty(row)) continue;
                if (list.size() >= maxRows) {
                    throw new IllegalArgumentException("Bank statement exceeds maximum supported limit of " + maxRows + " rows");
                }
                try {
                    StatementRow parsed = parseExcelRow(row, layout, r + 1);
                    if (parsed != null) list.add(parsed); else skippedRows++;
                } catch (Exception ex) {
                    skippedRows++;
                    log.debug("Skipped unparseable Excel statement row {}: {}", r + 1, LoggingUtils.sanitize(ex.getMessage()));
                }
            }
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            log.error("Failed to parse Excel bank statement: {}", LoggingUtils.sanitize(e.getMessage()));
            throw new ImportException("Failed to parse Excel bank statement: " + LoggingUtils.sanitize(e.getMessage()), e);
        }
        return new ParsedStatement(list, skippedRows);
    }

    private static ColumnLayout resolveColumns(Map<String, Integer> col, boolean requireAmountColumns) {
        Integer dateIdx = ImportParsingSupport.findColumn(col, DATE_HEADERS);
        Integer narrIdx = ImportParsingSupport.findColumn(col, NARRATION_HEADERS);
        if (dateIdx == null || narrIdx == null) {
            throw new IllegalArgumentException("Bank statement must contain Date and Narration/Description headers");
        }
        Integer debitIdx = ImportParsingSupport.findColumn(col, DEBIT_HEADERS);
        Integer creditIdx = ImportParsingSupport.findColumn(col, CREDIT_HEADERS);
        Integer refIdx = ImportParsingSupport.findColumn(col, REF_HEADERS);
        Integer amtIdx = ImportParsingSupport.findColumn(col, AMOUNT_HEADERS);
        Integer typeIdx = ImportParsingSupport.findColumn(col, TYPE_HEADERS);
        if (requireAmountColumns && debitIdx == null && creditIdx == null && amtIdx == null) {
            throw new IllegalArgumentException("Bank statement must contain Debit/Withdrawal or Credit/Deposit columns");
        }
        return new ColumnLayout(dateIdx, narrIdx, debitIdx, creditIdx, refIdx, amtIdx, typeIdx);
    }

    private static StatementRow parseCsvRow(String line, ColumnLayout layout, int lineNum) {
        List<String> parts = ImportParsingSupport.parseCsvLine(line);
        if (parts.size() <= Math.max(layout.dateIdx(), layout.narrIdx())) return null;
        String dateStr = parts.get(layout.dateIdx()).replace("\"", "").trim();
        String narration = parts.get(layout.narrIdx()).replace("\"", "").trim();
        if (dateStr.isEmpty() || narration.isEmpty()) return null;
        LocalDate date = ImportParsingSupport.parseDateString(dateStr);
        BigDecimal debit = positiveCsvAmount(parts, layout.debitIdx());
        BigDecimal credit = positiveCsvAmount(parts, layout.creditIdx());
        if (debit == null && credit == null && layout.amtIdx() != null && layout.amtIdx() < parts.size()) {
            BigDecimal val = ImportParsingSupport.parseAmountString(parts.get(layout.amtIdx()).replace("\"", ""));
            String type = layout.typeIdx() != null && layout.typeIdx() < parts.size()
                    ? parts.get(layout.typeIdx()).trim().toUpperCase(Locale.ROOT) : "";
            AmountPair pair = classifySingleAmount(val, type);
            debit = pair.debit();
            credit = pair.credit();
        }
        String ref = (layout.refIdx() != null && layout.refIdx() < parts.size())
                ? parts.get(layout.refIdx()).replace("\"", "").trim() : null;
        return (debit != null || credit != null) ? new StatementRow(date, narration, debit, credit, ref, lineNum) : null;
    }

    private static StatementRow parseExcelRow(Row row, ColumnLayout layout, int rowNum) {
        LocalDate date = ImportParsingSupport.parseDateCell(row.getCell(layout.dateIdx()));
        String narration = ImportParsingSupport.getCellValueAsString(row.getCell(layout.narrIdx())).trim();
        if (date == null || narration.isBlank()) return null;
        BigDecimal debit = layout.debitIdx() != null ? ImportParsingSupport.parseCellAmount(row.getCell(layout.debitIdx())) : null;
        BigDecimal credit = layout.creditIdx() != null ? ImportParsingSupport.parseCellAmount(row.getCell(layout.creditIdx())) : null;
        if (debit != null && debit.signum() <= 0) debit = null;
        if (credit != null && credit.signum() <= 0) credit = null;
        if (debit == null && credit == null && layout.amtIdx() != null) {
            BigDecimal amt = ImportParsingSupport.parseCellAmount(row.getCell(layout.amtIdx()));
            String type = layout.typeIdx() != null
                    ? ImportParsingSupport.getCellValueAsString(row.getCell(layout.typeIdx())).toUpperCase(Locale.ROOT) : "";
            AmountPair pair = classifySingleAmount(amt, type);
            debit = pair.debit();
            credit = pair.credit();
        }
        String ref = layout.refIdx() != null ? ImportParsingSupport.getCellValueAsString(row.getCell(layout.refIdx())).trim() : null;
        return (debit != null || credit != null) ? new StatementRow(date, narration, debit, credit, ref, rowNum) : null;
    }

    private static BigDecimal positiveCsvAmount(List<String> parts, Integer idx) {
        if (idx == null || idx >= parts.size()) return null;
        BigDecimal val = ImportParsingSupport.parseAmountString(parts.get(idx).replace("\"", ""));
        return (val != null && val.signum() > 0) ? val : null;
    }

    private static AmountPair classifySingleAmount(BigDecimal val, String type) {
        if (val == null || val.signum() == 0) return new AmountPair(null, null);
        if (type.contains("CR") || type.contains("DEPOSIT") || type.contains("INCOME")) return new AmountPair(null, val.abs());
        if (type.contains("DR") || type.contains("DEBIT") || type.contains("WITHDRAWAL") || val.signum() < 0) return new AmountPair(val.abs(), null);
        return new AmountPair(val, null);
    }
}
