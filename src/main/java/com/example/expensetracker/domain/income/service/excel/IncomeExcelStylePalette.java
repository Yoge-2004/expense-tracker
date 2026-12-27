package com.example.expensetracker.domain.income.service.excel;

import java.awt.Color;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

/**
 * Reusable Apache POI cell-style palette for {@link IncomeExcelReportGenerator}.
 *
 * <p>Defines palette colors and assembled workbook styles, delegating cell-style construction
 * to {@link IncomeExcelStyleFactory} (SRP).</p>
 */
final class IncomeExcelStylePalette {

    private static final Color OBSIDIAN = new Color(15, 23, 42);
    private static final Color NAVY_SLATE = new Color(30, 41, 59);
    private static final Color EMERALD = new Color(16, 185, 129);
    private static final Color EMERALD_DARK = new Color(4, 120, 87);
    private static final Color GOLD = new Color(199, 154, 62);
    private static final Color AMBER_DARK = new Color(180, 83, 9);
    private static final Color AMBER_SOFT = new Color(254, 243, 199);
    private static final Color INDIGO = new Color(79, 70, 229);
    private static final Color INDIGO_SOFT = new Color(238, 242, 255);
    private static final Color PETROL = new Color(30, 58, 95);
    private static final Color TEXT_DARK = new Color(15, 23, 42);
    private static final Color TEXT_MUTED = new Color(100, 116, 139);
    private static final Color SURFACE_ALT = new Color(248, 250, 252);
    private static final Color SURFACE_TOTAL = new Color(241, 245, 249);
    private static final Color BORDER_LIGHT = new Color(226, 232, 240);

    final XSSFCellStyle heroTitle;
    final XSSFCellStyle heroSubtitle;
    final XSSFCellStyle heroAccentBar;
    final XSSFCellStyle ledgerHeader;
    final XSSFCellStyle slateHeader;
    final XSSFCellStyle kpiLblEmerald;
    final XSSFCellStyle kpiLblAmber;
    final XSSFCellStyle kpiLblIndigo;
    final XSSFCellStyle kpiLblSlate;
    final XSSFCellStyle kpiValCur;
    final XSSFCellStyle kpiValPct;
    final XSSFCellStyle kpiValInt;
    final XSSFCellStyle leftRow;
    final XSSFCellStyle leftZeb;
    final XSSFCellStyle ctrRow;
    final XSSFCellStyle ctrZeb;
    final XSSFCellStyle curRow;
    final XSSFCellStyle curZeb;
    final XSSFCellStyle pctRow;
    final XSSFCellStyle pctZeb;
    final XSSFCellStyle custodyLeft;
    final XSSFCellStyle custodyCtr;
    final XSSFCellStyle custodyCur;
    final XSSFCellStyle reimbLeft;
    final XSSFCellStyle reimbCtr;
    final XSSFCellStyle reimbCur;
    final XSSFCellStyle totalLabel;
    final XSSFCellStyle totalVal;
    final XSSFCellStyle custodyTotalLabel;
    final XSSFCellStyle custodyTotalVal;

