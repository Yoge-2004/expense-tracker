package com.example.expensetracker.infrastructure.resilience.fallback.schema;

import com.example.expensetracker.infrastructure.logging.LoggingUtils;
import java.sql.Connection;
import java.sql.DatabaseMetaData;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;

/**
 * Maps JDBC column metadata to H2 DDL definitions, validates SQL identifiers, and repairs legacy H2 column types.
 */
@SuppressWarnings("java:S2077") // Dynamic SQL uses strictly validated identifiers via SAFE_IDENTIFIER
@Slf4j
final class FallbackH2DdlMapper {

    private static final Pattern SAFE_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_$]+$");

    private FallbackH2DdlMapper() {
    }

    static String q(String identifier) {
        if (identifier == null || !SAFE_IDENTIFIER.matcher(identifier).matches()) {
            throw new IllegalArgumentException("Unsafe SQL identifier: " + identifier);
        }
        return "\"" + identifier + "\"";
    }

    static String upper(String identifier) {
        return identifier.toUpperCase(Locale.ROOT);
    }

    static void repairSchema(Connection h2) {
        repairColumnType(h2, "WEBAUTHN_CHALLENGES", "REQUEST_JSON");
        repairColumnType(h2, "webauthn_challenges", "request_json");
        repairColumnType(h2, "WEBAUTHN_CREDENTIALS", "PUBLIC_KEY_COSE");
        repairColumnType(h2, "webauthn_credentials", "public_key_cose");
    }

    private static void repairColumnType(Connection h2, String table, String col) {
        try {
            DatabaseMetaData md = h2.getMetaData();
            try (ResultSet rs = md.getColumns(h2.getCatalog(), h2.getSchema(), table, col)) {
                if (rs.next()) {
                    int dataType = rs.getInt("DATA_TYPE");
                    if (dataType != Types.VARCHAR && dataType != Types.CLOB && dataType != Types.LONGVARCHAR) {
                        try (Statement s = h2.createStatement()) {
                            s.execute("ALTER TABLE " + q(rs.getString("TABLE_NAME")) + " ALTER COLUMN "
                                    + q(rs.getString("COLUMN_NAME")) + " SET DATA TYPE TEXT");
                            log.info("Repaired fallback column {}.{} from type {} to TEXT",
                                    rs.getString("TABLE_NAME"), rs.getString("COLUMN_NAME"), dataType);
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.debug("Could not repair fallback column {}.{}: {}", table, col, LoggingUtils.sanitize(e.getMessage()));
        }
    }

    static void createTable(Connection h2, FallbackSchemaManager.Tbl t) throws SQLException {
        List<String> defs = new ArrayList<>();
        boolean singleAutoPk = t.pk().size() == 1 && FallbackSchemaManager.isAuto(t, t.pk().getFirst());
        for (FallbackSchemaManager.Col c : t.cols()) {
            boolean identity = singleAutoPk && c.lower().equals(t.pk().getFirst().toLowerCase(Locale.ROOT));
            String def = q(upper(c.name())) + " " + h2Type(c, identity);
            if (!c.nullable() && !identity) {
                def += " NOT NULL";
            }
            defs.add(def);
        }
        if (!t.pk().isEmpty()) {
            List<String> pk = new ArrayList<>();
            for (String p : t.pk()) {
                pk.add(q(upper(p)));
            }
            defs.add("PRIMARY KEY (" + String.join(", ", pk) + ")");
        }
        try (Statement s = h2.createStatement()) {
            s.execute("CREATE TABLE " + q(upper(t.name())) + " (" + String.join(", ", defs) + ")");
        }
    }

    static String h2Type(FallbackSchemaManager.Col c, boolean identity) {
        String base;
        switch (c.type()) {
            case Types.BIGINT -> base = "oid".equalsIgnoreCase(c.typeName()) ? "TEXT" : "BIGINT";
            case Types.INTEGER -> base = "oid".equalsIgnoreCase(c.typeName()) ? "TEXT" : "INTEGER";
            case Types.SMALLINT -> base = "SMALLINT";
            case Types.TINYINT -> base = "TINYINT";
            case Types.BIT, Types.BOOLEAN -> base = "BOOLEAN";
            case Types.NUMERIC, Types.DECIMAL -> {
                boolean unconstrained = c.size() <= 0 || c.size() > 100;
                int precision = unconstrained ? 38 : c.size();
                int scale = unconstrained ? 10 : Math.clamp(c.scale(), 0, precision);
                base = "NUMERIC(" + precision + "," + scale + ")";
            }
            case Types.FLOAT, Types.DOUBLE -> base = "DOUBLE PRECISION";
            case Types.REAL -> base = "REAL";
            case Types.DATE -> base = "DATE";
            case Types.TIME, Types.TIME_WITH_TIMEZONE -> base = "TIME";
            case Types.TIMESTAMP -> base = "TIMESTAMP";
            case Types.TIMESTAMP_WITH_TIMEZONE -> base = "TIMESTAMP WITH TIME ZONE";
            case Types.CLOB, Types.NCLOB, Types.LONGVARCHAR, Types.LONGNVARCHAR -> base = "TEXT";
            case Types.BINARY, Types.VARBINARY, Types.LONGVARBINARY, Types.BLOB -> base = "VARBINARY";
            case Types.VARCHAR, Types.CHAR, Types.NVARCHAR, Types.NCHAR -> {
                if ("text".equalsIgnoreCase(c.typeName())) {
                    base = "TEXT";
                } else {
                    boolean bounded = c.size() > 0 && c.size() < 100_000_000;
                    base = bounded ? "VARCHAR(" + c.size() + ")" : "VARCHAR";
                }
            }
            default -> {
                if ("uuid".equalsIgnoreCase(c.typeName())) {
                    base = "UUID";
                } else if ("oid".equalsIgnoreCase(c.typeName()) || "text".equalsIgnoreCase(c.typeName())
                        || "json".equalsIgnoreCase(c.typeName()) || "jsonb".equalsIgnoreCase(c.typeName())) {
                    base = "TEXT";
                } else {
                    base = "VARCHAR";
                }
            }
        }
        return identity ? base + " GENERATED BY DEFAULT AS IDENTITY" : base;
    }
}
