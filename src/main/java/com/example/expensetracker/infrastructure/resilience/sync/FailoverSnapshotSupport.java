package com.example.expensetracker.infrastructure.resilience.sync;

import lombok.extern.slf4j.Slf4j;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Properties;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Stateless helper routines for Hugging Face database failover snapshots: repository fallback
 * candidate ordering, SHA-256 and canonical SQLite content hashing, owner-only temp file creation,
 * and transient token-diagnosis classification.
 */
@Slf4j
final class FailoverSnapshotSupport {

    private static final Pattern SAFE_SQLITE_IDENTIFIER = Pattern.compile("^[a-zA-Z0-9_]+$");

    private FailoverSnapshotSupport() {
    }

    /**
     * Builds the ordered list of Hugging Face repositories to check when downloading a snapshot.
     * Checks the configured primary repository first, then falls back to the Space repository so
     * existing Space-hosted snapshots remain restorable after migrating to a dataset repository
     * or when {@code HF_REPO_TYPE} is left at its default.
     */
    static List<HuggingFaceDatabaseFailoverServiceImpl.RepoTarget> buildDownloadCandidates(
            String configuredRepoType, String configuredRepo, String legacySpaceRepo) {
        List<HuggingFaceDatabaseFailoverServiceImpl.RepoTarget> candidates = new ArrayList<>();
        String normalizedType = (configuredRepoType == null || configuredRepoType.isBlank())
                ? HuggingFaceFileClient.REPO_TYPE_SPACE
                : configuredRepoType.trim().toLowerCase(Locale.ROOT);
        String trimmedRepo = configuredRepo == null ? "" : configuredRepo.trim();
        String trimmedLegacy = legacySpaceRepo == null ? "" : legacySpaceRepo.trim();

        if (!trimmedRepo.isEmpty()) {
            candidates.add(new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget(normalizedType, trimmedRepo, true));
        }
        if (!HuggingFaceFileClient.REPO_TYPE_SPACE.equals(normalizedType)) {
            if (!trimmedLegacy.isEmpty()) {
                candidates.add(new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget(
                        HuggingFaceFileClient.REPO_TYPE_SPACE, trimmedLegacy, false));
            }
            if (!trimmedRepo.isEmpty() && !trimmedRepo.equalsIgnoreCase(trimmedLegacy)) {
                candidates.add(new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget(
                        HuggingFaceFileClient.REPO_TYPE_SPACE, trimmedRepo, false));
            }
        } else if (!trimmedLegacy.isEmpty() && !trimmedLegacy.equalsIgnoreCase(trimmedRepo)) {
            candidates.add(new HuggingFaceDatabaseFailoverServiceImpl.RepoTarget(
                    HuggingFaceFileClient.REPO_TYPE_SPACE, trimmedLegacy, false));
        }
        return candidates;
    }

