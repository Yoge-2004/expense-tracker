package com.example.expensetracker.infrastructure.resilience.snapshot;

import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotJdbcSchemaSupport.Column;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotJdbcSchemaSupport.TargetColumn;
import java.math.BigDecimal;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Types;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;

/**
 * Package-private JDBC row batch-transfer and missing-column default resolution helpers
 * for {@link DatabaseSnapshotServiceImpl}.
 */
@Slf4j
final class SnapshotRowTransferSupport {

    private static final int BATCH_SIZE = 100;

    private SnapshotRowTransferSupport() {}

    record ColumnPair(String source, String target) {}

    record MissingColumnDefault(String targetName, Function<ResultSet, Object> valueProvider) {}

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    static int insertRows(Connection source, Connection target, String sourceTable,
                          String targetTable, List<ColumnPair> columns,
                          List<MissingColumnDefault> missingDefaults) throws SQLException {
        List<String> targetNames = new ArrayList<>(
                columns.stream().map(c -> SnapshotJdbcSchemaSupport.q(c.target())).toList());
        for (MissingColumnDefault md : missingDefaults) {
            targetNames.add(SnapshotJdbcSchemaSupport.q(md.targetName()));
        }
        String names = String.join(",", targetNames);
        String placeholders = String.join(",", Collections.nCopies(targetNames.size(), "?"));
        int rows = 0;
        String sql = /* language=none */ "INSERT INTO " + SnapshotJdbcSchemaSupport.q(targetTable)
                + " (" + names + ") VALUES (" + placeholders + ")";
        try (PreparedStatement p = target.prepareStatement(sql);
             Statement s = source.createStatement();
             ResultSet rs = s.executeQuery(/* language=none */ "SELECT * FROM " + SnapshotJdbcSchemaSupport.q(sourceTable))) {
            int batchCount = 0;
            while (rs.next()) {
                int paramIdx = 1;
                for (ColumnPair col : columns) {
                    p.setObject(paramIdx++, SnapshotJdbcSchemaSupport.normalize(rs.getObject(col.source())));
                }
                for (MissingColumnDefault md : missingDefaults) {
                    p.setObject(paramIdx++, md.valueProvider().apply(rs));
                }
                p.addBatch();
                batchCount++;
                if (batchCount % BATCH_SIZE == 0) {
                    p.executeBatch();
                }
                rows++;
            }
            if (batchCount % BATCH_SIZE != 0) {
                p.executeBatch();
            }
        }
        return rows;
    }

    static List<MissingColumnDefault> determineMissingDefaults(
            String targetTable,
            Map<String, TargetColumn> actualColumns,
            List<ColumnPair> common,
            String adminEmail,
            Clock clock) {
        List<MissingColumnDefault> missing = new ArrayList<>();
        Set<String> commonTargets = common.stream()
                .map(c -> c.target().toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());

        for (TargetColumn tc : actualColumns.values()) {
            String colLower = tc.name().toLowerCase(Locale.ROOT);
            if (commonTargets.contains(colLower)) {
                continue;
            }
            if (targetTable.equalsIgnoreCase("USERS") && colLower.equals("role")) {
                missing.add(new MissingColumnDefault(tc.name(), rs -> resolveDefaultUserRole(rs, adminEmail)));
            } else if (!tc.nullable() && (tc.columnDef() == null || tc.columnDef().isBlank())) {
                missing.add(new MissingColumnDefault(tc.name(), rs -> defaultForType(colLower, tc.jdbcType(), clock)));
            }
        }
        return missing;
    }

    private static String resolveDefaultUserRole(ResultSet rs, String adminEmail) {
        try {
            String email = null;
            try {
                email = rs.getString("email");
            } catch (Exception _) {
                try {
                    email = rs.getString("EMAIL");
                } catch (Exception e2) {
                    log.debug("Notice reading uppercase EMAIL column: {}", e2.getMessage());
                }
            }
            if (email != null && !email.isBlank()
                    && adminEmail != null && !adminEmail.isBlank()
                    && email.trim().equalsIgnoreCase(adminEmail.trim())) {
                return "ROLE_SUPER_ADMIN";
            }
        } catch (Exception ex) {
            log.debug("Notice evaluating default super admin email: {}", ex.getMessage());
        }
        return "ROLE_USER";
    }

    private static Object defaultForType(String colName, int jdbcType, Clock clock) {
        if (colName.equals("currency")) {
            return "INR";
        }
        if (colName.contains("date") || colName.contains("time")
                || colName.equals("created_at") || colName.equals("updated_at")) {
            return LocalDateTime.now(clock).toString();
        }
        if (colName.equals("enabled")) {
            return true;
        }
        if (colName.equals("account_locked") || colName.equals("is_settled") || colName.equals("reminder_enabled")
                || colName.equals("is_recurring") || colName.equals("sent_successfully")) {
            return false;
        }
        return switch (jdbcType) {
            case Types.BOOLEAN, Types.BIT -> false;
            case Types.INTEGER, Types.SMALLINT, Types.TINYINT, Types.BIGINT -> 0;
            case Types.FLOAT, Types.REAL, Types.DOUBLE, Types.NUMERIC, Types.DECIMAL -> BigDecimal.ZERO;
            default -> "";
        };
    }

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    static int copyRows(Connection source, Connection target, String table,
                        List<Column> columns) throws SQLException {
        String names = String.join(",", columns.stream().map(c -> SnapshotJdbcSchemaSupport.q(c.name())).toList());
        String placeholders = String.join(",", Collections.nCopies(columns.size(), "?"));
        int rows = 0;
        String sql = /* language=none */ "INSERT INTO " + SnapshotJdbcSchemaSupport.q(table)
                + " (" + names + ") VALUES (" + placeholders + ")";
        List<String> pks = columns.stream()
                .filter(Column::pk)
                .map(c -> SnapshotJdbcSchemaSupport.q(c.name()))
                .toList();
        String orderClause = pks.isEmpty() ? "" : (" ORDER BY " + String.join(", ", pks));
        String selectSql = /* language=none */ "SELECT " + names + " FROM " + SnapshotJdbcSchemaSupport.q(table) + orderClause;
        try (PreparedStatement p = target.prepareStatement(sql);
             Statement s = source.createStatement();
             ResultSet rs = s.executeQuery(selectSql)) {
            int batchCount = 0;
            while (rs.next()) {
                for (int i = 0; i < columns.size(); i++) {
                    Column col = columns.get(i);
                    p.setObject(i + 1, SnapshotJdbcSchemaSupport.exportColumnValue(rs, col));
                }
                p.addBatch();
                batchCount++;
                if (batchCount % BATCH_SIZE == 0) {
                    p.executeBatch();
                }
                rows++;
            }
            if (batchCount % BATCH_SIZE != 0) {
                p.executeBatch();
            }
        }
        return rows;
    }
}
