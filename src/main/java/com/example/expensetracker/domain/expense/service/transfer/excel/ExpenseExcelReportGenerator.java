package com.example.expensetracker.domain.expense.service.transfer.excel;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.export.ExcelExportSupport;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.expense.model.Expense;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.ConditionalFormattingRule;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.SheetConditionalFormatting;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import static com.example.expensetracker.domain.expense.service.transfer.excel.ExpenseExcelSummarySheetBuilder.EMERALD_ACCENT;
import static com.example.expensetracker.domain.expense.service.transfer.excel.ExpenseExcelSummarySheetBuilder.GOLD_ACCENT;
import static com.example.expensetracker.domain.expense.service.transfer.excel.ExpenseExcelSummarySheetBuilder.PETROL_ACCENT;

/**
 * Executive 3-Sheet Apache POI Excel Workbook Generator for Expense Transactions:
 *  1) Executive Summary — Balanced 10-column (A:J) Obsidian-Gold Hero Banner, 5 even 2-column
 *     Live-Formula KPI Cards, Category SUMIF/COUNTIF Breakdown, and 2 grid-aligned XDDF Charts.
 *  2) Expenses — Frozen-header, AutoFiltered, soft-zebra Ledger with pastel data bars,
 *     subtle emerald recurring badges, landscape print fit, and live SUM footer.
 *  3) Import Template — Clean re-import template with sample rows.
 */
@Slf4j
@Component
public class ExpenseExcelReportGenerator implements CurrencyAwareDocumentExporter<User, List<Expense>> {

    private static final Color PASTEL_BAR = new Color(191, 219, 254); // #BFDBFE

    private final Clock clock;

    public ExpenseExcelReportGenerator() {
        this(Clock.systemUTC());
    }

    @Autowired
    public ExpenseExcelReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public ExpenseExcelReportGenerator(Clock clock) {
        this.clock = Objects.requireNonNull(clock, "Clock must not be null");
    }

    @Override
    public String getFormat() {
        return "EXCEL";
    }

    @Override
    public byte[] export(User user, String preferredCurrency, List<Expense> expenses) {
        return generate(user, preferredCurrency, expenses);
    }

