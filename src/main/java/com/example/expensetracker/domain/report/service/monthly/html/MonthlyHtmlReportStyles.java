package com.example.expensetracker.domain.report.service.monthly.html;

/**
 * Embedded CSS stylesheet for responsive email and print-letterhead monthly financial reports (SRP).
 * Composes screen styles with {@link MonthlyHtmlPrintStyles} and {@link MonthlyHtmlPrintTableStyles}.
 */
final class MonthlyHtmlReportStyles {

    private MonthlyHtmlReportStyles() {}

    private static final String SCREEN_STYLES = """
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
            """;

    static final String REPORT_STYLES = SCREEN_STYLES
            + "\n              @media print {\n"
            + MonthlyHtmlPrintStyles.PRINT_LAYOUT_RULES
            + MonthlyHtmlPrintTableStyles.PRINT_COMPONENT_RULES
            + "              }\n";
}
