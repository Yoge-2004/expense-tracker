package com.example.expensetracker.domain.report.service.statement.excel;

import static com.example.expensetracker.domain.report.service.statement.excel.FinancialStatementExcelStyles.PBI_BORDER_SLATE;
import static com.example.expensetracker.domain.report.service.statement.excel.FinancialStatementExcelStyles.PBI_CARD_BG;
import static com.example.expensetracker.domain.report.service.statement.excel.FinancialStatementExcelStyles.PBI_TEXT_DARK;
import static com.example.expensetracker.domain.report.service.statement.excel.FinancialStatementExcelStyles.PBI_TEXT_MUTED;

import java.awt.Color;
import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFont;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Package-private Power-BI style KPI card renderer extracted from
 * {@link FinancialStatementExcelStyles}.
 */
final class FinancialStatementKpiCardRenderer {

    private FinancialStatementKpiCardRenderer() {}

    static void createPowerBiKpiCard(
            XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet sheet,
            int labelRowIdx, int valRowIdx, int subRowIdx, int startCol, int endCol,
            String label, String formulaOrVal, Color accentColor,
            short dataFormat, String subtext) {
        XSSFColor accentXssf = new XSSFColor(accentColor, colorMap);
        XSSFColor cardBgXssf = new XSSFColor(PBI_CARD_BG, colorMap);
        XSSFColor borderXssf = new XSSFColor(PBI_BORDER_SLATE, colorMap);

        for (int r = labelRowIdx; r <= subRowIdx; r++) {
            if (sheet.getRow(r) == null) {
                sheet.createRow(r);
            }
        }

        XSSFFont lblFont = workbook.createFont();
        lblFont.setFontName("Segoe UI");
        lblFont.setFontHeightInPoints((short) 9);
        lblFont.setBold(true);
        lblFont.setColor(accentXssf);

        XSSFFont valFont = workbook.createFont();
        valFont.setFontName("Segoe UI");
        valFont.setFontHeightInPoints((short) 16);
        valFont.setBold(true);
        valFont.setColor(new XSSFColor(PBI_TEXT_DARK, colorMap));

        XSSFFont subFont = workbook.createFont();
        subFont.setFontName("Segoe UI");
        subFont.setFontHeightInPoints((short) 8);
        subFont.setItalic(true);
        subFont.setColor(new XSSFColor(PBI_TEXT_MUTED, colorMap));

        for (int r = labelRowIdx; r <= subRowIdx; r++) {
            Row row = sheet.getRow(r);
            for (int c = startCol; c <= endCol; c++) {
                Cell cell = row.getCell(c);
                if (cell == null) {
                    cell = row.createCell(c);
                }
                XSSFCellStyle cellStyle = workbook.createCellStyle();
                cellStyle.setFillForegroundColor(cardBgXssf);
                cellStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
                cellStyle.setAlignment(HorizontalAlignment.CENTER);
                cellStyle.setVerticalAlignment(VerticalAlignment.CENTER);

                if (r == labelRowIdx) {
                    cellStyle.setFont(lblFont);
                } else if (r == valRowIdx) {
                    cellStyle.setFont(valFont);
                    if (dataFormat > 0) {
                        cellStyle.setDataFormat(dataFormat);
                    }
                } else {
                    cellStyle.setFont(subFont);
                }

                if (c == startCol) {
                    cellStyle.setBorderLeft(BorderStyle.THIN);
                    cellStyle.setLeftBorderColor(borderXssf);
                }
                if (c == endCol) {
                    cellStyle.setBorderRight(BorderStyle.THIN);
                    cellStyle.setRightBorderColor(borderXssf);
                }
                if (r == labelRowIdx) {
                    cellStyle.setBorderTop(BorderStyle.MEDIUM);
                    cellStyle.setTopBorderColor(accentXssf);
                }
                if (r == subRowIdx) {
                    cellStyle.setBorderBottom(BorderStyle.THIN);
                    cellStyle.setBottomBorderColor(borderXssf);
                }
                cell.setCellStyle(cellStyle);
            }
        }

        sheet.getRow(labelRowIdx).getCell(startCol).setCellValue(label);
        Cell valCell = sheet.getRow(valRowIdx).getCell(startCol);
        if (formulaOrVal == null || formulaOrVal.isBlank()) {
            valCell.setCellValue("");
        } else if (formulaOrVal.matches("^[+-]?[0-9]+(\\.[0-9]+)?$")) {
            valCell.setCellValue(Double.parseDouble(formulaOrVal));
        } else if (formulaOrVal.startsWith("=")) {
            valCell.setCellFormula(formulaOrVal.substring(1));
        } else if (startsWithCellRefOrFunction(formulaOrVal)) {
            valCell.setCellFormula(formulaOrVal);
        } else {
            valCell.setCellValue(formulaOrVal);
        }
        sheet.getRow(subRowIdx).getCell(startCol).setCellValue(subtext);

        sheet.addMergedRegion(new CellRangeAddress(labelRowIdx, labelRowIdx, startCol, endCol));
        sheet.addMergedRegion(new CellRangeAddress(valRowIdx, valRowIdx, startCol, endCol));
        sheet.addMergedRegion(new CellRangeAddress(subRowIdx, subRowIdx, startCol, endCol));
    }

    private static boolean startsWithCellRefOrFunction(String value) {
        int i = 0;
        int len = value.length();
        if (i < len && value.charAt(i) == '$') {
            i++;
        }
        int alphaStart = i;
        while (i < len && value.charAt(i) >= 'A' && value.charAt(i) <= 'Z') {
            i++;
        }
        if (i == alphaStart) {
            return false;
        }
        if (alphaStart == 0 && i < len && value.charAt(i) == '(') {
            return value.lastIndexOf(')') > i + 1;
        }
        if (i < len && value.charAt(i) == '$') {
            i++;
        }
        return i < len && value.charAt(i) >= '0' && value.charAt(i) <= '9';
    }
}
