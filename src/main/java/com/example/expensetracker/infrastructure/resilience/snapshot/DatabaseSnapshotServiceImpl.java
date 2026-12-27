package com.example.expensetracker.infrastructure.resilience.snapshot;

import com.example.expensetracker.common.io.RestrictedTempFiles;
import com.example.expensetracker.infrastructure.resilience.fallback.ResilientRoutingDataSource;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotJdbcSchemaSupport.Column;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotJdbcSchemaSupport.TargetColumn;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotRowTransferSupport.ColumnPair;
import com.example.expensetracker.infrastructure.resilience.snapshot.SnapshotRowTransferSupport.MissingColumnDefault;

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
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;

/**
 * Implementation of DatabaseSnapshotService that creates/imports a portable SQLite snapshot
 * and protects it with AES-256-GCM.
 */
@Slf4j
@Service
public class DatabaseSnapshotServiceImpl implements DatabaseSnapshotService {

    private final DataSource dataSource;
    private final String fallbackDbPath;
    private final Clock clock;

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

        Path tempSqlite = RestrictedTempFiles.createTempFile(
                parent != null ? parent : Path.of("."), ".snapshot-export-", ".sqlite.tmp");
        int rows = 0;
        try {
            try (Connection source = dataSource.getConnection();
                 Connection target = DriverManager.getConnection("jdbc:sqlite:" + tempSqlite.toAbsolutePath())) {
                target.setAutoCommit(false);
                for (String table : SnapshotJdbcSchemaSupport.tableNames(source)) {
                    List<Column> columns = SnapshotJdbcSchemaSupport.columns(source, table);
                    SnapshotJdbcSchemaSupport.createTable(target, table, columns);
                    rows += SnapshotRowTransferSupport.copyRows(source, target, table, columns);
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
                        rows += importTable(source, target, sourceTable, targetTable, sourceColumns);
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

    @SuppressWarnings("java:S2077") // Dynamic DDL/DML safely uses validated identifiers from DatabaseMetaData
    private int importTable(Connection source, Connection target, String sourceTable,
                            String targetTable, List<Column> sourceColumns) throws SQLException {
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
        if (common.isEmpty()) {
            return 0;
        }
        List<MissingColumnDefault> missingDefaults = SnapshotRowTransferSupport.determineMissingDefaults(
                targetTable, targetCols, common, adminEmail, clock);
        try (Statement s = target.createStatement()) {
            s.executeUpdate(/* language=none */ "DELETE FROM " + SnapshotJdbcSchemaSupport.q(targetTable));
        }
        return SnapshotRowTransferSupport.insertRows(source, target, sourceTable, targetTable, common, missingDefaults);
    }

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

    static boolean isExcludedTable(String tableName) {
        return SnapshotJdbcSchemaSupport.isExcludedTable(tableName);
    }

    /** Executes {@code encrypt} (encrypt). */
    public static void encrypt(Path input, Path output, String password) throws IOException, GeneralSecurityException {
        SnapshotCrypto.encrypt(input, output, password);
    }

    /** Executes {@code decrypt} (decrypt). */
    public static void decrypt(Path input, Path output, String password) throws IOException, GeneralSecurityException {
        SnapshotCrypto.decrypt(input, output, password);
    }
}
