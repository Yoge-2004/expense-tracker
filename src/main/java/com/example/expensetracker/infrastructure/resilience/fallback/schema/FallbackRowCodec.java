package com.example.expensetracker.infrastructure.resilience.fallback.schema;


import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Col;
import com.example.expensetracker.infrastructure.resilience.fallback.schema.FallbackSchemaManager.Tbl;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Pure row reading, canonical formatting, SHA-256 baseline hashing, and conflict payload
 * serialization helpers for {@link com.example.expensetracker.infrastructure.resilience.fallback.sync.FallbackSyncEngine}.
 */
public final class FallbackRowCodec {

    private static final String SEP = "\u001f";
    private static final String NULL_MARK = "\u0000";
    private static final int MAX_KEY_LENGTH = 900;
    private static final int MAX_JSON_LENGTH = 90_000;
    private static final Pattern NEWLINES = Pattern.compile("[\\r\\n]+");

   private  FallbackRowCodec() {}

   public  static List<String> hashedColumns(Tbl t) {
        List<String> names = new ArrayList<>();
        for (Col c : t.cols()) {
            names.add(c.lower());
        }
        names.sort(Comparator.naturalOrder());
        return names;
    }

   public  static Map<String, Object> readRow(ResultSet rs, Tbl t) throws SQLException {
        Map<String, Object> values = new LinkedHashMap<>();
        for (Col c : t.cols()) {
            int idx = rs.findColumn(c.name());
            Object v = switch (c.type()) {
                case Types.CLOB, Types.NCLOB -> rs.getString(idx);
                case Types.BLOB, Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY -> rs.getBytes(idx);
                default -> rs.getObject(idx);
            };
            values.put(c.lower(), v);
        }
        return values;
    }

   public  static String rowKey(Tbl t, Map<String, Object> values) {
        List<String> parts = new ArrayList<>();
        for (String p : t.pk()) {
            parts.add(canon(values.get(p.toLowerCase(Locale.ROOT))));
        }
        String key = String.join(SEP, parts);
        return key.length() > MAX_KEY_LENGTH ? "k:" + sha256(key) : key;
    }

   public  static String rowHash(List<String> columns, Map<String, Object> values) {
        StringBuilder sb = new StringBuilder();
        for (String c : columns) {
            sb.append(canon(values.get(c))).append(SEP);
        }
        return sha256(sb.toString());
    }

   public  static String canon(Object v) {
        return switch (v) {
            case null -> NULL_MARK;
            case BigDecimal b -> b.signum() == 0 ? "0" : b.stripTrailingZeros().toPlainString();
            case byte[] bytes -> "b:" + Base64.getEncoder().encodeToString(bytes);
            case Timestamp ts -> ts.toLocalDateTime().toString();
            case Object obj -> obj.toString();
        };
    }

   public  static String json(Map<String, Object> values) {
        if (values == null || values.isEmpty()) {
            return "{}";
        }
        StringBuilder sb = new StringBuilder("{");
        boolean first = true;
        for (Map.Entry<String, Object> e : values.entrySet()) {
            String keyPart = "\"" + escape(e.getKey()) + "\":";
            Object v = e.getValue();
            String valPart = v == null ? "null" : "\"" + escape(canon(v)) + "\"";
            int added = (first ? 0 : 1) + keyPart.length() + valPart.length();
            if (sb.length() + added > MAX_JSON_LENGTH) {
                break;
            }
            if (!first) {
                sb.append(',');
            }
            first = false;
            sb.append(keyPart).append(valPart);
        }
        return sb.append('}').toString();
    }

   public  static String reason(SQLException e) {
        if (e == null) {
            return "Unknown SQL error";
        }
        String message = e.getMessage() == null
                ? e.getClass().getSimpleName()
                : NEWLINES.matcher(e.getMessage()).replaceAll(" ");
        String state = e.getSQLState() == null ? "" : "[" + e.getSQLState() + "] ";
        return state + message;
    }

   private  static String sha256(String text) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

   private  static String escape(String s) {
        if (s == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(s.length());
        for (char ch : s.toCharArray()) {
            switch (ch) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (ch < 0x20) {
                        sb.append(String.format(Locale.ROOT, "\\u%04x", (int) ch));
                    } else {
                        sb.append(ch);
                    }
                }
            }
        }
        return sb.toString();
    }
}
