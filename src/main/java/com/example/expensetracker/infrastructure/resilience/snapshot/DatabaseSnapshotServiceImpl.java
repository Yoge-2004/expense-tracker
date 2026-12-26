package com.example.expensetracker.infrastructure.resilience.snapshot;

import com.example.expensetracker.common.io.RestrictedTempFiles;
import com.example.expensetracker.infrastructure.resilience.fallback.ResilientRoutingDataSource;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotJdbcSchemaSupport.Column;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotJdbcSchemaSupport.TargetColumn;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.sql.Connection;
import java.sql.DriverManager;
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
import java.util.Properties;
import java.util.Set;

/**
 * Implementation of DatabaseSnapshotService that creates/imports a portable SQLite snapshot
 * and protects it with AES-256-GCM.
 */
@Slf4j
@Service
public class DatabaseSnapshotServiceImpl implements DatabaseSnapshotService {

    private static final int BATCH_SIZE = 100;

    private final DataSource dataSource;
    private final String fallbackDbPath;
    private final Clock clock;

    /**
     * Credentials for the local H2 failover store, resolved from Spring config
     * (env {@code FALLBACK_DB_PASSWORD}). Kept as an overridable field rather
     * than a constructor parameter so existing constructions of this service
     * stay source-compatible; defaults to empty, matching H2's default trust
     * model for a local file database.
     */
    @Value("${app.fallback-db.password:${FALLBACK_DB_PASSWORD:}}")
    private String fallbackDbPassword = "";

    @Value("${app.admin.bootstrap.email:${ADMIN_EMAIL:}}")
    private String adminEmail = "";

    @Autowired
    public DatabaseSnapshotServiceImpl(
            DataSource dataSource,
            @Value("${app.fallback-db-path:${DATA_DIR:/data}/expensetracker_fallback}") String fallbackDbPath,
            ObjectProvider<Clock> clockProvider) {
        this(dataSource, fallbackDbPath,
                clockProvider != null ? clockProvider.getIfAvailable(Clock::systemUTC) : Clock.systemUTC());
    }

    public DatabaseSnapshotServiceImpl(DataSource dataSource, String fallbackDbPath) {
        this(dataSource, fallbackDbPath, Clock.systemUTC());
    }

