package com.example.expensetracker.domain.report.service.monthly.html;

/**
 * Print-media page layout, letterhead, hero, and stat-grid rules for monthly HTML reports (SRP).
 */
final class MonthlyHtmlPrintStyles {

    private MonthlyHtmlPrintStyles() {}

    static final String PRINT_LAYOUT_RULES = """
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
            """;
}