    /** Constructs or generates generate. */
    public byte[] generate(User user, String preferredCurrency, List<Expense> expenses) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);
        return generate(user, preferredCurrency, expenses, curr);
    }

    /** Constructs or generates generate. */
    public byte[] generate(User user, String preferredCurrency, List<Expense> expenses, CurrencyFormats.Metadata curr) {
        Objects.requireNonNull(curr, "CurrencyFormats.Metadata must not be null");
        List<Expense> safeExpenses = expenses == null ? List.of() : expenses.stream().filter(Objects::nonNull).toList();
        LocalDate today = LocalDate.now(clock);

        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            POIXMLProperties.CoreProperties props = workbook.getProperties().getCoreProperties();
            props.setTitle("ExpenseTracker Executive Outflow Report");
            props.setCreator("ExpenseTracker");
            props.setSubjectProperty("Expense Ledger & Executive Summary (" + curr.code() + ")");

            ExpenseExcelStylePalette styles = new ExpenseExcelStylePalette(workbook, curr.excelFormat());

            XSSFSheet dashSheet = workbook.createSheet("Executive Summary");
            XSSFSheet expSheet  = workbook.createSheet("Expenses");
            XSSFSheet tplSheet  = workbook.createSheet("Import Template");

            dashSheet.setTabColor(styles.color(GOLD_ACCENT));
            expSheet.setTabColor(styles.color(PETROL_ACCENT));
            tplSheet.setTabColor(styles.color(EMERALD_ACCENT));

            int lastExpRow = buildExpensesSheet(expSheet, styles, curr, safeExpenses);
            ExpenseExcelSummarySheetBuilder.buildExecutiveSummarySheet(
                    dashSheet, styles, curr, user, safeExpenses, lastExpRow, today);
            buildImportTemplateSheet(tplSheet, styles, today);

            workbook.setActiveSheet(0);
            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(workbook);
            } catch (Exception evalEx) {
                log.debug("Expense export formula evaluation note: {}", LoggingUtils.sanitize(evalEx.getMessage()));
            }

            workbook.write(out);
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export expenses to Excel for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error exporting expenses to Excel", e);
        }
    }

    private int buildExpensesSheet(XSSFSheet sheet, ExpenseExcelStylePalette styles,
                                   CurrencyFormats.Metadata curr, List<Expense> expenses) {
        sheet.setDisplayGridlines(true);
        sheet.createFreezePane(0, 1);
        sheet.setForceFormulaRecalculation(true);
        ExcelExportSupport.configureLandscapePrint(sheet, false);

        Row headerRow = sheet.createRow(0);
        headerRow.setHeightInPoints(30);
        String[] headers = {"ID", "Date", "Category", "Amount (" + curr.symbol() + ")", "Description", "Recurring"};
        for (int i = 0; i < headers.length; i++) {
            Cell cell = headerRow.createCell(i);
            cell.setCellValue(headers[i]);
            cell.setCellStyle(styles.navyHeader);
        }

        int rowIdx = 1;
        for (Expense exp : expenses) {
            Row row = sheet.createRow(rowIdx++);
            row.setHeightInPoints(23);
            boolean z = (rowIdx % 2 == 0);

            Cell c0 = row.createCell(0);
            c0.setCellValue(exp.getId() != null ? exp.getId() : 0);
            c0.setCellStyle(z ? styles.ctrZeb : styles.ctrRow);

            Cell c1 = row.createCell(1);
            c1.setCellValue(exp.getExpenseDate() != null ? exp.getExpenseDate().toString() : "");
            c1.setCellStyle(z ? styles.ctrZeb : styles.ctrRow);

            Cell c2 = row.createCell(2);
            c2.setCellValue(safeCategoryName(exp));
            c2.setCellStyle(z ? styles.leftZeb : styles.leftRow);

            Cell amtCell = row.createCell(3);
            BigDecimal amt = exp.getAmount() != null ? exp.getAmount() : BigDecimal.ZERO;
            amtCell.setCellValue(amt.doubleValue());
            amtCell.setCellStyle(z ? styles.curZeb : styles.curRow);

            Cell c4 = row.createCell(4);
            c4.setCellValue(safeExcelText(exp.getDescription()));
            c4.setCellStyle(z ? styles.leftZeb : styles.leftRow);

            Cell c5 = row.createCell(5);
            boolean isRec = exp.isRecurring();
            c5.setCellValue(isRec ? "YES" : "NO");
            c5.setCellStyle(isRec ? styles.recurYes : (z ? styles.ctrZeb : styles.ctrRow));
        }

        Row totalRow = sheet.createRow(rowIdx);
        totalRow.setHeightInPoints(28);
        for (int i = 0; i < headers.length; i++) {
            totalRow.createCell(i).setCellStyle(styles.totalLabel);
        }
        totalRow.getCell(2).setCellValue("TOTAL OUTFLOW (" + curr.symbol() + ")");
        Cell totalVal = totalRow.getCell(3);
        if (rowIdx > 1) {
            totalVal.setCellFormula("SUM(D2:D" + rowIdx + ")");
        } else {
            totalVal.setCellValue(0.0);
        }
        totalVal.setCellStyle(styles.totalVal);

        if (rowIdx > 1) {
            SheetConditionalFormatting scf = sheet.getSheetConditionalFormatting();
            ConditionalFormattingRule dataBarRule = scf.createConditionalFormattingRule(styles.color(PASTEL_BAR));
            scf.addConditionalFormatting(new CellRangeAddress[]{new CellRangeAddress(1, rowIdx - 1, 3, 3)}, dataBarRule);
            sheet.setAutoFilter(new CellRangeAddress(0, rowIdx - 1, 0, headers.length - 1));
        }

        int[] columnWidths = {10, 15, 24, 20, 48, 14};
        for (int i = 0; i < columnWidths.length; i++) {
            sheet.setColumnWidth(i, columnWidths[i] * 256);
        }
        return rowIdx;
    }

    private void buildImportTemplateSheet(XSSFSheet sheet, ExpenseExcelStylePalette styles, LocalDate today) {
        sheet.setDisplayGridlines(true);
        ExcelExportSupport.configureLandscapePrint(sheet, true);

        Row h = sheet.createRow(0);
        h.setHeightInPoints(28);
        String[] cols = {"Date", "Category", "Amount", "Description", "Recurring"};
        for (int i = 0; i < cols.length; i++) {
            Cell c = h.createCell(i);
            c.setCellValue(cols[i]);
            c.setCellStyle(styles.emeraldHeader);
        }
        String sampleDate = today.toString();
        Object[][] samples = {
                {sampleDate, "FOOD", 450.00, "Swiggy Dinner (Sample — replace or delete)", "NO"},
                {sampleDate, "BILLS", 1499.00, "Fiber Broadband (Sample — replace or delete)", "YES"}
        };
        for (int r = 0; r < samples.length; r++) {
            Row row = sheet.createRow(r + 1);
            row.setHeightInPoints(23);
            for (int c = 0; c < samples[r].length; c++) {
                Cell cell = row.createCell(c);
                if (samples[r][c] instanceof Double d) {
                    cell.setCellValue(d);
                    cell.setCellStyle(styles.curRow);
                } else {
                    cell.setCellValue(String.valueOf(samples[r][c]));
                    cell.setCellStyle(styles.leftRow);
                }
            }
        }
        int[] widths = {16, 20, 16, 48, 14};
        for (int i = 0; i < widths.length; i++) {
            sheet.setColumnWidth(i, widths[i] * 256);
        }
    }

    static String safeCategoryName(Expense exp) {
        if (exp.getCategory() == null || exp.getCategory().getName() == null || exp.getCategory().getName().isBlank()) {
            return "Uncategorized";
        }
        return safeExcelText(exp.getCategory().getName());
    }

    static String safeExcelText(String raw) {
        return ExcelExportSupport.safeExcelText(raw);
    }
}
