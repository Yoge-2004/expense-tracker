package com.example.expensetracker.domain.admin.service.ml.retrain;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.locks.ReentrantLock;
import java.util.regex.Pattern;

/**
 * Environment scrubbing, secret redaction, tqdm progress collapsing, and bounded log buffering
 * utilities for {@link MlRetrainingProcessRunnerImpl}.
 */
final class MlRetrainingLogSupport {

    static final int MAX_LOG_CHARS = 500_000;
    static final int MAX_RESULT_CHARS = 1_000_000;
    static final String TRUNCATED_LOG_MARKER = "[Earlier process output truncated]\n";

    private static final Pattern LINE_BREAK_PATTERN = Pattern.compile("\\r?\\n");
    private static final Pattern ANSI_ESCAPE_PATTERN = Pattern.compile("\\u001B\\[[0-?]*[ -/]*[@-~]|\\u001B[@-Z\\\\-_]");
    private static final Pattern CONTROL_CHAR_PATTERN = Pattern.compile("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]");

    private static final Set<String> PRESERVED_ENV_KEYS = Set.of(
            "HF_TOKEN",
            "EXPENSE_ML_CONFIG",
            "EXPENSE_ML_PREPARED"
    );

    private static final List<String> SENSITIVE_ENV_PREFIXES = List.of(
            "JWT_",
            "SPRING_DATASOURCE_",
            "ADMIN_BOOTSTRAP_",
            "MAIL_",
            "SPRING_MAIL_",
            "GOOGLE_",
            "OAUTH_",
            "DATABASE_",
            "DB_",
            "POSTGRES_",
            "PGPASSWORD",
            "PGUSER",
            "AWS_",
            "OPENAI_",
            "GEMINI_",
            "STRIPE_",
            "TWILIO_",
            "ML_FEEDBACK_TOKEN",
            "ML_API_KEY",
            "APP_SECURITY_",
            "SECURITY_"
    );

    private static final List<String> SENSITIVE_ENV_SUBSTRINGS = List.of(
            "_SECRET",
            "_PASSWORD",
            "_PASSWD",
            "_PRIVATE_KEY",
            "API_KEY",
            "ACCESS_TOKEN",
            "REFRESH_TOKEN",
            "CLIENT_SECRET"
    );

    private MlRetrainingLogSupport() {
    }

    static void scrubSensitiveEnvironment(Map<String, String> environment) {
        if (environment == null || environment.isEmpty()) {
            return;
        }
        environment.keySet().removeIf(MlRetrainingLogSupport::isSensitiveEnvKey);
    }

    private static boolean isSensitiveEnvKey(String key) {
        if (key == null) {
            return false;
        }
        String upper = key.toUpperCase(Locale.ROOT);
        if (PRESERVED_ENV_KEYS.contains(upper)) {
            return false;
        }
        for (String prefix : SENSITIVE_ENV_PREFIXES) {
            if (upper.startsWith(prefix)) {
                return true;
            }
        }
        for (String token : SENSITIVE_ENV_SUBSTRINGS) {
            if (upper.contains(token)) {
                return true;
            }
        }
        return false;
    }

    static String cleanControlChars(String rawLine) {
        return CONTROL_CHAR_PATTERN.matcher(
                ANSI_ESCAPE_PATTERN.matcher(rawLine).replaceAll("")).replaceAll("");
    }

    static String redactSecrets(String text, List<String> secrets) {
        if (text == null || text.isEmpty() || secrets == null || secrets.isEmpty()) {
            return text == null ? "" : text;
        }
        String sanitized = text;
        for (String secret : secrets) {
            if (secret != null && !secret.isBlank() && sanitized.contains(secret)) {
                sanitized = sanitized.replace(secret, "[REDACTED]");
            }
        }
        return sanitized;
    }

    static String collapseTqdm(String logText) {
        if (logText == null || logText.isBlank()) {
            return "";
        }
        String[] lines = LINE_BREAK_PATTERN.split(logText);
        List<String> result = new ArrayList<>();
        boolean inProgress = false;

        for (String line : lines) {
            boolean isTqdm = isTqdmLine(line);
            if (isTqdm) {
                if (inProgress && !result.isEmpty()) {
                    result.set(result.size() - 1, line);
                } else {
                    result.add(line);
                    inProgress = true;
                }
            } else {
                inProgress = false;
                result.add(line);
            }
        }
        return String.join("\n", result);
    }

    static boolean isTqdmLine(String line) {
        if (line == null) {
            return false;
        }
        return line.contains("%|") || (line.contains("it/s") && line.contains("[")) || (line.contains("s/it") && line.contains("["));
    }

    static void appendProcessLine(StringBuilder logs, ReentrantLock logLock, Clock clock, String line) {
        if (logs == null) {
            return;
        }
        logLock.lock();
        try {
            String clean = line.replace("\r", "").stripTrailing();
            if (clean.isBlank()) {
                return;
            }

            boolean isTqdm = isTqdmLine(clean);
            if (isTqdm && !logs.isEmpty()) {
                int lastNewline = logs.lastIndexOf("\n", logs.length() - 2);
                String lastLine = lastNewline >= 0 ? logs.substring(lastNewline + 1) : logs.toString();
                if (isTqdmLine(lastLine)) {
                    int startReplace = lastNewline >= 0 ? lastNewline + 1 : 0;
                    logs.replace(startReplace, logs.length(), "[" + Instant.now(clock) + "] " + clean + "\n");
                    trimLog(logs);
                    return;
                }
            }
            appendTail(logs, "[" + Instant.now(clock) + "] " + clean + "\n", MAX_LOG_CHARS, TRUNCATED_LOG_MARKER);
        } finally {
            logLock.unlock();
        }
    }

    static void appendLog(StringBuilder logs, ReentrantLock logLock, String line) {
        if (logs == null) {
            return;
        }
        logLock.lock();
        try {
            appendTail(logs, line, MAX_LOG_CHARS, TRUNCATED_LOG_MARKER);
        } finally {
            logLock.unlock();
        }
    }

    private static void trimLog(StringBuilder logs) {
        if (logs.length() > MAX_LOG_CHARS) {
            appendTail(logs, "", MAX_LOG_CHARS, TRUNCATED_LOG_MARKER);
        }
    }

    static void appendTail(StringBuilder target, String value, int maxChars, String marker) {
        target.append(value);
        if (maxChars <= 0) {
            target.setLength(0);
            return;
        }
        if (target.length() <= maxChars) {
            return;
        }

        int markerLen = marker == null ? 0 : marker.length();
        if (markerLen >= maxChars) {
            target.delete(0, target.length() - maxChars);
            return;
        }
        int removeThrough = Math.min(target.length(), target.length() - maxChars + markerLen);
        int nextLine = target.indexOf("\n", Math.max(0, removeThrough));
        int deleteEnd = (nextLine >= 0 && nextLine < target.length() - 1) ? nextLine + 1 : removeThrough;
        target.delete(0, deleteEnd);
        if (marker != null && target.indexOf(marker) != 0) {
            target.insert(0, marker);
        }
    }
}
