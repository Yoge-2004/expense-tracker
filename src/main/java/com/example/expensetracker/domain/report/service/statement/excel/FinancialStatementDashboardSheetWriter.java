package com.example.expensetracker.domain.report.service.statement.excel;


import com.example.expensetracker.domain.report.service.statement.FinancialStatementAnalysis;
import com.example.expensetracker.domain.report.service.statement.FinancialStatementWorkbookData;
import com.example.expensetracker.common.format.CurrencyFormats;
import java.awt.Color;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Objects;
import org.apache.poi.ss.usermodel.DataFormat;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Orchestrates rendering of the executive dashboard sheet and its charts from precomputed
 * report data by delegating section layout to focused package-private sheet writers.
 */
@Component
public class FinancialStatementDashboardSheetWriter {

    private static final Logger log = LoggerFactory.getLogger(FinancialStatementDashboardSheetWriter.class);

    private final FinancialStatementExcelStyles styles;
    private final Clock clock;
    private final DashboardHeaderAndKpiWriter headerAndKpiWriter;
    private final DashboardAllocationAndParetoWriter allocationAndParetoWriter;
    private final DashboardCashFlowAndTimelineWriter cashFlowAndTimelineWriter;

    public FinancialStatementDashboardSheetWriter(FinancialStatementExcelStyles styles, Clock clock) {
        this.styles = Objects.requireNonNull(styles, "FinancialStatementExcelStyles must not be null");
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
        this.headerAndKpiWriter = new DashboardHeaderAndKpiWriter(this.styles);
        this.allocationAndParetoWriter = new DashboardAllocationAndParetoWriter();
        this.cashFlowAndTimelineWriter = new DashboardCashFlowAndTimelineWriter();
    }

    public void write(XSSFWorkbook workbook, DefaultIndexedColorMap colorMap, XSSFSheet dashSheet,
                      FinancialStatementWorkbookData data, FinancialStatementExcelStyles.RowStyles rowStyles) {
        Objects.requireNonNull(workbook, "XSSFWorkbook must not be null");
        Objects.requireNonNull(colorMap, "DefaultIndexedColorMap must not be null");
        Objects.requireNonNull(dashSheet, "XSSFSheet must not be null");
        Objects.requireNonNull(data, "FinancialStatementWorkbookData must not be null");
        Objects.requireNonNull(rowStyles, "RowStyles must not be null");
        FinancialStatementAnalysis analysis = Objects.requireNonNull(data.analysis(), "FinancialStatementAnalysis must not be null");

        CurrencyFormats.Metadata curr = analysis.currency();
        LocalDate today = LocalDate.now(clock);
        DataFormat df = workbook.createDataFormat();
        short kpiCurFormat = df.getFormat(curr.excelFormat());
        short kpiPctFormat = df.getFormat("0.0%");

        SheetStyles ctx = new SheetStyles(
                FinancialStatementSheetCells.createCanvasStyle(workbook, colorMap),
                FinancialStatementSheetCells.createBannerStyle(
                        workbook, colorMap, FinancialStatementExcelStyles.PBI_DARK_SLATE, Color.WHITE, 11, HorizontalAlignment.LEFT),
                styles.createModernHeaderStyle(workbook, colorMap, FinancialStatementExcelStyles.PBI_NAVY_HERO),
                styles.createTotalLabelStyle(workbook, colorMap),
                styles.createTotalValueStyle(workbook, colorMap, kpiCurFormat),
                styles.createTotalValueStyle(workbook, colorMap, kpiPctFormat),
                rowStyles
        );

        headerAndKpiWriter.configureLayout(dashSheet);
        headerAndKpiWriter.writeBanner(workbook, colorMap, dashSheet, data.user(), curr, today, ctx.canvas());
        headerAndKpiWriter.writePrimaryKpiRibbon(workbook, colorMap, dashSheet, data, analysis, kpiCurFormat, kpiPctFormat, ctx.canvas());
        headerAndKpiWriter.writeSecondaryKpiRibbon(workbook, colorMap, dashSheet, analysis, curr, ctx.canvas());
        headerAndKpiWriter.writeChartCanvas(dashSheet, ctx.canvas());

        int bmTotRowIdx = allocationAndParetoWriter.writeAllocationSection(dashSheet, analysis, curr, ctx);
        RowRange catRange = allocationAndParetoWriter.writeCategoryParetoSection(dashSheet, analysis, curr, bmTotRowIdx + 2, ctx);
        RowRange cfRange = cashFlowAndTimelineWriter.writeCashFlowSection(dashSheet, data, analysis, curr, catRange.totalRow() + 2, ctx);
        RowRange timeRange = cashFlowAndTimelineWriter.writeTimelineSection(dashSheet, analysis, curr, today, cfRange.totalRow() + 2, ctx);
        headerAndKpiWriter.writePrescriptionsSection(workbook, colorMap, dashSheet, analysis.recommendations(), timeRange.totalRow() + 2, ctx);

        FinancialStatementDashboardCharts.writeCharts(
                dashSheet, curr, cfRange.startRow(), cfRange.endRow(),
                catRange.startRow(), catRange.endRow(), timeRange.startRow(), timeRange.endRow());
        FinancialStatementDashboardCharts.applyConditionalFormatting(
                dashSheet, curr, styles, catRange.startRow(), catRange.endRow(),
                timeRange.startRow(), timeRange.endRow());

        workbook.setSelectedTab(0);
        log.debug("Rendered executive dashboard sheet currency={} categories={} dailyPoints={}",
                curr.code(), analysis.categories().sortedTotals().size(), analysis.cashFlow().dailyTotals().size());
    }

    static String safeExcelText(String raw) {
        return FinancialStatementSheetCells.safeExcelText(raw);
    }

    record RowRange(int startRow, int endRow, int totalRow) {}

    record SheetStyles(
            XSSFCellStyle canvas,
            XSSFCellStyle sectionBanner,
            XSSFCellStyle tableHeader,
            XSSFCellStyle totLbl,
            XSSFCellStyle totCur,
            XSSFCellStyle totPct,
            FinancialStatementExcelStyles.RowStyles rows
    ) {
        XSSFCellStyle text(boolean zebra) { return zebra ? rows.textZebra() : rows.text(); }
        XSSFCellStyle center(boolean zebra) { return zebra ? rows.centeredZebra() : rows.centered(); }
        XSSFCellStyle currency(boolean zebra) { return zebra ? rows.currencyZebra() : rows.currency(); }
        XSSFCellStyle pct(boolean zebra) { return zebra ? rows.percentageZebra() : rows.percentage(); }
    }
}
