package com.example.expensetracker.domain.report.service.statement.excel;


import com.example.expensetracker.domain.report.service.statement.FinancialStatementWorkbookData;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.income.model.Income;
import java.awt.Color;
import java.util.List;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ComparisonOperator;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PatternFormatting;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Component;

/** Writes the transaction and goal ledger sheets in a financial statement workbook. */
@Component
public class FinancialStatementLedgerSheetWriter {

    private static final int[] LEDGER_COLUMN_WIDTHS = {3600, 4200, 6500, 5200, 9000, 4400};

    private final FinancialStatementExcelStyles styles;

    public FinancialStatementLedgerSheetWriter(FinancialStatementExcelStyles styles) {
        this.styles = styles;
    }

    public void write(
            XSSFWorkbook workbook,
            DefaultIndexedColorMap colorMap,
            FinancialStatementWorkbookData data,
            FinancialStatementExcelStyles.RowStyles rowStyles) {
        DataFormat df = workbook.createDataFormat();
        CurrencyFormats.Metadata curr = data.analysis().currency();
        writeIncomesSheet(workbook, colorMap, df, curr, data.incomes(), rowStyles);
        writeExpensesSheet(workbook, colorMap, df, curr, data.expenses(), rowStyles);
        FinancialStatementGoalsSheetWriter.writeGoalsSheet(
                workbook, colorMap, styles, curr, data.savingsGoals(), rowStyles);
    }

    private void writeIncomesSheet(
            XSSFWorkbook workbook,
            DefaultIndexedColorMap colorMap,
            DataFormat df,
            CurrencyFormats.Metadata curr,
            List<Income> incomes,
            FinancialStatementExcelStyles.RowStyles rowStyles) {
        XSSFSheet incSheet = workbook.getSheet("Incomes");
        incSheet.setDisplayGridlines(true);
        incSheet.createFreezePane(0, 1);

        XSSFCellStyle incHeader = styles.createModernHeaderStyle(workbook, colorMap, new Color(4, 120, 87));
        writeHeaderRow(incSheet, incHeader,
                new String[]{"ID", "Date", "Source", "Amount (" + curr.symbol() + ")", "Description", "Recurring"});

        int incRowIdx = 1;
        for (Income inc : incomes) {
            Row row = incSheet.createRow(incRowIdx++);
            row.setHeightInPoints(20);
            boolean isZebra = (incRowIdx % 2 == 0);

            Cell c0 = row.createCell(0);
            c0.setCellValue(inc.getId() != null ? inc.getId() : 0);
            c0.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());

            Cell c1 = row.createCell(1);
            c1.setCellValue(inc.getIncomeDate() != null ? inc.getIncomeDate().toString() : "");
            c1.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());

            Cell c2 = row.createCell(2);
            c2.setCellValue(inc.getSource() != null ? inc.getSource() : "");
            c2.setCellStyle(isZebra ? rowStyles.textZebra() : rowStyles.text());

            Cell amtCell = row.createCell(3);
            amtCell.setCellValue(inc.getAmount() != null ? inc.getAmount().doubleValue() : 0.0);
            amtCell.setCellStyle(isZebra ? rowStyles.currencyZebra() : rowStyles.currency());

            Cell c4 = row.createCell(4);
            c4.setCellValue(inc.getDescription() != null ? inc.getDescription() : "");
            c4.setCellStyle(isZebra ? rowStyles.textZebra() : rowStyles.text());