    public DatabaseSnapshotServiceImpl(DataSource dataSource, String fallbackDbPath, Clock clock) {
        this.dataSource = dataSource;
        this.fallbackDbPath = fallbackDbPath;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Override
    public int exportCurrentDatabase(Path sqliteFile) throws IOException, SQLException {
        if (sqliteFile == null) {
            throw new IllegalArgumentException("SQLite file path cannot be null");
        }
        Path targetAbs = sqliteFile.toAbsolutePath().normalize();
        Path parent = targetAbs.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        log.info("Starting export of current database to SQLite snapshot: {}", sqliteFile);
        SnapshotJdbcSchemaSupport.loadSqliteDriver();

        Path tempSqlite = RestrictedTempFiles.createTempFile(parent != null ? parent : Path.of("."), ".snapshot-export-", ".sqlite.tmp");
        int rows = 0;
        try {
            try (Connection source = dataSource.getConnection();
                 Connection target = DriverManager.getConnection("jdbc:sqlite:" + tempSqlite.toAbsolutePath())) {
                target.setAutoCommit(false);
                for (String table : SnapshotJdbcSchemaSupport.tableNames(source)) {
                    List<Column> columns = SnapshotJdbcSchemaSupport.columns(source, table);
                    SnapshotJdbcSchemaSupport.createTable(target, table, columns);
                    rows += copyRows(source, target, table, columns);
                }
                target.commit();
            }
            SnapshotJdbcSchemaSupport.moveAtomically(tempSqlite, targetAbs);
        } finally {
            Files.deleteIfExists(tempSqlite);
        }
        log.info("Exported {} rows into SQLite snapshot {}", rows, sqliteFile);
        return rows;
    }

    /** Imports the repository snapshot into the dedicated local H2 failover store, never into Neon. */
    @Override
    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    public int importIntoFallback(Path sqliteFile) throws IOException, SQLException {
        if (sqliteFile == null) {
            throw new IllegalArgumentException("SQLite file path cannot be null");
        }
        if (!Files.isRegularFile(sqliteFile)) {
            throw new IllegalArgumentException("SQLite file does not exist or is not a regular file: " + sqliteFile);
        }
        log.info("Importing SQLite snapshot into fallback database: {}", sqliteFile);
        SnapshotJdbcSchemaSupport.loadSqliteDriver();
        int rows = 0;
        Properties sqliteProps = new Properties();
        sqliteProps.setProperty("open_mode", "1"); // SQLITE_OPEN_READONLY

        try (Connection source = DriverManager.getConnection("jdbc:sqlite:" + sqliteFile.toAbsolutePath(), sqliteProps);
             Connection target = openFallbackConnection()) {
            target.setAutoCommit(false);
            // SET REFERENTIAL_INTEGRITY is database-wide in H2. It must be switched back on even when the import
            // fails half-way, otherwise the fallback database keeps running with foreign keys unenforced.
            boolean integrityDisabled = false;
            try {
                try (Statement s = target.createStatement()) {
                    s.execute(/* language=none */ "SET REFERENTIAL_INTEGRITY FALSE");
                }
                integrityDisabled = true;
                Map<String, String> actualTables = SnapshotJdbcSchemaSupport.actualTableNames(target);
                for (String sourceTable : SnapshotJdbcSchemaSupport.tableNames(source)) {
                    if (isExcludedTable(sourceTable)) {
                        continue;
                    }
                    String lowerTable = sourceTable.toLowerCase(Locale.ROOT);
                    String targetTable = actualTables.get(lowerTable);
                    List<Column> sourceColumns = SnapshotJdbcSchemaSupport.columns(source, sourceTable);
                    if (targetTable == null && !sourceColumns.isEmpty()) {
                        SnapshotJdbcSchemaSupport.createH2Table(target, sourceTable, sourceColumns);
                        targetTable = sourceTable.toUpperCase(Locale.ROOT);
                        actualTables.put(lowerTable, targetTable);
                    }
                    if (targetTable != null) {
                        Map<String, TargetColumn> initialCols = SnapshotJdbcSchemaSupport.actualColumns(target, targetTable);
                        for (Column sc : sourceColumns) {
                            if (!initialCols.containsKey(sc.name().toLowerCase(Locale.ROOT))) {
                                try (Statement s = target.createStatement()) {
                                    s.execute(/* language=none */ "ALTER TABLE " + SnapshotJdbcSchemaSupport.q(targetTable)
                                            + " ADD COLUMN IF NOT EXISTS "
                                            + SnapshotJdbcSchemaSupport.q(sc.name().toUpperCase(Locale.ROOT))
                                            + " " + SnapshotJdbcSchemaSupport.h2Type(sc));
                                }
                            }
                        }
                        Map<String, TargetColumn> targetCols = SnapshotJdbcSchemaSupport.actualColumns(target, targetTable);
                        List<ColumnPair> common = sourceColumns.stream()
                                .filter(c -> targetCols.containsKey(c.name().toLowerCase(Locale.ROOT)))
                                .map(c -> new ColumnPair(c.name(), targetCols.get(c.name().toLowerCase(Locale.ROOT)).name()))
                                .toList();
                        if (!common.isEmpty()) {
                            List<MissingColumnDefault> missingDefaults = determineMissingDefaults(targetTable, targetCols, common);
                            try (Statement s = target.createStatement()) {
                                s.executeUpdate(/* language=none */ "DELETE FROM " + SnapshotJdbcSchemaSupport.q(targetTable));
                            }
                            rows += insertRows(source, target, sourceTable, targetTable, common, missingDefaults);
                        }
                    }
                }
                target.commit();
            } catch (SQLException | RuntimeException failure) {
                try {
                    target.rollback();
                } catch (SQLException rollbackFailure) {
                    failure.addSuppressed(rollbackFailure);
                }
                throw failure;
            } finally {
                if (integrityDisabled) {
                    try (Statement s = target.createStatement()) {
                        s.execute(/* language=none */ "SET REFERENTIAL_INTEGRITY TRUE");
                    } catch (SQLException restoreFailure) {
                        log.error("Could not re-enable referential integrity on the fallback database",
                                restoreFailure);
                    }
                }
            }
        }
        log.info("Imported {} rows into fallback H2 database", rows);
        return rows;
    }

    /**
     * Reuses the managed fallback pool when running under {@link ResilientRoutingDataSource} to avoid
     * duplicate raw H2 AUTO_SERVER file locks or credential mismatches; falls back to direct JDBC in unit tests.
     */
    private Connection openFallbackConnection() throws IOException, SQLException {
        if (dataSource instanceof ResilientRoutingDataSource routing) {
            return routing.fallbackDataSource().getConnection();
        }
        Path path = Path.of(fallbackDbPath).toAbsolutePath();
        Path parent = path.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        String h2Url = "jdbc:h2:file:" + path + ";MODE=PostgreSQL;AUTO_SERVER=TRUE";
        Properties h2Props = new Properties();
        h2Props.setProperty("user", "sa");
        h2Props.setProperty("password", fallbackDbPassword != null ? fallbackDbPassword : "");
        return DriverManager.getConnection(h2Url, h2Props);
    }

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    private int insertRows(Connection source, Connection target, String sourceTable,
                           String targetTable, List<ColumnPair> columns,
                           List<MissingColumnDefault> missingDefaults) throws SQLException {
        List<String> targetNames = new ArrayList<>(columns.stream().map(c -> SnapshotJdbcSchemaSupport.q(c.target)).toList());
        for (MissingColumnDefault md : missingDefaults) {
            targetNames.add(SnapshotJdbcSchemaSupport.q(md.targetName));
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
                    p.setObject(paramIdx++, SnapshotJdbcSchemaSupport.normalize(rs.getObject(col.source)));
                }
                for (MissingColumnDefault md : missingDefaults) {
                    p.setObject(paramIdx++, md.valueProvider.apply(rs));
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

    private List<MissingColumnDefault> determineMissingDefaults(
            String targetTable,
            Map<String, TargetColumn> actualColumns,
            List<ColumnPair> common) {
        List<MissingColumnDefault> missing = new ArrayList<>();
        Set<String> commonTargets = common.stream()
                .map(c -> c.target.toLowerCase(Locale.ROOT))
                .collect(java.util.stream.Collectors.toSet());

        for (TargetColumn tc : actualColumns.values()) {
            String colLower = tc.name().toLowerCase(Locale.ROOT);
            if (commonTargets.contains(colLower)) {
                continue;
            }
            if (targetTable.equalsIgnoreCase("USERS") && colLower.equals("role")) {
                missing.add(new MissingColumnDefault(tc.name(), rs -> {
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
                }));
            } else if (!tc.nullable() && (tc.columnDef() == null || tc.columnDef().isBlank())) {
                missing.add(new MissingColumnDefault(tc.name(), rs -> defaultForType(colLower, tc.jdbcType())));
            }
        }
        return missing;
    }

    private Object defaultForType(String colName, int jdbcType) {
        if (colName.equals("currency")) {
            return "INR";
        }
        if (colName.contains("date") || colName.contains("time") || colName.equals("created_at") || colName.equals("updated_at")) {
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
            case Types.FLOAT, Types.REAL, Types.DOUBLE, Types.NUMERIC, Types.DECIMAL -> java.math.BigDecimal.ZERO;
            default -> "";
        };
    }

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    private int copyRows(Connection source, Connection target, String table,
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

    static boolean isExcludedTable(String tableName) {
        return SnapshotJdbcSchemaSupport.isExcludedTable(tableName);
    }

    private record ColumnPair(String source, String target) {}
    private record MissingColumnDefault(String targetName, java.util.function.Function<ResultSet, Object> valueProvider) {}

    /** Executes {@code encrypt} (encrypt). */
    public static void encrypt(Path input, Path output, String password) throws IOException, GeneralSecurityException {
        SnapshotCrypto.encrypt(input, output, password);
    }

    /** Executes {@code decrypt} (decrypt). */
    public static void decrypt(Path input, Path output, String password) throws IOException, GeneralSecurityException {
        SnapshotCrypto.decrypt(input, output, password);
    }
}
