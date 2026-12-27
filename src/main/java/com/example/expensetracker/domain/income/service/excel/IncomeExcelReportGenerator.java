package com.example.expensetracker.domain.income.service.excel;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ooxml.POIXMLProperties;
import org.apache.poi.xssf.usermodel.DefaultIndexedColorMap;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFFormulaEvaluator;
import org.apache.poi.xssf.usermodel.XSSFSheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.example.expensetracker.common.CurrencyAwareDocumentExporter;
import com.example.expensetracker.common.export.ExcelExportSupport;
import com.example.expensetracker.common.format.CurrencyFormats;
import com.example.expensetracker.domain.income.model.Income;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.ExportException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Executive 2-sheet Apache POI Excel workbook generator for income streams.
 * Delegates sheet rendering to {@link IncomeLedgerSheetWriter} and {@link IncomeOverviewSheetWriter}.
 *
 * @author Yogeshwaran
 */
@Slf4j
@Component
public class IncomeExcelReportGenerator implements CurrencyAwareDocumentExporter<User, List<Income>> {

    private static final Color OBSIDIAN = new Color(15, 23, 42);
    private static final Color EMERALD = new Color(16, 185, 129);
    private static final Comparator<Income> INCOME_COMPARATOR = Comparator
            .comparing(Income::getIncomeDate, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Income::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private final Clock clock;
    private final IncomeLedgerSheetWriter ledgerWriter = new IncomeLedgerSheetWriter();
    private final IncomeOverviewSheetWriter overviewWriter = new IncomeOverviewSheetWriter();

    @Autowired
    public IncomeExcelReportGenerator(ObjectProvider<Clock> clockProvider) {
        this(clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public IncomeExcelReportGenerator() {
        this(Clock.systemUTC());
    }

    IncomeExcelReportGenerator(Clock clock) {
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public String getFormat() {
        return "EXCEL";
    }

    @Override
    public byte[] export(User user, String preferredCurrency, List<Income> incomes) {
        return generate(user, preferredCurrency, incomes);
    }

    /** Constructs or generates generate. */
    public byte[] generate(User user, String preferredCurrency, List<Income> incomes) {
        CurrencyFormats.Metadata curr = CurrencyFormats.resolve(
                preferredCurrency, user != null ? user.getCurrency() : null);
        return generate(user, preferredCurrency, incomes, curr);
    }

    public byte[] generate(User user, String preferredCurrency, List<Income> rawIncomes,
                           CurrencyFormats.Metadata curr) {
        CurrencyFormats.Metadata resolvedCurr = curr != null
                ? curr
                : CurrencyFormats.resolve(preferredCurrency, user != null ? user.getCurrency() : null);

        List<Income> incomes = rawIncomes == null ? new ArrayList<>()
                : new ArrayList<>(rawIncomes.stream().filter(Objects::nonNull).toList());
        incomes.sort(INCOME_COMPARATOR);

        LocalDate today = LocalDate.now(clock);

        try (XSSFWorkbook workbook = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            POIXMLProperties.CoreProperties coreProps = workbook.getProperties().getCoreProperties();
            coreProps.setCreator("ExpenseTracker PRO");
            coreProps.setTitle("Executive Income & Inflow Workbook");
            coreProps.setSubjectProperty("Income Ledger & Executive Overview (" + resolvedCurr.code() + ")");

            DefaultIndexedColorMap colorMap = new DefaultIndexedColorMap();
            IncomeExcelStylePalette styles = new IncomeExcelStylePalette(workbook, colorMap, resolvedCurr.excelFormat());

            XSSFSheet overviewSheet = workbook.createSheet("Executive Overview");
            overviewSheet.setTabColor(new XSSFColor(OBSIDIAN, colorMap));
            overviewSheet.setDisplayGridlines(false);
            overviewSheet.setForceFormulaRecalculation(true);
            ExcelExportSupport.configureLandscapePrint(overviewSheet, true);

            XSSFSheet ledgerSheet = workbook.createSheet("Incomes");
            ledgerSheet.setTabColor(new XSSFColor(EMERALD, colorMap));
            ledgerSheet.setDisplayGridlines(true);
            ledgerSheet.createFreezePane(0, 1);
            ledgerSheet.setForceFormulaRecalculation(true);
            ExcelExportSupport.configureLandscapePrint(ledgerSheet, false);

            int lastDataRow = ledgerWriter.write(ledgerSheet, styles, incomes, resolvedCurr);
            overviewWriter.write(overviewSheet, styles, user, incomes, resolvedCurr, today, lastDataRow);

            try {
                XSSFFormulaEvaluator.evaluateAllFormulaCells(workbook);
            } catch (Exception evalEx) {
                log.debug("Income export formula evaluation note: {}", LoggingUtils.sanitize(evalEx.getMessage()));
            }

            workbook.write(out);
            log.debug("Exported income Excel workbook user={} rows={} currency={}",
                    user != null ? user.getId() : "unknown", incomes.size(), resolvedCurr.code());
            return out.toByteArray();
        } catch (Exception e) {
            log.error("Failed to export incomes to Excel for user {}: {}",
                    user != null ? user.getId() : "unknown", LoggingUtils.sanitize(e.getMessage()), e);
            throw new ExportException("Error exporting incomes to Excel", e);
        }
    }
}
