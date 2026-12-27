package com.example.expensetracker.domain.report.service.statement.excel;

import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.goal.model.SavingsGoal;
import java.awt.Color;
import java.math.BigDecimal;
import java.util.List;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ComparisonOperator;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.PatternFormatting;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Package-private writer for the Savings Goals sheet in a financial statement workbook
 * (SRP extraction from {@link FinancialStatementLedgerSheetWriter}).
 */
final class FinancialStatementGoalsSheetWriter {

    private static final int[] GOAL_COLUMN_WIDTHS = {3600, 7500, 6200, 6200, 4600, 5000, 5200};

    private FinancialStatementGoalsSheetWriter() {}

    static void writeGoalsSheet(
            XSSFWorkbook workbook,
            DefaultIndexedColorMap colorMap,
            FinancialStatementExcelStyles styles,
            CurrencyFormats.Metadata curr,
            List<SavingsGoal> savingsGoals,
            FinancialStatementExcelStyles.RowStyles rowStyles) {
        XSSFSheet goalSheet = workbook.getSheet("Savings Goals");
        goalSheet.setDisplayGridlines(true);
        goalSheet.createFreezePane(0, 1);

        XSSFCellStyle goalHeader = styles.createModernHeaderStyle(workbook, colorMap, new Color(109, 40, 217));
        Row goalHeaderRow = goalSheet.createRow(0);
        goalHeaderRow.setHeightInPoints(26);
        String[] goalCols = {
                "ID", "Goal Name", "Target Amount (" + curr.symbol() + ")",
                "Current Amount (" + curr.symbol() + ")", "Progress %", "Target Date", "Status"
        };
        for (int i = 0; i < goalCols.length; i++) {
            Cell cell = goalHeaderRow.createCell(i);
            cell.setCellValue(goalCols[i]);
            cell.setCellStyle(goalHeader);
        }

        int goalRowIdx = 1;
        for (SavingsGoal g : savingsGoals) {
            Row row = goalSheet.createRow(goalRowIdx++);
            row.setHeightInPoints(20);
            boolean isZebra = (goalRowIdx % 2 == 0);

            Cell c0 = row.createCell(0);
            c0.setCellValue(g.getId() != null ? g.getId() : 0);
            c0.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());

            Cell c1 = row.createCell(1);
            c1.setCellValue(g.getName() != null ? g.getName() : "");
            c1.setCellStyle(isZebra ? rowStyles.textZebra() : rowStyles.text());

            Cell targetCell = row.createCell(2);
            targetCell.setCellValue(g.getTargetAmount() != null ? g.getTargetAmount().doubleValue() : 0.0);
            targetCell.setCellStyle(isZebra ? rowStyles.currencyZebra() : rowStyles.currency());

            Cell curCell = row.createCell(3);
            curCell.setCellValue(g.getCurrentAmount() != null ? g.getCurrentAmount().doubleValue() : 0.0);
            curCell.setCellStyle(isZebra ? rowStyles.currencyZebra() : rowStyles.currency());

            Cell pctCell = row.createCell(4);
            pctCell.setCellFormula("IF(C" + goalRowIdx + ">0, D" + goalRowIdx + "/C" + goalRowIdx + ", 0)");
            pctCell.setCellStyle(isZebra ? rowStyles.percentageZebra() : rowStyles.percentage());

            Cell c5 = row.createCell(5);
            c5.setCellValue(g.getTargetDate() != null ? g.getTargetDate().toString() : "No deadline");
            c5.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());

            double currentRatio = (g.getTargetAmount() != null
                    && g.getTargetAmount().compareTo(BigDecimal.ZERO) > 0 && g.getCurrentAmount() != null)
                    ? g.getCurrentAmount().doubleValue() / g.getTargetAmount().doubleValue() : 0.0;
            Cell c6 = row.createCell(6);
            c6.setCellValue(currentRatio >= 1.0 ? "ACHIEVED \uD83C\uDF89" : "IN PROGRESS");
            c6.setCellStyle(isZebra ? rowStyles.centeredZebra() : rowStyles.centered());
        }

        if (goalRowIdx > 1) {
            SheetConditionalFormatting scf = goalSheet.getSheetConditionalFormatting();
            ConditionalFormattingRule rule = scf.createConditionalFormattingRule(ComparisonOperator.GE, "1.0");
            PatternFormatting pf = rule.createPatternFormatting();
            pf.setFillBackgroundColor(IndexedColors.LIGHT_GREEN.getIndex());
            pf.setFillPattern(PatternFormatting.SOLID_FOREGROUND);
            scf.addConditionalFormatting(
                    new CellRangeAddress[]{ new CellRangeAddress(1, goalRowIdx - 1, 4, 4) }, rule);
        }
        for (int i = 0; i < GOAL_COLUMN_WIDTHS.length; i++) {
            goalSheet.setColumnWidth(i, GOAL_COLUMN_WIDTHS[i]);
        }
    }
}