    /** Computes the lowercase hexadecimal SHA-256 digest of a file on disk. */
    static String computeSha256(Path file) throws IOException, NoSuchAlgorithmException {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                digest.update(buffer, 0, read);
            }
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    /**
     * Hash of what a user would call "the data": every table except the excluded ones and the fallback's own
     * bookkeeping (fb_*), rows and columns sorted so that export/DDL order cannot matter, table names lower-cased
     * so a Neon export and an H2 export of the same data agree. Unlike the file hash it does not change when only
     * log-like tables did.
     *
     * <p>Table names are validated by {@code SAFE_SQLITE_IDENTIFIER} and column names are escaped via
     * {@code quoteSqliteIdentifier}.</p>
     */
    @SuppressWarnings("java:S2077")
    static String contentHash(Path sqliteFile, Set<String> excludedTables)
            throws IOException, SQLException, NoSuchAlgorithmException {
        try {
            Class.forName("org.sqlite.JDBC");
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException("SQLite JDBC driver not available", e);
        }
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        Properties sqliteProps = new Properties();
        sqliteProps.setProperty("open_mode", "1"); // SQLITE_OPEN_READONLY
        try (Connection c = DriverManager.getConnection("jdbc:sqlite:" + sqliteFile.toAbsolutePath(), sqliteProps)) {
            List<String> tables = new ArrayList<>();
            try (Statement s = c.createStatement();
                 ResultSet rs = s.executeQuery("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
                while (rs.next()) {
                    String name = rs.getString(1);
                    if (name != null) {
                        tables.add(name);
                    }
                }
            }
            tables.sort(String.CASE_INSENSITIVE_ORDER);
            for (String table : tables) {
                String lower = table.toLowerCase(Locale.ROOT);
                if (excludedTables.contains(lower) || lower.startsWith("fb_")
                        || !SAFE_SQLITE_IDENTIFIER.matcher(table).matches()) {
                    continue;
                }

                List<String> columns = new ArrayList<>();
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("PRAGMA table_info(\"" + table + "\")")) {
                    while (rs.next()) {
                        String col = rs.getString("name");
                        if (col != null) {
                            columns.add(col);
                        }
                    }
                }
                if (columns.isEmpty()) {
                    continue;
                }
                columns.sort(String.CASE_INSENSITIVE_ORDER);

                digest.update((byte) 'T');
                updateHashField(digest, lower.getBytes(StandardCharsets.UTF_8));
                for (String column : columns) {
                    digest.update((byte) 'C');
                    updateHashField(digest, column.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8));
                }

                String quotedCols = columns.stream()
                        .map(FailoverSnapshotSupport::quoteSqliteIdentifier)
                        .collect(Collectors.joining(", "));
                try (Statement s = c.createStatement();
                     ResultSet rs = s.executeQuery("SELECT " + quotedCols + " FROM \"" + table + "\" ORDER BY " + quotedCols)) {
                    while (rs.next()) {
                        digest.update((byte) 'R');
                        for (int i = 1; i <= columns.size(); i++) {
                            Object value = rs.getObject(i);
                            if (value == null) {
                                digest.update((byte) 0);
                            } else {
                                digest.update((byte) 1);
                                byte[] bytes = value instanceof byte[] binary
                                        ? binary : String.valueOf(value).getBytes(StandardCharsets.UTF_8);
                                updateHashField(digest, bytes);
                            }
                        }
                    }
                }
            }
        }
        return HexFormat.of().formatHex(digest.digest());
    }

    private static String quoteSqliteIdentifier(String identifier) {
        return "\"" + identifier.replace("\"", "\"\"") + "\"";
    }

    private static void updateHashField(MessageDigest digest, byte[] value) {
        int length = value.length;
        digest.update((byte) (length >>> 24));
        digest.update((byte) (length >>> 16));
        digest.update((byte) (length >>> 8));
        digest.update((byte) length);
        digest.update(value);
    }

    /** Creates an owner-readable/writable temporary file inside a dedicated, non-symlink failover directory. */
    @SuppressWarnings({"java:S5443", "java:S899"})
    static Path createSecureTempFile(String suffix) throws IOException {
        final String prefix = "expense-db-";
        Path tempDir = Path.of(System.getProperty("java.io.tmpdir"), "expense-tracker-failover");
        Set<PosixFilePermission> ownerRwx = EnumSet.of(
                PosixFilePermission.OWNER_READ,
                PosixFilePermission.OWNER_WRITE,
                PosixFilePermission.OWNER_EXECUTE
        );

        if (Files.isSymbolicLink(tempDir)) {
            throw new IOException("Refusing to use symbolic link as failover temp directory: " + tempDir);
        }
        if (!Files.exists(tempDir, LinkOption.NOFOLLOW_LINKS)) {
            try {
                FileAttribute<Set<PosixFilePermission>> dirAttr = PosixFilePermissions.asFileAttribute(ownerRwx);
                Files.createDirectories(tempDir, dirAttr);
            } catch (UnsupportedOperationException _) {
                Files.createDirectories(tempDir);
                enforceOwnerOnlyDirFallback(tempDir);
            }
        } else if (!Files.isDirectory(tempDir, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Failover temp path exists and is not a directory: " + tempDir);
        } else {
            try {
                Files.setPosixFilePermissions(tempDir, ownerRwx);
            } catch (UnsupportedOperationException _) {
                enforceOwnerOnlyDirFallback(tempDir);
            }
        }

        try {
            FileAttribute<Set<PosixFilePermission>> fileAttr = PosixFilePermissions.asFileAttribute(
                    EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE)
            );
            return Files.createTempFile(tempDir, prefix, suffix, fileAttr);
        } catch (UnsupportedOperationException _) {
            Path file = Files.createTempFile(tempDir, prefix, suffix);
            File f = file.toFile();
            boolean rOk = f.setReadable(true, true);
            boolean wOk = f.setWritable(true, true);
            boolean xOk = f.setExecutable(false, false);
            if (!rOk || !wOk || !xOk) {
                log.debug("Notice: strict file permissions could not be fully enforced on temp file");
            }
            return file;
        }
    }

    private static void enforceOwnerOnlyDirFallback(Path tempDir) {
        File dirFile = tempDir.toFile();
        boolean rOk = dirFile.setReadable(true, true);
        boolean wOk = dirFile.setWritable(true, true);
        boolean xOk = dirFile.setExecutable(true, true);
        if (!rOk || !wOk || !xOk) {
            log.debug("Notice: strict directory permissions could not be fully enforced on temp dir");
        }
    }

    /** Returns true when a Hugging Face token-diagnosis message reflects a transient network/5xx/429 failure. */
    static boolean isTransientTokenDiagnosis(String diagnosis) {
        if (diagnosis == null || diagnosis.isBlank()) {
            return true;
        }
        String lower = diagnosis.toLowerCase(Locale.ROOT);
        return lower.contains("unreachable") || lower.contains("timeout") || lower.contains("timed out")
                || lower.contains("failed to reach") || lower.contains("failed to verify")
                || lower.contains("interrupted") || lower.contains("connection") || lower.contains("network")
                || lower.contains("http 429") || lower.contains("http 5");
    }
}
