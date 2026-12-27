package com.example.expensetracker.infrastructure.resilience.fallback.schema;


import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Col;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Typed primary-key parsing, JDBC parameter binding, and sensitive-column redaction
 * utilities shared by {@link com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackSyncEngine} and {@code FallbackPrimaryWriter}.
 */
public final class FallbackKeyCodec {

    private static final String KEY_SEPARATOR = "\u001f";
    private static final String NULL_MARK = "\u0000";
    private static final String REDACTED_VALUE = "[REDACTED]";
    private static final int MAX_LOG_REASON_LENGTH = 120;
    private static final List<String> SENSITIVE_COLUMN_TOKENS = List.of(
            "password", "passwd", "secret", "token", "otp", "pin", "hash", "salt",
            "private_key", "recovery_code", "challenge", "credential", "api_key",
            "apikey", "auth_key", "encryption_key", "backup_key");

   private  FallbackKeyCodec() {
    }

   public  static boolean isSensitiveColumn(String columnName) {
        if (columnName == null || columnName.isBlank()) {
            return false;
        }
        String lower = columnName.toLowerCase(Locale.ROOT);
        for (String token : SENSITIVE_COLUMN_TOKENS) {
            if (lower.contains(token)) {
                return true;
            }
        }
        return false;
    }

   public  static Map<String, Object> redactSensitiveValues(Map<String, Object> values) {
        if (values == null || values.isEmpty()) {
            return Map.of();
        }
        Map<String, Object> sanitized = new LinkedHashMap<>(values.size());
        for (Map.Entry<String, Object> entry : values.entrySet()) {
            Object value = entry.getValue();
            if (value != null && isSensitiveColumn(entry.getKey())) {
                sanitized.put(entry.getKey(), REDACTED_VALUE);
            } else {
                sanitized.put(entry.getKey(), value);
            }
        }
        return sanitized;
    }

   public  static String sanitizeReasonForLog(String reason) {
        if (reason == null || reason.isBlank()) {
            return "unknown error";
        }
        String clean = LoggingUtils.sanitize(reason);
        return clean.length() > MAX_LOG_REASON_LENGTH
                ? clean.substring(0, MAX_LOG_REASON_LENGTH) + "..."
                : clean;
    }

   public  static Object[] tryParseKeyParts(List<Col> pkCols, String key) {
        String[] rawParts = key.split(KEY_SEPARATOR, -1);
        if (rawParts.length != pkCols.size()) {
            return null;
        }
        Object[] parsed = new Object[pkCols.size()];
        for (int i = 0; i < pkCols.size(); i++) {
            String raw = rawParts[i];
            if (NULL_MARK.equals(raw)) {
                parsed[i] = null;
                continue;
            }
            Object value = parseKeyValue(pkCols.get(i), raw);
            if (value == null) {
                return null;
            }
            parsed[i] = value;
        }
        return parsed;
    }

   private  static Object parseKeyValue(Col column, String raw) {
        try {
            return switch (column.type()) {
                case Types.BIGINT -> Long.valueOf(raw);
                case Types.INTEGER -> Integer.valueOf(raw);
                case Types.SMALLINT, Types.TINYINT -> Short.valueOf(raw);
                case Types.NUMERIC, Types.DECIMAL -> new BigDecimal(raw);
                case Types.DOUBLE, Types.FLOAT -> Double.valueOf(raw);
                case Types.REAL -> Float.valueOf(raw);
                case Types.BOOLEAN, Types.BIT -> parseBooleanStrict(raw);
                case Types.DATE -> Date.valueOf(raw);
                case Types.TIMESTAMP, Types.TIMESTAMP_WITH_TIMEZONE -> Timestamp.valueOf(LocalDateTime.parse(raw));
                case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB ->
                        raw.startsWith("b:") ? Base64.getDecoder().decode(raw.substring(2)) : null;
                case Types.VARCHAR, Types.NVARCHAR, Types.CHAR, Types.NCHAR,
                        Types.LONGVARCHAR, Types.CLOB, Types.NCLOB, Types.OTHER -> raw;
                default -> null;
            };
        } catch (RuntimeException e) {
            return null;
        }
    }

   private  static Boolean parseBooleanStrict(String raw) {
        if ("true".equalsIgnoreCase(raw)) {
            return Boolean.TRUE;
        }
        if ("false".equalsIgnoreCase(raw)) {
            return Boolean.FALSE;
        }
        return null;
    }

   public  static void bind(PreparedStatement ps, int index, Col column, Object value) throws SQLException {
        if (value == null) {
            ps.setNull(index, column.type());
        } else if (needsStringCast(column)) {
            ps.setObject(index, value.toString(), Types.OTHER);
        } else {
            ps.setObject(index, value);
        }
    }

   private  static boolean needsStringCast(Col c) {
        if (c.type() != Types.OTHER) {
            return false;
        }
        String t = c.typeName() == null ? "" : c.typeName().toLowerCase(Locale.ROOT);
        return t.equals("uuid") || t.equals("json") || t.equals("jsonb") || t.equals("inet") || t.equals("cidr");
    }
}
