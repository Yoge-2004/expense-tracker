package com.example.expensetracker.domain.emailalert.service;

import com.example.expensetracker.domain.emailalert.dto.EmailAlertDtos.ParsedEmailTransaction;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

/**
 * Pure, zero-IO parser converting Indian bank & UPI transaction alert emails into
 * structured debit/credit records with deterministic deduplication keys.
 */
@Component
public class BankAlertEmailParser {

    private static final List<String> ALLOWED_SENDER_DOMAINS = List.of(
        "hdfcbank", "icicibank", "sbi.co.in", "onlinesbi", "axisbank", "kotak",
        "idfcfirstbank", "federalbank", "indusind", "yesbank", "bankofbaroda",
        "canarabank", "pnbindia", "unionbankofindia", "paytm", "phonepe",
        "google.com", "razorpay", "cred.club", "amazon.in", "jupiter.money",
        "fi.money", "sliceit.com", "sc.com", "citibank", "hsbc"
    );

    private static final Pattern EXCLUDED_SUBJECT_OR_BODY = Pattern.compile(
        "\\b(otp|one[\\s-]time\\s+password|verification\\s+code|declined|failed|unsuccessful|"
            + "bill\\s+due|payment\\s+due|minimum\\s+due|statement\\s+generated|mandate\\s+created|"
            + "autopay\\s+reminder|request\\s+money|collect\\s+request)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern DEBIT_PATTERN = Pattern.compile(
        "\\b(debited|spent|paid|withdrawn|purchase|transferred\\s+to|sent\\s+to)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CREDIT_PATTERN = Pattern.compile(
        "\\b(credited|received|deposited|refund|cashback|salary\\s+credited)\\b",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern AMOUNT_PATTERN = Pattern.compile(
        "(?:INR|Rs\\.?|₹|USD|\\$|EUR|€|GBP|£)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern REF_PATTERN = Pattern.compile(
        "(?:UTR|RRN|UPI\\s*Ref(?:\\.?\\s*No\\.?)?|Ref(?:erence)?\\s*(?:No\\.?|Number|ID)?)[:\\s#-]*([A-Z0-9]{8,30})",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern MERCHANT_PATTERN = Pattern.compile(
        "(?:\\bto\\s+VPA|\\bat|\\bto|\\binfo[:\\s]+|\\bfrom)\\s+([A-Za-z0-9@._\\-&'\\s]{3,48})",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern HTML_TAG_PATTERN = Pattern.compile("<[^>]+>");
    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");

    /** Returns true only for known bank / UPI alert sender addresses. */
    public boolean isAllowedSender(String fromAddress) {
        if (fromAddress == null || fromAddress.isBlank()) return false;
        String lower = fromAddress.toLowerCase(Locale.ROOT);
        for (String domain : ALLOWED_SENDER_DOMAINS) {
            if (lower.contains(domain)) return true;
        }
        return false;
    }

    /** Strips HTML tags and normalizes whitespace into single-line plain text. */
    public String toPlainText(String rawBody) {
        if (rawBody == null || rawBody.isBlank()) return "";
        String stripped = HTML_TAG_PATTERN.matcher(rawBody).replaceAll(" ");
        stripped = stripped.replace("&nbsp;", " ")
                .replace("&amp;", "&")
                .replace("&#8377;", "₹")
                .replace("&#x20b9;", "₹");
        return WHITESPACE_PATTERN.matcher(stripped).replaceAll(" ").trim();
    }

    /** Attempts to parse a transaction alert email; returns empty for non-transactional or excluded mail. */
    public Optional<ParsedEmailTransaction> parse(
            String fromAddress,
            String messageId,
            String subject,
            String body,
            Instant receivedAt) {
        if (!isAllowedSender(fromAddress)) return Optional.empty();
        String cleanSubject = subject == null ? "" : subject.trim();
        String cleanBody = toPlainText(body);
        String combined = (cleanSubject + " " + cleanBody).trim();
        if (combined.isEmpty()) return Optional.empty();
        if (EXCLUDED_SUBJECT_OR_BODY.matcher(combined).find()) return Optional.empty();

        String direction = resolveDirection(combined);
        if (direction == null) return Optional.empty();

        Matcher amtMatcher = AMOUNT_PATTERN.matcher(combined);
        if (!amtMatcher.find()) return Optional.empty();

        BigDecimal amount = parseAmount(amtMatcher.group(1));
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) return Optional.empty();

        String currency = resolveCurrency(amtMatcher.group(0));
        String referenceId = extractReference(combined);
        String merchant = extractMerchant(cleanBody.isEmpty() ? cleanSubject : cleanBody, direction);
        Instant effectiveTime = receivedAt == null ? Instant.now() : receivedAt;
        LocalDate txDate = effectiveTime.atZone(ZoneId.systemDefault()).toLocalDate();

        String msgKey = (messageId == null || messageId.isBlank())
                ? fromAddress + "|" + cleanSubject + "|" + effectiveTime.getEpochSecond()
                : messageId.trim();
        String messageIdHash = sha256Hex(msgKey);
        long fiveMinBucket = effectiveTime.getEpochSecond() / 300L;
        String fingerprint = sha256Hex(direction + "|" + amount.toPlainString() + "|" + fiveMinBucket);

        return Optional.of(new ParsedEmailTransaction(
            direction, amount, currency, merchant, referenceId, txDate, messageIdHash, fingerprint
        ));
    }

    private String resolveDirection(String text) {
        Matcher debit = DEBIT_PATTERN.matcher(text);
        Matcher credit = CREDIT_PATTERN.matcher(text);
        boolean hasDebit = debit.find();
        boolean hasCredit = credit.find();
        if (hasDebit && !hasCredit) return "DEBIT";
        if (hasCredit && !hasDebit) return "CREDIT";
        if (hasDebit) return debit.start() <= credit.start() ? "DEBIT" : "CREDIT";
        return null;
    }

    private BigDecimal parseAmount(String raw) {
        try {
            return new BigDecimal(raw.replace(",", "")).setScale(2, java.math.RoundingMode.HALF_UP);
        } catch (Exception ex) {
            return null;
        }
    }

    private String resolveCurrency(String token) {
        String upper = token.toUpperCase(Locale.ROOT);
        if (upper.startsWith("USD") || upper.startsWith("$")) return "USD";
        if (upper.startsWith("EUR") || upper.startsWith("€")) return "EUR";
        if (upper.startsWith("GBP") || upper.startsWith("£")) return "GBP";
        return "INR";
    }

    private String extractReference(String text) {
        Matcher m = REF_PATTERN.matcher(text);
        return m.find() ? m.group(1).toUpperCase(Locale.ROOT) : null;
    }

    private String extractMerchant(String text, String direction) {
        Matcher m = MERCHANT_PATTERN.matcher(text);
        if (m.find()) {
            String candidate = m.group(1)
                    .replaceAll("\\s+(on|via|using|ref|utr|upi|avl|avail|bal|for|if|not).*$", "")
                    .trim();
            if (candidate.length() >= 2 && candidate.length() <= 60) {
                return candidate;
            }
        }
        return "CREDIT".equals(direction) ? "Bank Email Credit" : "Bank Email Alert";
    }

    private String sha256Hex(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