    IncomeExcelStylePalette(XSSFWorkbook wb, DefaultIndexedColorMap cm, String curFmt) {
        DataFormat df = wb.createDataFormat();
        short curFmtIdx = df.getFormat(curFmt);
        short pctFmtIdx = df.getFormat("0.0%");
        short intFmtIdx = df.getFormat("#,##0");

        this.heroTitle = IncomeExcelStyleFactory.createBannerStyle(wb, cm, OBSIDIAN, Color.WHITE, 14, true);
        this.heroSubtitle = IncomeExcelStyleFactory.createBannerStyle(wb, cm, OBSIDIAN, new Color(203, 213, 225), 9, false);
        this.heroAccentBar = IncomeExcelStyleFactory.createSolidFill(wb, cm, EMERALD);
        this.ledgerHeader = IncomeExcelStyleFactory.createHeaderStyle(wb, cm, OBSIDIAN, EMERALD);
        this.slateHeader = IncomeExcelStyleFactory.createHeaderStyle(wb, cm, NAVY_SLATE, GOLD);

        this.kpiLblEmerald = IncomeExcelStyleFactory.createKpiLabelStyle(wb, cm, EMERALD_DARK, SURFACE_ALT, BORDER_LIGHT);
        this.kpiLblAmber = IncomeExcelStyleFactory.createKpiLabelStyle(wb, cm, AMBER_DARK, SURFACE_ALT, BORDER_LIGHT);
        this.kpiLblIndigo = IncomeExcelStyleFactory.createKpiLabelStyle(wb, cm, INDIGO, SURFACE_ALT, BORDER_LIGHT);
        this.kpiLblSlate = IncomeExcelStyleFactory.createKpiLabelStyle(wb, cm, PETROL, SURFACE_ALT, BORDER_LIGHT);

        this.kpiValCur = IncomeExcelStyleFactory.createKpiValueStyle(wb, cm, curFmtIdx, OBSIDIAN, SURFACE_ALT, BORDER_LIGHT);
        this.kpiValPct = IncomeExcelStyleFactory.createKpiValueStyle(wb, cm, pctFmtIdx, OBSIDIAN, SURFACE_ALT, BORDER_LIGHT);
        this.kpiValInt = IncomeExcelStyleFactory.createKpiValueStyle(wb, cm, intFmtIdx, OBSIDIAN, SURFACE_ALT, BORDER_LIGHT);

        this.leftRow = IncomeExcelStyleFactory.createDataStyle(wb, cm, Color.WHITE, TEXT_DARK, null, HorizontalAlignment.LEFT, BORDER_LIGHT);
        this.leftZeb = IncomeExcelStyleFactory.createDataStyle(wb, cm, SURFACE_ALT, TEXT_DARK, null, HorizontalAlignment.LEFT, BORDER_LIGHT);
        this.ctrRow = IncomeExcelStyleFactory.createDataStyle(wb, cm, Color.WHITE, TEXT_DARK, null, HorizontalAlignment.CENTER, BORDER_LIGHT);
        this.ctrZeb = IncomeExcelStyleFactory.createDataStyle(wb, cm, SURFACE_ALT, TEXT_DARK, null, HorizontalAlignment.CENTER, BORDER_LIGHT);
        this.curRow = IncomeExcelStyleFactory.createDataStyle(wb, cm, Color.WHITE, TEXT_DARK, curFmtIdx, HorizontalAlignment.RIGHT, BORDER_LIGHT);
        this.curZeb = IncomeExcelStyleFactory.createDataStyle(wb, cm, SURFACE_ALT, TEXT_DARK, curFmtIdx, HorizontalAlignment.RIGHT, BORDER_LIGHT);
        this.pctRow = IncomeExcelStyleFactory.createDataStyle(wb, cm, Color.WHITE, TEXT_MUTED, pctFmtIdx, HorizontalAlignment.RIGHT, BORDER_LIGHT);
        this.pctZeb = IncomeExcelStyleFactory.createDataStyle(wb, cm, SURFACE_ALT, TEXT_MUTED, pctFmtIdx, HorizontalAlignment.RIGHT, BORDER_LIGHT);

        this.custodyLeft = IncomeExcelStyleFactory.createDataStyle(wb, cm, AMBER_SOFT, AMBER_DARK, null, HorizontalAlignment.LEFT, BORDER_LIGHT);
        this.custodyCtr = IncomeExcelStyleFactory.createDataStyle(wb, cm, AMBER_SOFT, AMBER_DARK, null, HorizontalAlignment.CENTER, BORDER_LIGHT);
        this.custodyCur = IncomeExcelStyleFactory.createDataStyle(wb, cm, AMBER_SOFT, AMBER_DARK, curFmtIdx, HorizontalAlignment.RIGHT, BORDER_LIGHT);

        this.reimbLeft = IncomeExcelStyleFactory.createDataStyle(wb, cm, INDIGO_SOFT, INDIGO, null, HorizontalAlignment.LEFT, BORDER_LIGHT);
        this.reimbCtr = IncomeExcelStyleFactory.createDataStyle(wb, cm, INDIGO_SOFT, INDIGO, null, HorizontalAlignment.CENTER, BORDER_LIGHT);
        this.reimbCur = IncomeExcelStyleFactory.createDataStyle(wb, cm, INDIGO_SOFT, INDIGO, curFmtIdx, HorizontalAlignment.RIGHT, BORDER_LIGHT);

        this.totalLabel = IncomeExcelStyleFactory.createTotalStyle(wb, cm, SURFACE_TOTAL, TEXT_DARK, null, HorizontalAlignment.RIGHT, OBSIDIAN, BORDER_LIGHT);
        this.totalVal = IncomeExcelStyleFactory.createTotalStyle(wb, cm, SURFACE_TOTAL, EMERALD_DARK, curFmtIdx, HorizontalAlignment.RIGHT, OBSIDIAN, BORDER_LIGHT);
        this.custodyTotalLabel = IncomeExcelStyleFactory.createTotalStyle(wb, cm, AMBER_SOFT, AMBER_DARK, null, HorizontalAlignment.RIGHT, OBSIDIAN, BORDER_LIGHT);
        this.custodyTotalVal = IncomeExcelStyleFactory.createTotalStyle(wb, cm, AMBER_SOFT, AMBER_DARK, curFmtIdx, HorizontalAlignment.RIGHT, OBSIDIAN, BORDER_LIGHT);
    }
}
