package com.example.expensetracker.domain.report.service.monthly;

/**
 * Embedded CSS stylesheet for responsive email and print-letterhead monthly financial reports (SRP).
 */
final class MonthlyHtmlReportStyles {

    private MonthlyHtmlReportStyles() {}

    static final String REPORT_STYLES = """
              body { margin: 0; padding: 0; background-color: #080a07;
                     font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                     color: #ece7d8; }
              .email-container { max-width: 660px; margin: 30px auto; background: #131711;
                                 border: 1px solid rgba(236, 231, 216, 0.12); border-radius: 20px;
                                 overflow: hidden; box-shadow: 0 24px 48px rgba(0,0,0,0.6); }
              .email-header { padding: 36px 32px; text-align: center;
                              border-bottom: 1px solid rgba(236, 231, 216, 0.08);
                              background: linear-gradient(180deg, rgba(199, 154, 62, 0.15) 0%,
                                                          rgba(19, 23, 17, 0) 100%); }
              .brand-badge { display: inline-block; background: rgba(199, 154, 62, 0.15);
                             border: 1px solid rgba(199, 154, 62, 0.3); border-radius: 999px;
                             padding: 6px 18px; font-size: 13px; font-weight: 800;
                             color: #c79a3e; letter-spacing: 0.5px; }
              .stat-grid { display: table; width: 100%; margin-bottom: 24px; }
              .stat-cell { display: table-cell; width: 50%; padding: 6px; }
              .stat-box { background: #0b0d09; border: 1px solid rgba(236, 231, 216, 0.08);
                          border-radius: 14px; padding: 18px 14px; text-align: center; }
              .hero-card { background: #0b0d09; border: 1px solid #c79a3e; border-radius: 16px;
                           padding: 26px; text-align: center; margin-bottom: 24px; }
              .hero-val { font-size: 38px; font-weight: 900; color: #c79a3e; margin-top: 4px; letter-spacing: -0.5px; }
              .section-title { font-size: 15px; font-weight: 800; text-transform: uppercase;
                               letter-spacing: 1px; color: #c79a3e; margin: 28px 0 12px; }
              .email-body { padding: 32px; }
              .email-footer { padding: 24px 32px; border-top: 1px solid rgba(236, 231, 216, 0.08);
                              background: #0b0d09; text-align: center; font-size: 12px;
                              color: #6b6558; line-height: 1.6; }
              .print-letterhead, .print-footer { display: none; }

              /* Custom Luxury Scrollbar */
              html, body {
                  scrollbar-width: thin !important;
                  scrollbar-color: rgba(199, 154, 62, 0.45) rgba(11, 13, 9, 0.9) !important;
              }
              html::-webkit-scrollbar,
              body::-webkit-scrollbar,
              ::-webkit-scrollbar {
                  width: 7px !important;
                  height: 7px !important;
              }
              html::-webkit-scrollbar-track,
              body::-webkit-scrollbar-track,
              ::-webkit-scrollbar-track {
                  background: #0b0d09 !important;
                  border-radius: 999px !important;
              }
              html::-webkit-scrollbar-thumb,
              body::-webkit-scrollbar-thumb,
              ::-webkit-scrollbar-thumb {
                  background: rgba(199, 154, 62, 0.45) !important;
                  border-radius: 999px !important;
                  border: 1.5px solid transparent !important;
                  background-clip: padding-box !important;
              }
              html::-webkit-scrollbar-thumb:hover,
              body::-webkit-scrollbar-thumb:hover,
              ::-webkit-scrollbar-thumb:hover {
                  background: rgba(199, 154, 62, 0.8) !important;
              }

              /* ==========================================================================
                 EXECUTIVE PRINT MEDIA STYLESHEET (A4 & US Letter Financial Statement)
                 ========================================================================== */
              @media print {
                  @page {
                      size: A4 portrait;
                      margin: 10mm 12mm 14mm 12mm;
                  }
                  *, *:before, *:after {
                      box-sizing: border-box !important;
                      text-shadow: none !important;
                      filter: none !important;
                  }
                  html, body {
                      background: #ffffff !important;
                      background-color: #ffffff !important;
                      color: #0f172a !important;
                      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif !important;
                      font-size: 10pt !important;
                      line-height: 1.4 !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      -webkit-print-color-adjust: exact !important;
                      print-color-adjust: exact !important;
                      scrollbar-width: none !important;
                  }
                  ::-webkit-scrollbar {
                      display: none !important;
                  }
                  .email-container {
                      max-width: 100% !important;
                      margin: 0 !important;
                      padding: 0 !important;
                      background: #ffffff !important;
                      border: none !important;
                      border-radius: 0 !important;
                      box-shadow: none !important;
                  }
                  .email-header,
                  .email-footer,
                  .brand-badge,
                  .view-online-link {
                      display: none !important;
                  }
                  .print-letterhead {
                      display: block !important;
                      border-bottom: 2pt solid #0f172a;
                      padding-bottom: 14pt;
                      margin-bottom: 18pt;
                  }
                  .print-letterhead-top {
                      display: flex !important;
                      justify-content: space-between !important;
                      align-items: flex-start !important;
                  }
                  .print-brand {
                      font-size: 20pt !important;
                      font-weight: 800 !important;
                      color: #0f172a !important;
                      letter-spacing: -0.5pt !important;
                      line-height: 1.1 !important;
                  }
                  .print-brand-tag {
                      font-size: 8.5pt !important;
                      font-weight: 700 !important;
                      color: #c79a3e !important;
                      text-transform: uppercase !important;
                      letter-spacing: 1.5pt !important;
                      margin-top: 2pt !important;
                  }
                  .print-meta {
                      text-align: right !important;
                      font-size: 8.5pt !important;
                      color: #475569 !important;
                      line-height: 1.4 !important;
                  }
                  .print-meta-badge {
                      display: inline-block !important;
                      background: #0f172a !important;
                      color: #f8fafc !important;
                      padding: 2pt 6pt !important;
                      border-radius: 3pt !important;
                      font-weight: 700 !important;
                      font-size: 8pt !important;
                      letter-spacing: 0.5pt !important;
                      margin-bottom: 3pt !important;
                  }
                  .print-client-strip {
                      display: flex !important;
                      justify-content: space-between !important;
                      background: #f8fafc !important;
                      border: 0.75pt solid #e2e8f0 !important;
                      border-radius: 4pt !important;
                      padding: 8pt 12pt !important;
                      margin-top: 10pt !important;
                      font-size: 9pt !important;
                  }
                  .print-client-label {
                      color: #64748b !important;
                      font-size: 7.5pt !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.75pt !important;
                      margin-bottom: 1pt !important;
                  }
                  .print-client-value {
                      color: #0f172a !important;
                      font-weight: 700 !important;
                  }
                  .email-body {
                      padding: 0 !important;
                  }
                  .hero-card {
                      background: #f8fafc !important;
                      border: 1pt solid #cbd5e1 !important;
                      border-left: 4pt solid #0f172a !important;
                      border-radius: 4pt !important;
                      padding: 12pt 16pt !important;
                      margin-bottom: 14pt !important;
                      text-align: left !important;
                      box-shadow: none !important;
                      display: flex !important;
                      justify-content: space-between !important;
                      align-items: center !important;
                      page-break-inside: avoid !important;
                  }
                  .hero-card > div:first-child {
                      color: #64748b !important;
                      font-size: 8.5pt !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.75pt !important;
                  }
                  .hero-val {
                      color: #0f172a !important;
                      font-size: 24pt !important;
                      font-weight: 800 !important;
                      margin: 2pt 0 0 0 !important;
                  }
                  .stat-grid {
                      display: flex !important;
                      flex-wrap: wrap !important;
                      gap: 8pt !important;
                      margin-bottom: 14pt !important;
                      page-break-inside: avoid !important;
                  }
                  .stat-cell {
                      display: block !important;
                      width: calc(50% - 4pt) !important;
                      padding: 0 !important;
                  }
                  .stat-box {
                      background: #ffffff !important;
                      border: 0.75pt solid #cbd5e1 !important;
                      border-radius: 4pt !important;
                      padding: 8pt 10pt !important;
                      text-align: left !important;
                      height: 100% !important;
                      box-shadow: none !important;
                  }
                  .stat-box > div:first-child {
                      color: #64748b !important;
                      font-size: 8pt !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.5pt !important;
                      margin-bottom: 2pt !important;
                  }
                  .stat-box > div:last-child {
                      color: #0f172a !important;
                      font-size: 13pt !important;
                      font-weight: 700 !important;
                  }
                  .stat-box > div:last-child[style*="#10b981"],
                  .stat-box > div:last-child[style*="green"] {
                      color: #15803d !important;
                  }
                  .stat-box > div:last-child[style*="#ef4444"],
                  .stat-box > div:last-child[style*="red"] {
                      color: #b91c1c !important;
                  }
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
              }
            """;

}
