package com.example.expensetracker.infrastructure.resilience.snapshot;

import com.example.expensetracker.infrastructure.resilience.fallback.ResilientRoutingDataSource;

import com.example.expensetracker.common.io.RestrictedTempFiles;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.sql.*;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Implementation of DatabaseSnapshotService that creates/imports a portable SQLite snapshot
 * and protects it with AES-256-GCM.
 */
@Slf4j
@Service
public class DatabaseSnapshotServiceImpl implements DatabaseSnapshotService {

    private static final int BATCH_SIZE = 100;
    private static final String COLUMN_NAME = "COLUMN_NAME";
    private static final Pattern SAFE_SQL_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_]+$");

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
        loadSqliteDriver();

        Path tempSqlite = RestrictedTempFiles.createTempFile(parent != null ? parent : Path.of("."), ".snapshot-export-", ".sqlite.tmp");
        int rows = 0;
        try {
            try (Connection source = dataSource.getConnection();
                 Connection target = DriverManager.getConnection("jdbc:sqlite:" + tempSqlite.toAbsolutePath())) {
                target.setAutoCommit(false);
                for (String table : tableNames(source)) {
                    List<Column> columns = columns(source, table);
                    createTable(target, table, columns);
                    rows += copyRows(source, target, table, columns);
                }
                target.commit();
            }
            moveAtomically(tempSqlite, targetAbs);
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
        loadSqliteDriver();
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
                Map<String, String> actualTables = actualTableNames(target);
                for (String sourceTable : tableNames(source)) {
                    if (isExcludedTable(sourceTable)) {
                        continue;
                    }
                    String lowerTable = sourceTable.toLowerCase(Locale.ROOT);
                    String targetTable = actualTables.get(lowerTable);
                    List<Column> sourceColumns = columns(source, sourceTable);
                    if (targetTable == null && !sourceColumns.isEmpty()) {
                        createH2Table(target, sourceTable, sourceColumns);
                        targetTable = sourceTable.toUpperCase(Locale.ROOT);
                        actualTables.put(lowerTable, targetTable);
                    }
                    if (targetTable != null) {
                        Map<String, TargetColumn> initialCols = actualColumns(target, targetTable);
                        for (Column sc : sourceColumns) {
                            if (!initialCols.containsKey(sc.name.toLowerCase(Locale.ROOT))) {
                                try (Statement s = target.createStatement()) {
                                    s.execute(/* language=none */ "ALTER TABLE " + q(targetTable) + " ADD COLUMN IF NOT EXISTS "
                                            + q(sc.name.toUpperCase(Locale.ROOT)) + " " + h2Type(sc));
                                }
                            }
                        }
                        Map<String, TargetColumn> targetCols = actualColumns(target, targetTable);
                        List<ColumnPair> common = sourceColumns.stream()
                                .filter(c -> targetCols.containsKey(c.name.toLowerCase(Locale.ROOT)))
                                .map(c -> new ColumnPair(c.name, targetCols.get(c.name.toLowerCase(Locale.ROOT)).name))
                                .toList();
                        if (!common.isEmpty()) {
                            List<MissingColumnDefault> missingDefaults = determineMissingDefaults(targetTable, targetCols, common);
                            try (Statement s = target.createStatement()) {
                                s.executeUpdate(/* language=none */ "DELETE FROM " + q(targetTable));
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
        List<String> targetNames = new ArrayList<>(columns.stream().map(c -> q(c.target)).toList());
        for (MissingColumnDefault md : missingDefaults) {
            targetNames.add(q(md.targetName));
        }
        String names = String.join(",", targetNames);
        String placeholders = String.join(",", Collections.nCopies(targetNames.size(), "?"));
        int rows = 0;
        String sql = /* language=none */ "INSERT INTO " + q(targetTable)
                + " (" + names + ") VALUES (" + placeholders + ")";
        try (PreparedStatement p = target.prepareStatement(sql);
             Statement s = source.createStatement();
             ResultSet rs = s.executeQuery(/* language=none */ "SELECT * FROM " + q(sourceTable))) {
            int batchCount = 0;
            while (rs.next()) {
                int paramIdx = 1;
                for (ColumnPair col : columns) {
                    p.setObject(paramIdx++, normalize(rs.getObject(col.source)));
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
            String colLower = tc.name.toLowerCase(Locale.ROOT);
            if (commonTargets.contains(colLower)) {
                continue;
            }
            if (targetTable.equalsIgnoreCase("USERS") && colLower.equals("role")) {
                missing.add(new MissingColumnDefault(tc.name, rs -> {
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
            } else if (!tc.nullable && (tc.columnDef == null || tc.columnDef.isBlank())) {
                missing.add(new MissingColumnDefault(tc.name, rs -> defaultForType(colLower, tc.jdbcType)));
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

    /**
     * SQLite has no date type, and its JDBC driver stores java.sql.Date/Timestamp as epoch milliseconds. H2 cannot
     * read those back into a DATE or TIMESTAMP column, so every restore of a table with a date failed. Writing the
     * JDBC text form ("2026-10-01", "2026-10-01 12:30:00.123456") round-trips through both databases.
     *
     * <p>Extracting {@link LocalDate}, {@link LocalTime}, and {@link LocalDateTime} via JDBC 4.2 typed reads avoids
     * {@link java.sql.Date}/{@link Timestamp} timezone conversion drift if the driver cached a different JVM timezone.</p>
     */
    private Object exportColumnValue(ResultSet rs, Column col) throws SQLException {
        try {
            switch (col.jdbcType) {
                case Types.DATE -> {
                    LocalDate date = rs.getObject(col.name, LocalDate.class);
                    return date != null ? date.toString() : null;
                }
                case Types.TIME, Types.TIME_WITH_TIMEZONE -> {
                    LocalTime time = rs.getObject(col.name, LocalTime.class);
                    return time != null ? time.toString() : null;
                }
                case Types.TIMESTAMP -> {
                    LocalDateTime ts = rs.getObject(col.name, LocalDateTime.class);
                    return ts != null ? Timestamp.valueOf(ts).toString() : null;
                }
                default -> { /* fall through to generic exportValue */ }
            }
        } catch (SQLException | AbstractMethodError _) {
            // Fall back to untyped read if a driver/mock does not support JDBC 4.2 temporal mapping.
        }
        return exportValue(rs.getObject(col.name));
    }

    private Object exportValue(Object value) {
        if (value instanceof java.sql.Timestamp
                || value instanceof java.sql.Date
                || value instanceof java.sql.Time
                || value instanceof java.time.temporal.TemporalAccessor) {
            return value.toString();
        }
        return value;
    }

    private Object normalize(Object value) {
        if (value instanceof java.sql.Timestamp ts) {
            return ts.toString();
        }
        if (value instanceof java.sql.Date d) {
            return d.toString();
        }
        return value;
    }

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    private int copyRows(Connection source, Connection target, String table,
                         List<Column> columns) throws SQLException {
        String names = String.join(",", columns.stream().map(c -> q(c.name)).toList());
        String placeholders = String.join(",", Collections.nCopies(columns.size(), "?"));
        int rows = 0;
        String sql = /* language=none */ "INSERT INTO " + q(table) + " (" + names + ") VALUES (" + placeholders + ")";
        List<String> pks = columns.stream()
                .filter(c -> c.pk)
                .map(c -> q(c.name))
                .toList();
        String orderClause = pks.isEmpty() ? "" : (" ORDER BY " + String.join(", ", pks));
        String selectSql = /* language=none */ "SELECT " + names + " FROM " + q(table) + orderClause;
        try (PreparedStatement p = target.prepareStatement(sql);
             Statement s = source.createStatement();
             ResultSet rs = s.executeQuery(selectSql)) {
            int batchCount = 0;
            while (rs.next()) {
                for (int i = 0; i < columns.size(); i++) {
                    Column col = columns.get(i);
                    p.setObject(i + 1, exportColumnValue(rs, col));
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

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    private void createTable(Connection target, String table, List<Column> columns) throws SQLException {
        List<String> defs = new ArrayList<>();
        List<String> pks = new ArrayList<>();
        for (Column c : columns) {
            defs.add(q(c.name) + " " + sqliteType(c.jdbcType));
            if (c.pk) {
                pks.add(q(c.name));
            }
        }
        if (!pks.isEmpty()) {
            defs.add("PRIMARY KEY (" + String.join(",", pks) + ")");
        }
        try (Statement s = target.createStatement()) {
            s.execute(/* language=none */ "CREATE TABLE " + q(table) + " (" + String.join(",", defs) + ")");
        }
    }

    private String sqliteType(int jdbcType) {
        return switch (jdbcType) {
            case Types.INTEGER, Types.SMALLINT, Types.TINYINT, Types.BIGINT -> "INTEGER";
            case Types.FLOAT, Types.REAL, Types.DOUBLE, Types.NUMERIC, Types.DECIMAL -> "NUMERIC";
            case Types.BLOB, Types.BINARY, Types.VARBINARY -> "BLOB";
            default -> "TEXT";
        };
    }

    static boolean isExcludedTable(String tableName) {
        if (tableName == null || tableName.isBlank()) {
            return true;
        }
        String lower = tableName.toLowerCase(Locale.ROOT);
        return lower.startsWith("flyway")
                || lower.startsWith("pg_")
                || lower.startsWith("sql_")
                || lower.startsWith("fb_");
    }

    private List<String> tableNames(Connection conn) throws SQLException {
        List<String> tables = new ArrayList<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getTables(conn.getCatalog(), currentSchema, "%", new String[]{"TABLE"})) {
            while (rs.next()) {
                String schem = rs.getString("TABLE_SCHEM");
                if (schem != null && !schem.equalsIgnoreCase("PUBLIC")
                        && (currentSchema != null && !schem.equalsIgnoreCase(currentSchema))) {
                    continue;
                }
                String name = rs.getString("TABLE_NAME");
                if (!isExcludedTable(name)) {
                    tables.add(name);
                }
            }
        }
        tables.sort(String.CASE_INSENSITIVE_ORDER);
        return tables;
    }

    private List<Column> columns(Connection conn, String table) throws SQLException {
        List<Column> list = new ArrayList<>();
        Set<String> pks = primaryKeys(conn, table);
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getColumns(conn.getCatalog(), currentSchema, table, "%")) {
            while (rs.next()) {
                String name = rs.getString(COLUMN_NAME);
                if (name != null) {
                    list.add(new Column(name, rs.getInt("DATA_TYPE"), pks.contains(name)));
                }
            }
        }
        return list;
    }

    private Set<String> primaryKeys(Connection conn, String table) throws SQLException {
        Set<String> set = new HashSet<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getPrimaryKeys(conn.getCatalog(), currentSchema, table)) {
            while (rs.next()) {
                String col = rs.getString(COLUMN_NAME);
                if (col != null) {
                    set.add(col);
                }
            }
        }
        return set;
    }

    private Map<String, String> actualTableNames(Connection conn) throws SQLException {
        Map<String, String> map = new HashMap<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getTables(conn.getCatalog(), currentSchema, "%", new String[]{"TABLE"})) {
            while (rs.next()) {
                String name = rs.getString("TABLE_NAME");
                if (name != null) {
                    map.put(name.toLowerCase(Locale.ROOT), name);
                }
            }
        }
        return map;
    }

    private Map<String, TargetColumn> actualColumns(Connection conn, String table) throws SQLException {
        Map<String, TargetColumn> result = new HashMap<>();
        DatabaseMetaData md = conn.getMetaData();
        String currentSchema = conn.getSchema();
        try (ResultSet rs = md.getColumns(conn.getCatalog(), currentSchema, table, "%")) {
            while (rs.next()) {
                String name = rs.getString(COLUMN_NAME);
                if (name != null) {
                    int dataType = rs.getInt("DATA_TYPE");
                    boolean nullable = rs.getInt("NULLABLE") != DatabaseMetaData.columnNoNulls;
                    String colDef = rs.getString("COLUMN_DEF");
                    result.put(name.toLowerCase(Locale.ROOT), new TargetColumn(name, dataType, nullable, colDef));
                }
            }
        }
        return result;
    }

    private String q(String identifier) {
        if (identifier == null || !SAFE_SQL_IDENTIFIER.matcher(identifier).matches()) {
            throw new IllegalArgumentException("Invalid SQL identifier: " + identifier);
        }
        return "\"" + identifier + "\"";
    }

    @SuppressWarnings("java:S2077")
    private void createH2Table(Connection conn, String tableName, List<Column> columns) throws SQLException {
        if (columns == null || columns.isEmpty()) {
            return;
        }
        List<String> defs = new ArrayList<>();
        List<String> pks = new ArrayList<>();
        for (Column col : columns) {
            String colName = col.name().toUpperCase(Locale.ROOT);
            defs.add(q(colName) + " " + h2Type(col));
            if (col.pk()) {
                pks.add(q(colName));
            }
        }
        if (!pks.isEmpty()) {
            defs.add("PRIMARY KEY (" + String.join(", ", pks) + ")");
        }
        String sql = /* language=none */ "CREATE TABLE IF NOT EXISTS " + q(tableName.toUpperCase(Locale.ROOT))
                + " (" + String.join(", ", defs) + ")";
        try (Statement s = conn.createStatement()) {
            s.execute(sql);
        }
    }

    private String h2Type(Column c) {
        return switch (c.jdbcType()) {
            case java.sql.Types.INTEGER, java.sql.Types.BIGINT -> {
                String lower = c.name().toLowerCase(Locale.ROOT);
                if (c.pk() && (lower.equals("id") || lower.endsWith("_id"))) {
                    yield "BIGINT GENERATED BY DEFAULT AS IDENTITY";
                }
                yield "BIGINT";
            }
            case java.sql.Types.SMALLINT, java.sql.Types.TINYINT -> "INTEGER";
            case java.sql.Types.BIT, java.sql.Types.BOOLEAN -> "BOOLEAN";
            case java.sql.Types.DOUBLE, java.sql.Types.FLOAT, java.sql.Types.REAL -> "DOUBLE PRECISION";
            case java.sql.Types.NUMERIC, java.sql.Types.DECIMAL -> "NUMERIC(19, 4)";
            case java.sql.Types.DATE -> "DATE";
            case java.sql.Types.TIME, java.sql.Types.TIME_WITH_TIMEZONE -> "TIME";
            case java.sql.Types.TIMESTAMP -> "TIMESTAMP";
            case java.sql.Types.TIMESTAMP_WITH_TIMEZONE -> "TIMESTAMP WITH TIME ZONE";
            case java.sql.Types.CLOB, java.sql.Types.NCLOB, java.sql.Types.LONGVARCHAR, java.sql.Types.LONGNVARCHAR -> "TEXT";
            case java.sql.Types.BLOB, java.sql.Types.BINARY, java.sql.Types.VARBINARY, java.sql.Types.LONGVARBINARY -> "VARBINARY";
            default -> {
                String lower = c.name().toLowerCase(Locale.ROOT);
                if (lower.contains("amount") || lower.contains("balance") || lower.contains("price") || lower.contains("rate")) {
                    yield "NUMERIC(19, 4)";
                }
                if (lower.contains("date") || lower.contains("time") || lower.equals("created_at") || lower.equals("updated_at")) {
                    yield "TIMESTAMP";
                }
                if (lower.equals("id") || lower.endsWith("_id")) {
                    yield "BIGINT";
                }
                if (lower.equals("enabled") || lower.startsWith("is_")) {
                    yield "BOOLEAN";
                }
                if (lower.equals("description") || lower.equals("notes") || lower.contains("json") || lower.contains("content")) {
                    yield "TEXT";
                }
                yield "VARCHAR(1000)";
            }
        };
    }

    private static void loadSqliteDriver() {
        try {
            Class.forName("org.sqlite.JDBC");
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException("SQLite JDBC driver not available", e);
        }
    }

    private static void moveAtomically(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } catch (AtomicMoveNotSupportedException _) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private record Column(String name, int jdbcType, boolean pk) {}
    private record ColumnPair(String source, String target) {}
    private record TargetColumn(String name, int jdbcType, boolean nullable, String columnDef) {}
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
