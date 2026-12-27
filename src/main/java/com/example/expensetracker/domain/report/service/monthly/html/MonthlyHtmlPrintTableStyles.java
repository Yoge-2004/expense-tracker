package com.example.expensetracker.domain.report.service.monthly.html;

/**
 * Print-media card, table, insight, and footer CSS rules for monthly HTML reports (SRP).
 */
final class MonthlyHtmlPrintTableStyles {

    private MonthlyHtmlPrintTableStyles() {}

    static final String PRINT_COMPONENT_RULES = """
                  .section-title {
                      color: #0f172a !important;
                      font-size: 10.5pt !important;
                      font-weight: 800 !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.75pt !important;
                      border-bottom: 1pt solid #e2e8f0 !important;
                      padding-bottom: 4pt !important;
                      margin: 14pt 0 8pt 0 !important;
                      page-break-after: avoid !important;
                  }
                  .report-card,
                  .budget-card,
                  .savings-card {
                      background: #ffffff !important;
                      border: 0.75pt solid #e2e8f0 !important;
                      border-radius: 4pt !important;
                      padding: 8pt 10pt !important;
                      margin-bottom: 6pt !important;
                      page-break-inside: avoid !important;
                  }
                  .card-title {
                      color: #0f172a !important;
                      font-size: 9.5pt !important;
                      font-weight: 700 !important;
                  }
                  .card-amt, .card-foot {
                      color: #475569 !important;
                      font-size: 8.5pt !important;
                  }
                  .card-amt {
                      color: #0f172a !important;
                      font-weight: 700 !important;
                  }
                  .budget-badge, .savings-badge {
                      border: 0.5pt solid #cbd5e1 !important;
                      background: #f1f5f9 !important;
                      font-size: 7.5pt !important;
                      padding: 1pt 5pt !important;
                  }
                  .progress-track {
                      background: #e2e8f0 !important;
                      height: 4pt !important;
                      margin-bottom: 4pt !important;
                  }
                  .progress-fill {
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                  }
                  .report-table {
                      width: 100% !important;
                      border-collapse: collapse !important;
                      margin-bottom: 12pt !important;
                      font-size: 8.5pt !important;
                      page-break-inside: auto !important;
                  }
                  .report-table thead {
                      display: table-header-group !important;
                  }
                  .report-table tr {
                      page-break-inside: avoid !important;
                      page-break-after: auto !important;
                  }
                  .report-table th {
                      background: #f1f5f9 !important;
                      color: #334155 !important;
                      font-weight: 700 !important;
                      font-size: 7.5pt !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.5pt !important;
                      border-top: 0.75pt solid #cbd5e1 !important;
                      border-bottom: 1pt solid #0f172a !important;
                      padding: 5pt 6pt !important;
                  }
                  .report-table td {
                      border-bottom: 0.5pt solid #e2e8f0 !important;
                      padding: 5pt 6pt !important;
                      color: #1e293b !important;
                  }
                  .report-table .report-cat-name,
                  .report-table .report-desc {
                      color: #0f172a !important;
                      font-weight: 600 !important;
                  }
                  .report-table .report-amount {
                      font-weight: 700 !important;
                  }
                  .report-cat-amount {
                      color: #0f172a !important;
                  }
                  .report-expense-amount {
                      color: #b91c1c !important;
                  }
                  .report-income-amount {
                      color: #15803d !important;
                  }
                  .report-share-badge {
                      background: #f1f5f9 !important;
                      color: #334155 !important;
                      border: 0.5pt solid #cbd5e1 !important;
                      font-size: 7.5pt !important;
                      padding: 1pt 4pt !important;
                  }
                  .insight-item {
                      background: #f8fafc !important;
                      border-left: 3pt solid #0f172a !important;
                      border-top: 0.5pt solid #e2e8f0 !important;
                      border-right: 0.5pt solid #e2e8f0 !important;
                      border-bottom: 0.5pt solid #e2e8f0 !important;
                      color: #1e293b !important;
                      padding: 6pt 10pt !important;
                      margin-bottom: 6pt !important;
                      font-size: 8.5pt !important;
                      line-height: 1.4 !important;
                      page-break-inside: avoid !important;
                  }
                  .print-footer {
                      display: block !important;
                      margin-top: 18pt !important;
                      padding-top: 8pt !important;
                      border-top: 0.75pt solid #cbd5e1 !important;
                      font-size: 7pt !important;
                      color: #64748b !important;
                      page-break-inside: avoid !important;
                  }
                  .print-footer-row {
                      display: flex !important;
                      justify-content: space-between !important;
                      align-items: center !important;
                  }
                  .print-footer-left {
                      font-weight: 700 !important;
                      color: #0f172a !important;
                  }
                  .print-footer-right {
                      text-align: right !important;
                  }
                  .print-footer-disclaimer {
                      margin-top: 4pt !important;
                      color: #94a3b8 !important;
                      font-size: 6.5pt !important;
                      line-height: 1.3 !important;
                  }
            """;
}
