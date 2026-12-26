package com.example.expensetracker.domain.report.service.monthly;

import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;

import com.example.expensetracker.domain.report.model.MonthlyReportLog;
import com.example.expensetracker.domain.report.repository.MonthlyReportLogRepository;
import com.example.expensetracker.domain.user.model.User;
import com.example.expensetracker.infrastructure.exception.EmailDeliveryException;
import com.example.expensetracker.infrastructure.logging.LoggingUtils;

/**
 * Dedicated collaborator handling monthly financial report email delivery and
 * persistent {@link MonthlyReportLog} outcome auditing.
 *
 * <p>Separated from {@link MonthlyReportServiceImpl} to adhere to the Single
 * Responsibility Principle (SRP).</p>
 */
@Slf4j
@Component
public class MonthlyReportDeliveryService {

    private static final int MAX_ERROR_MESSAGE_LENGTH = 255;

    private final MonthlyReportLogRepository reportLogRepository;
    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final Clock clock;
    private final ObjectProvider<MonthlyReportDeliveryService> selfProvider;

    /**
     * Constructs the delivery collaborator.
     *
     * @param reportLogRepository repository storing dispatch outcomes
     * @param mailSenderProvider  optional mail sender provider
     * @param clock               clock used to timestamp dispatch log entries
     */
    @Autowired
    public MonthlyReportDeliveryService(
            MonthlyReportLogRepository reportLogRepository,
            ObjectProvider<JavaMailSender> mailSenderProvider,
            @Autowired(required = false) Clock clock,
            @Autowired(required = false) ObjectProvider<MonthlyReportDeliveryService> selfProvider) {
        this.reportLogRepository = Objects.requireNonNull(reportLogRepository, "reportLogRepository");
        this.mailSenderProvider = mailSenderProvider;
        this.clock = clock != null ? clock : Clock.systemUTC();
        this.selfProvider = selfProvider;
    }

    /**
     * Compatibility constructor for unit tests without a Spring self-proxy provider.
     */
    public MonthlyReportDeliveryService(
            MonthlyReportLogRepository reportLogRepository,
            ObjectProvider<JavaMailSender> mailSenderProvider,
            Clock clock) {
        this(reportLogRepository, mailSenderProvider, clock, null);
    }

    /**
     * Convenience constructor defaulting {@link Clock} to {@link Clock#systemUTC()}.
     *
     * @param reportLogRepository repository storing dispatch outcomes
     * @param mailSenderProvider  optional mail sender provider
     */
    public MonthlyReportDeliveryService(
            MonthlyReportLogRepository reportLogRepository,
            ObjectProvider<JavaMailSender> mailSenderProvider) {
        this(reportLogRepository, mailSenderProvider, Clock.systemUTC(), null);
    }

    /**
     * Checks whether mail transport is enabled and configured.
     *
     * @param mailEnabled        flag indicating mail delivery feature enablement
     * @param configuredMailHost configured SMTP hostname
     * @return {@code true} if ready to send emails
     */
    public boolean isDeliveryAvailable(boolean mailEnabled, String configuredMailHost) {
        return mailEnabled
                && configuredMailHost != null
                && !configuredMailHost.isBlank()
                && mailSenderProvider != null
                && mailSenderProvider.getIfAvailable() != null;
    }

    /**
     * Dispatches the formatted monthly HTML email and records the success/failure audit log.
     *
     * @param user        recipient user
     * @param year        report year
     * @param month       report month
     * @param period      formatted period title
     * @param htmlContent rendered HTML report body
     */
    public void sendAndLog(User user, int year, int month, String period, String htmlContent) {
        if (user == null || user.getEmail() == null || user.getEmail().isBlank()) {
            throw new IllegalArgumentException("Recipient user email is required");
        }
        JavaMailSender mailSender = mailSenderProvider != null ? mailSenderProvider.getIfAvailable() : null;
        if (mailSender == null) {
            recordOutcomeViaProxy(user, year, month, false, "JavaMailSender not available");
            throw new EmailDeliveryException("Email delivery service is currently unavailable.");
        }
        String maskedEmail = LoggingUtils.maskEmail(user.getEmail());
        try {
            MimeMessage mimeMessage = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mimeMessage, true, "UTF-8");
            helper.setTo(user.getEmail());
            helper.setSubject(String.format(Locale.ROOT, "Your Monthly Financial Intelligence Report — %s", period));
            helper.setText(htmlContent != null ? htmlContent : "", true);

            mailSender.send(mimeMessage);
            log.info("Successfully dispatched monthly report email to {} for period {}", maskedEmail, LoggingUtils.sanitize(period));
            recordOutcomeViaProxy(user, year, month, true, null);
        } catch (EmailDeliveryException e) {
            throw e;
        } catch (Exception e) {
            log.error("Failed to send monthly report email to user {}: {}", maskedEmail, LoggingUtils.sanitize(e.getMessage()), e);
            recordOutcomeViaProxy(user, year, month, false, e.getMessage());
            throw new EmailDeliveryException("Could not send monthly report email.", e);
        }
    }

    /**
     * Persists or updates the delivery attempt log for the user and reporting period.
     *
     * @param user     target user
     * @param year     report year
     * @param month    report month
     * @param success  whether dispatch succeeded
     * @param errorMsg optional error message when failed
     */
    private void recordOutcomeViaProxy(User user, int year, int month, boolean success, String errorMsg) {
        MonthlyReportDeliveryService proxy = selfProvider != null ? selfProvider.getIfAvailable() : null;
        if (proxy != null && proxy != this) {
            proxy.recordOutcome(user, year, month, success, errorMsg);
        } else {
            recordOutcome(user, year, month, success, errorMsg);
        }
    }

    /** Persists or records outcome. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordOutcome(User user, int year, int month, boolean success, String errorMsg) {
        Optional<MonthlyReportLog> existing =
                reportLogRepository.findByUserAndReportYearAndReportMonth(user, year, month);
        MonthlyReportLog logEntry = existing.orElseGet(MonthlyReportLog::new);
        logEntry.setUser(user);
        logEntry.setReportYear(year);
        logEntry.setReportMonth(month);
        logEntry.setSentAt(LocalDateTime.now(clock));
        logEntry.setSentSuccessfully(success);
        logEntry.setErrorMessage(truncateError(errorMsg));
        reportLogRepository.save(logEntry);
    }

    private static String truncateError(String errorMsg) {
        if (errorMsg == null) {
            return null;
        }
        String sanitized = LoggingUtils.sanitize(errorMsg);
        return sanitized.length() > MAX_ERROR_MESSAGE_LENGTH
                ? sanitized.substring(0, MAX_ERROR_MESSAGE_LENGTH)
                : sanitized;
    }
}
