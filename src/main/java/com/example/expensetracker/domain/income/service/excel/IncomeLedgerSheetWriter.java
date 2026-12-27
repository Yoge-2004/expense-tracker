package com.example.expensetracker.domain.income.service.excel;

import com.example.expensetracker.common.export.ExcelExportSupport;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.income.mapper.IncomeRules;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.income.model.IncomeKind;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ComparisonOperator;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PatternFormatting;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;

import java.math.BigDecimal;
import java.util.List;

/** Writes the {@code Incomes} ledger sheet with kind styling, SUMIF totals, AutoFilter, and conditional formatting. */
final class IncomeLedgerSheetWriter {

    int write(XSSFSheet sheet, IncomeExcelStylePalette styles, List<Income> incomes, CurrencyFormats.Metadata curr) {
        Row headerRow = sheet.createRow(0);
        headerRow.setHeightInPoints(26);
        String[] headers = {
                "ID", "Date", "Source", "Kind", "Amount (" + curr.symbol() + ")", "Description", "Recurring"
        };
        for (int i = 0; i < headers.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(headers[i]);
            cell.setCellStyle(styles.ledgerHeader);
        }

        int rowIdx = 1;
        boolean hasCustody = false;
        for (Income inc : incomes) {
            Row row = sheet.createRow(rowIdx++);
            row.setHeightInPoints(21);
            boolean isZebra = (rowIdx % 2 == 0);
            IncomeKind kind = IncomeRules.effectiveKind(inc);
            String kindLabel = classifyKindLabel(kind);
            if (kind == IncomeKind.CUSTODY) {
                hasCustody = true;
            }

            XSSFCellStyle leftStyle = resolveRowStyle(kind, isZebra, styles.leftRow, styles.leftZeb,
                    styles.custodyLeft, styles.reimbLeft);
            XSSFCellStyle ctrStyle = resolveRowStyle(kind, isZebra, styles.ctrRow, styles.ctrZeb,
                    styles.custodyCtr, styles.reimbCtr);
            XSSFCellStyle curStyle = resolveRowStyle(kind, isZebra, styles.curRow, styles.curZeb,
                    styles.custodyCur, styles.reimbCur);

            Cell c0 = row.createCell(0);
            c0.setCellValue(inc.getId() != null ? inc.getId() : 0);
            c0.setCellStyle(ctrStyle);

            Cell c1 = row.createCell(1);
            c1.setCellValue(inc.getIncomeDate() != null ? inc.getIncomeDate().toString() : "");
            c1.setCellStyle(ctrStyle);

            Cell c2 = row.createCell(2);
            c2.setCellValue(safeSourceName(inc));
            c2.setCellStyle(leftStyle);

            Cell c3 = row.createCell(3);
            c3.setCellValue(kindLabel);
            c3.setCellStyle(ctrStyle);

            Cell c4 = row.createCell(4);
            BigDecimal amt = inc.getAmount() != null ? inc.getAmount() : BigDecimal.ZERO;
            c4.setCellValue(amt.doubleValue());
            c4.setCellStyle(curStyle);

            Cell c5 = row.createCell(5);
            c5.setCellValue(ExcelExportSupport.safeExcelText(inc.getDescription()));
            c5.setCellStyle(leftStyle);

            Cell c6 = row.createCell(6);
            c6.setCellValue(Boolean.TRUE.equals(inc.getIsRecurring()) ? "YES" : "NO");
            c6.setCellStyle(ctrStyle);
        }

        int lastDataRow = rowIdx;
        Row totalRow = sheet.createRow(rowIdx++);
        totalRow.setHeightInPoints(24);
        for (int i = 0; i <= 6; i++) {
            totalRow.createCell(i).setCellStyle(styles.totalLabel);
        }

        Cell totalLabel = totalRow.createCell(3);
        totalLabel.setCellValue("TOTAL EARNED (" + curr.symbol() + "):");
        totalLabel.setCellStyle(styles.totalLabel);

        Cell totalVal = totalRow.createCell(4);
        if (lastDataRow > 1) {
            totalVal.setCellFormula("SUMIF(D2:D" + lastDataRow + ",\"EARNED\",E2:E" + lastDataRow + ")");
        } else {
            totalVal.setCellValue(0.0);
        }
        totalVal.setCellStyle(styles.totalVal);

        if (hasCustody && lastDataRow > 1) {
            Row custodyRow = sheet.createRow(rowIdx);
            custodyRow.setHeightInPoints(22);
            Cell custLabel = custodyRow.createCell(3);
            custLabel.setCellValue("CUSTODY EXCLUDED (" + curr.symbol() + "):");
            custLabel.setCellStyle(styles.custodyTotalLabel);

            Cell custVal = custodyRow.createCell(4);
            custVal.setCellFormula("SUMIF(D2:D" + lastDataRow + ",\"CUSTODY\",E2:E" + lastDataRow + ")");
            custVal.setCellStyle(styles.custodyTotalVal);
        }

        if (lastDataRow > 1) {
            sheet.setAutoFilter(new CellRangeAddress(0, lastDataRow - 1, 0, 6));
            SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
            ConditionalFormattingRule recurringRule =
                    scf.createConditionalFormattingRule(ComparisonOperator.EQUAL, "\"YES\"");
            PatternFormatting pf = recurringRule.createPatternFormatting();
            pf.setFillBackgroundColor(IndexedColors.LIGHT_GREEN.getIndex());
            pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
            scf.addConditionalFormatting(
                    new CellRangeAddress[]{new CellRangeAddress(1, lastDataRow - 1, 6, 6)}, recurringRule);
        }

        int[] columnWidths = {10, 14, 28, 16, 20, 48, 13};
        for (int i = 0; i < columnWidths.length; i++) {
            sheet.setColumnWidth(i, columnWidths[i] * 256);
        }
        return lastDataRow;
    }

    static String safeSourceName(Income inc) {
        String raw = (inc.getSource() != null && !inc.getSource().isBlank())
                ? inc.getSource().trim() : "General Inflow";
        return ExcelExportSupport.safeExcelText(raw);
    }

    private static String classifyKindLabel(IncomeKind kind) {
        return switch (kind) {
            case CUSTODY -> "CUSTODY";
            case REIMBURSEMENT -> "REIMBURSEMENT";
            case SALARY, OTHER -> "EARNED";
        };
    }

    private static XSSFCellStyle resolveRowStyle(IncomeKind kind, boolean isZebra,
                                                 XSSFCellStyle normal, XSSFCellStyle zebra,
                                                 XSSFCellStyle custody, XSSFCellStyle reimb) {
        if (kind == IncomeKind.CUSTODY) {
            return custody;
        }
        if (kind == IncomeKind.REIMBURSEMENT) {
            return reimb;
        }
        return isZebra ? zebra : normal;
    }
}