            Cell c5 = row.createCell(5);
            c5.setCellValue(Boolean.TRUE.equals(inc.getIsRecurring()) ? "YES" : "NO");
            c5.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());
        }

        writeTotalRow(incSheet, incRowIdx, "TOTAL INCOMES (" + curr.symbol() + "):",
                styles.createTotalLabelStyle(workbook, colorMap),
                styles.createTotalValueStyle(workbook, colorMap, df.getFormat(curr.excelFormat())));

        if (incRowIdx > 1) {
            applyConditionalFill(incSheet, ComparisonOperator.EQUAL, "\"YES\"",
                    IndexedColors.LIGHT_GREEN, 1, incRowIdx - 1, 5);
        }
        applyColumnWidths(incSheet, LEDGER_COLUMN_WIDTHS);
    }

    private void writeExpensesSheet(
            XSSFWorkbook workbook,
            DefaultIndexedColorMap colorMap,
            DataFormat df,
            CurrencyFormats.Metadata curr,
            List<Expense> expenses,
            FinancialStatementExcelStyles.RowStyles rowStyles) {
        XSSFSheet expSheet = workbook.getSheet("Expenses");
        expSheet.setDisplayGridlines(true);
        expSheet.createFreezePane(0, 1);

        XSSFCellStyle expHeader = styles.createModernHeaderStyle(workbook, colorMap, new Color(30, 64, 175));
        writeHeaderRow(expSheet, expHeader,
                new String[]{"ID", "Date", "Category", "Amount (" + curr.symbol() + ")", "Description", "Recurring"});

        int expRowIdx = 1;
        for (Expense exp : expenses) {
            Row row = expSheet.createRow(expRowIdx++);
            row.setHeightInPoints(20);
            boolean isZebra = (expRowIdx % 2 == 0);

            Cell c0 = row.createCell(0);
            c0.setCellValue(exp.getId() != null ? exp.getId() : 0);
            c0.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());

            Cell c1 = row.createCell(1);
            c1.setCellValue(exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "");
            c1.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());

            Cell c2 = row.createCell(2);
            c2.setCellValue(exp.getCategory() != null ? exp.getCategory().getName() : "Uncategorized");
            c2.setCellStyle(isZebra ? rowStyles.textZebra() : rowStyles.text());

            Cell amtCell = row.createCell(3);
            amtCell.setCellValue(exp.getAmount() != null ? exp.getAmount().doubleValue() : 0.0);
            amtCell.setCellStyle(isZebra ? rowStyles.currencyZebra() : rowStyles.currency());

            Cell c4 = row.createCell(4);
            c4.setCellValue(exp.getDescription() != null ? exp.getDescription() : "");
            c4.setCellStyle(isZebra ? rowStyles.textZebra() : rowStyles.text());

            Cell c5 = row.createCell(5);
            c5.setCellValue(exp.isRecurring() ? "YES" : "NO");
            c5.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());
        }

        writeTotalRow(expSheet, expRowIdx, "TOTAL EXPENSES (" + curr.symbol() + "):",
                styles.createTotalLabelStyle(workbook, colorMap),
                styles.createTotalValueStyle(workbook, colorMap, df.getFormat(curr.excelFormat())));

        if (expRowIdx > 1) {
            applyConditionalFill(expSheet, ComparisonOperator.GT, styles.currencyAwareHighExpenseThreshold(curr),
                    IndexedColors.CORAL, 1, expRowIdx - 1, 3);
            applyConditionalFill(expSheet, ComparisonOperator.EQUAL, "\"YES\"",
                    IndexedColors.LIGHT_TURQUOISE, 1, expRowIdx - 1, 5);
        }
        applyColumnWidths(expSheet, LEDGER_COLUMN_WIDTHS);
    }

    private static void writeHeaderRow(XSSFSheet sheet, XSSFCellStyle headerStyle, String[] cols) {
        Row headerRow = sheet.createRow(0);
        headerRow.setHeightInPoints(26);
        for (int i = 0; i < cols.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(cols[i]);
            cell.setCellStyle(headerStyle);
        }
    }

    private static void writeTotalRow(
            XSSFSheet sheet, int rowIdx, String label, XSSFCellStyle lblStyle, XSSFCellStyle valStyle) {
        Row totalRow = sheet.createRow(rowIdx);
        totalRow.setHeightInPoints(24);
        Cell totLbl = totalRow.createCell(2);
        totLbl.setCellValue(label);
        totLbl.setCellStyle(lblStyle);

        Cell totVal = totalRow.createCell(3);
        if (rowIdx > 1) {
            totVal.setCellFormula("SUM(D2:D" + rowIdx + ")");
        } else {
            totVal.setCellValue(0.0);
        }
        totVal.setCellStyle(valStyle);
    }

    private static void applyConditionalFill(
            XSSFSheet sheet, byte operator, String formula, IndexedColors color, int firstRow, int lastRow, int col) {
        SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
        ConditionalFormattingRule rule = scf.createConditionalFormattingRule(operator, formula);
        PatternFormatting pf = rule.createPatternFormatting();
        pf.setFillBackgroundColor(color.getIndex());
        pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
        scf.addConditionalFormatting(new CellRangeAddress[]{ new CellRangeAddress(firstRow, lastRow, col, col) }, rule);
    }

    private static void applyColumnWidths(XSSFSheet sheet, int[] widths) {
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i]);
        }
    }
}
